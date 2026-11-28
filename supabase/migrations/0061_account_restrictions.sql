-- =====================================================================
-- fiiyou 0061: timed account restrictions ("mute for a while").   Run once in the Supabase SQL editor (after 0060).
--
-- A moderator or admin can restrict an account for a set time (1 hour .. 1 year) from any combination of:
--     posts     - publishing or scheduling posts / questions, and editing the text of an old post
--     comments  - comments under posts AND notes on a profile guestbook
--     messages  - sending chat messages, and editing an old one
-- Everything else keeps working (reading, likes, votes, friends, profile). It ends by itself when the time is up, or sooner when a
-- moderator lifts it. Moderators may restrict ordinary members; only an admin can restrict another moderator; nobody can restrict an admin.
--
-- It is enforced by triggers, so it holds whatever client is used. The person is TOLD (not a silent "shadow" mute): the database raises
-- `restricted` with the scope and end time, the app shows "You cannot comment until 3 Dec, 14:20", and a banner explains why. A reason for
-- the person is required, the same rule as removals and bans. An optional internal note stays between staff.
--
-- Error codes raised: restricted | bad_scope | bad_duration | reason_required | reason_too_long | cannot_restrict_self | forbidden | not_found
-- =====================================================================

-- ---------- 1) table (invisible to every client) ----------
create table if not exists public.account_restrictions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  scopes       text[] not null check (cardinality(scopes) between 1 and 3 and scopes <@ array['posts', 'comments', 'messages']),
  expires_at   timestamptz not null,
  reason       text check (char_length(reason) <= 300),             -- internal note, staff only
  user_message text not null check (char_length(user_message) between 5 and 300),   -- what the person is told
  created_by   uuid,
  created_at   timestamptz not null default now(),
  lifted_at    timestamptz,
  lifted_by    uuid,
  check (expires_at > created_at)
);
create index if not exists account_restrictions_user_idx   on public.account_restrictions (user_id, expires_at desc) where lifted_at is null;
create index if not exists account_restrictions_active_idx on public.account_restrictions (expires_at) where lifted_at is null;
alter table public.account_restrictions enable row level security;       -- no policies: nobody reads it through the API
revoke all on public.account_restrictions from anon, authenticated;

-- ---------- 2) the check, and the triggers that use it ----------
-- latest end time of an active restriction that covers `p_scope`, or null
create or replace function public.restricted_until(p_user uuid, p_scope text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(expires_at) from public.account_restrictions
   where user_id = p_user and lifted_at is null and expires_at > now() and p_scope = any (scopes)
$$;
revoke all on function public.restricted_until(uuid, text) from public, anon, authenticated;

-- trigger arguments: (scope, name of the column that holds the person)
create or replace function public.enforce_restriction() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_user uuid := (to_jsonb(new) ->> tg_argv[1])::uuid; v_until timestamptz;
begin
  v_until := public.restricted_until(v_user, tg_argv[0]);
  if v_until is not null then
    raise exception 'restricted' using detail = tg_argv[0] || ' ' || to_char(v_until at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  end if;
  return new;
end $$;
revoke all on function public.enforce_restriction() from public, anon, authenticated;

-- "aa_" so it runs BEFORE the spam guard and the rate limiter (BEFORE triggers fire in name order): the person gets the real reason.
drop trigger if exists aa_restricted on public.posts;
create trigger aa_restricted before insert on public.posts for each row execute function public.enforce_restriction('posts', 'author_id');
drop trigger if exists aa_restricted_edit on public.posts;
create trigger aa_restricted_edit before update on public.posts for each row
  when (new.body is distinct from old.body or new.title is distinct from old.title) execute function public.enforce_restriction('posts', 'author_id');
drop trigger if exists aa_restricted on public.scheduled_posts;
create trigger aa_restricted before insert on public.scheduled_posts for each row execute function public.enforce_restriction('posts', 'author_id');
drop trigger if exists aa_restricted on public.post_comments;
create trigger aa_restricted before insert on public.post_comments for each row execute function public.enforce_restriction('comments', 'author_id');
drop trigger if exists aa_restricted on public.wall_comments;
create trigger aa_restricted before insert on public.wall_comments for each row execute function public.enforce_restriction('comments', 'author_id');
drop trigger if exists aa_restricted on public.messages;
create trigger aa_restricted before insert on public.messages for each row execute function public.enforce_restriction('messages', 'sender_id');
-- editing an old message is blocked too, but "delete" (which writes the marker text) stays possible
drop trigger if exists aa_restricted_edit on public.messages;
create trigger aa_restricted_edit before update on public.messages for each row
  when (new.body is distinct from old.body and new.body <> '[message deleted]') execute function public.enforce_restriction('messages', 'sender_id');

-- ---------- 3) what the person sees about themselves ----------
create or replace function public.my_restrictions() returns table (scopes text[], expires_at timestamptz, user_message text)
language sql stable security definer set search_path = public as $$
  select r.scopes, r.expires_at, r.user_message from public.account_restrictions r
   where r.user_id = auth.uid() and r.lifted_at is null and r.expires_at > now() order by r.expires_at desc
$$;
revoke all on function public.my_restrictions() from public, anon;
grant execute on function public.my_restrictions() to authenticated;

-- ---------- 4) staff actions ----------
create or replace function public.admin_restrict_user(p_user uuid, p_scopes text[], p_hours int, p_reason text default null, p_user_message text default null)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare
  v_scopes text[]; v_username text; v_id uuid; v_expires timestamptz; v_notified boolean;
  v_msg  text := nullif(btrim(coalesce(p_user_message, '')), '');
  v_note text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.assert_moderator();
  if p_user = auth.uid() then raise exception 'cannot_restrict_self'; end if;
  v_scopes := array(select distinct s from unnest(coalesce(p_scopes, '{}')) s order by s);
  if cardinality(v_scopes) = 0 or not (v_scopes <@ array['posts', 'comments', 'messages']) then raise exception 'bad_scope'; end if;
  if p_hours is null or p_hours not between 1 and 8760 then raise exception 'bad_duration'; end if;
  if v_msg is null or char_length(v_msg) < 5 then raise exception 'reason_required'; end if;      -- the person must be told why
  if char_length(v_msg) > 300 or char_length(coalesce(v_note, '')) > 300 then raise exception 'reason_too_long'; end if;
  select username into v_username from public.profiles where id = p_user;
  if not found then raise exception 'not_found'; end if;
  -- admins are untouchable, moderators only by an admin
  if exists (select 1 from auth.users u join public.admin_emails a on a.email = lower(u.email) where u.id = p_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.staff_roles where user_id = p_user) and public.staff_role() <> 'admin' then raise exception 'forbidden' using errcode = '42501'; end if;

  v_expires := now() + make_interval(hours => p_hours);
  insert into public.account_restrictions (user_id, scopes, expires_at, reason, user_message, created_by)
    values (p_user, v_scopes, v_expires, v_note, v_msg, auth.uid()) returning id into v_id;
  v_notified := public.queue_mod_mail('account_restricted', p_user, jsonb_build_object(
    'scopes', to_jsonb(v_scopes), 'expires_at', v_expires, 'reason_text', v_msg));
  perform public.log_admin('restrict_user', p_user::text,
    jsonb_build_object('username', v_username, 'scopes', to_jsonb(v_scopes), 'hours', p_hours, 'reason', v_note));
  return jsonb_build_object('id', v_id, 'expires_at', v_expires, 'notified', v_notified);
end $$;

create or replace function public.admin_lift_restriction(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_username text;
begin
  perform public.assert_moderator();
  update public.account_restrictions set lifted_at = now(), lifted_by = auth.uid()
   where id = p_id and lifted_at is null and expires_at > now() returning user_id into v_user;
  if not found then raise exception 'not_found'; end if;
  select username into v_username from public.profiles where id = v_user;
  perform public.log_admin('lift_restriction', v_user::text, jsonb_build_object('username', v_username));
end $$;

-- active ones by default; p_user narrows to one person; p_active_only = false adds the history
create or replace function public.admin_restrictions(p_active_only boolean default true, p_user uuid default null, p_limit int default 100)
returns table (id uuid, user_id uuid, username text, display_name text, scopes text[], created_at timestamptz, expires_at timestamptz,
               lifted_at timestamptz, active boolean, reason text, user_message text, by_username text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_moderator();
  return query
  select r.id, r.user_id, p.username, p.display_name, r.scopes, r.created_at, r.expires_at, r.lifted_at,
         (r.lifted_at is null and r.expires_at > now()), r.reason, r.user_message, b.username
    from public.account_restrictions r
    left join public.profiles p on p.id = r.user_id
    left join public.profiles b on b.id = r.created_by
   where (p_user is null or r.user_id = p_user)
     and (not coalesce(p_active_only, true) or (r.lifted_at is null and r.expires_at > now()))
   order by r.created_at desc limit least(greatest(coalesce(p_limit, 100), 1), 200);
end $$;

-- moderators need to find a member by name (admin_search_users is admin-only and shows more than a moderator needs)
create or replace function public.staff_search_users(p_q text, p_limit int default 8)
returns table (id uuid, username text, display_name text, avatar_path text, restricted boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare q text := lower(btrim(coalesce(p_q, '')));
begin
  perform public.assert_moderator();
  if char_length(q) < 2 then return; end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  select p.id, p.username, p.display_name, p.avatar_path,
         exists (select 1 from public.account_restrictions r where r.user_id = p.id and r.lifted_at is null and r.expires_at > now())
    from public.profiles p
   where lower(p.username) like q || '%' or lower(p.display_name) like q || '%'
   order by p.username limit least(greatest(coalesce(p_limit, 8), 1), 20);
end $$;

-- ---------- 5) the "restricted" email ----------
alter table public.moderation_outbox drop constraint if exists moderation_outbox_kind_check;
alter table public.moderation_outbox add constraint moderation_outbox_kind_check
  check (kind in ('content_removed', 'account_banned', 'post_removed', 'comment_removed', 'account_deleted', 'account_restricted'));

-- ---------- 6) the data export covers polls and restrictions too ----------
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'fiiyou_export', 1, 'exported_at', now(),
    'profile',       (select to_jsonb(p) - 'is_official' from public.profiles p where p.id = me),
    'cards',         (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.profile_cards c where c.profile_id = me),
    'photos',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.photos x where x.owner_id = me),
    'top_friends',   (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.top_friends t where t.profile_id = me),
    'friendships',   (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.friendships f where me in (f.requester_id, f.addressee_id)),
    'posts',         (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.posts p where p.author_id = me),
    'poll_options',  (select coalesce(jsonb_agg(to_jsonb(o)), '[]') from public.poll_options o join public.posts p on p.id = o.post_id where p.author_id = me),
    'poll_votes',    (select coalesce(jsonb_agg(to_jsonb(v)), '[]') from public.poll_votes v where v.user_id = me),
    'post_comments', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.post_comments c where c.author_id = me),
    'post_likes',    (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from public.post_likes l where l.user_id = me),
    'photo_likes',   (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from public.photo_likes l where l.user_id = me),
    'wall_written',  (select coalesce(jsonb_agg(to_jsonb(w)), '[]') from public.wall_comments w where w.author_id = me),
    'wall_received', (select coalesce(jsonb_agg(to_jsonb(w)), '[]') from public.wall_comments w where w.profile_id = me),
    'messages',      (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at), '[]') from public.messages m where me in (m.sender_id, m.recipient_id)),
    'places_created',(select coalesce(jsonb_agg(to_jsonb(pl)), '[]') from public.places pl where pl.created_by = me),
    'blocks',        (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.blocks b where b.blocker_id = me),
    'reports_filed', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from public.reports r where r.reporter_id = me),
    'restrictions',  (select coalesce(jsonb_agg(jsonb_build_object('scopes', r.scopes, 'created_at', r.created_at, 'expires_at', r.expires_at,
                        'lifted_at', r.lifted_at, 'message', r.user_message)), '[]') from public.account_restrictions r where r.user_id = me)
  );
end $$;

-- ---------- 7) grants (functions are executable by PUBLIC by default: lock every new one down explicitly) ----------
do $$
declare s text;
begin
  foreach s in array array[
    'public.admin_restrict_user(uuid,text[],int,text,text)', 'public.admin_lift_restriction(uuid)',
    'public.admin_restrictions(boolean,uuid,int)', 'public.staff_search_users(text,int)'
  ] loop
    execute format('revoke all on function %s from public, anon', s);
    execute format('grant execute on function %s to authenticated', s);
  end loop;
end $$;

notify pgrst, 'reload schema';
