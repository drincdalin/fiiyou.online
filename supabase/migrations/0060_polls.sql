-- =====================================================================
-- fiiyou 0060: polls on questions.   Run once in the Supabase SQL editor (after 0059).
--
-- A "Question" post (kind = 'ask') is now written as a question plus 2-6 answer choices.
--   * choices:   public.poll_options (label 1-80 characters, unique text per poll, in the order the author wrote them)
--   * votes:     public.poll_votes. ANONYMOUS: no client can read this table, not even the poll's author. Counts only, via poll_json().
--   * settings:  posts.poll_multi (pick several answers) and posts.poll_closes_at (null = never closes). The author can end a poll early.
--   * results:   a person sees the counts after voting, once the poll is closed, and always on their own poll (so nobody votes
--                just to peek). This is decided in the database, not in the app: a hidden count is never sent to the browser.
--   * changing your mind is allowed until the poll closes; sending an empty list takes your vote back.
--   * old text-only questions keep working: they simply have no poll.
--   * scheduled questions can carry a poll too (scheduled_posts.poll); the closing time counts from when the post goes out.
--
-- Everything is checked here, because the app talks to Supabase straight from the browser: anything enforced only in JS can be skipped.
-- Error codes raised: bad_poll | bad_vote | poll_closed | not_found | not_authenticated | forbidden
-- local_feed() and get_post() gain one more column at the end: `poll` (jsonb, null when the post has no poll).
-- =====================================================================

-- ---------- 1) tables ----------
alter table public.posts add column if not exists poll_multi boolean not null default false;
alter table public.posts add column if not exists poll_closes_at timestamptz;

create table if not exists public.poll_options (
  id       uuid primary key default gen_random_uuid(),
  post_id  uuid not null references public.posts(id) on delete cascade,
  position smallint not null check (position between 1 and 6),
  label    text not null check (char_length(label) between 1 and 80),
  unique (post_id, position)
);
create table if not exists public.poll_votes (
  option_id  uuid not null references public.poll_options(id) on delete cascade,
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (option_id, user_id)
);
create index if not exists poll_votes_post_user_idx on public.poll_votes (post_id, user_id);

alter table public.poll_options enable row level security;
alter table public.poll_votes   enable row level security;
-- options: readable wherever the post is readable (the subquery runs through the posts policy). Nobody writes them directly.
drop policy if exists poll_options_read on public.poll_options;
create policy poll_options_read on public.poll_options for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
revoke all on public.poll_options from anon;
revoke insert, update, delete on public.poll_options from authenticated;
-- votes: no policies at all = invisible to every client. Only the SECURITY DEFINER functions below touch them.
revoke all on public.poll_votes from anon, authenticated;

-- ---------- 2) the poll settings cannot be changed by a plain UPDATE on posts ----------
-- (the author could otherwise reopen a closed poll or switch to multiple answers after people voted). Only the functions below set the flag.
create or replace function public.guard_poll_columns() returns trigger language plpgsql as $$
begin
  if (new.poll_multi is distinct from old.poll_multi or new.poll_closes_at is distinct from old.poll_closes_at)
     and coalesce(current_setting('fiiyou.poll_write', true), '') <> 'on' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_poll_columns() from public, anon, authenticated;       -- trigger functions are never called by clients
drop trigger if exists posts_poll_guard on public.posts;
create trigger posts_poll_guard before update on public.posts for each row execute function public.guard_poll_columns();

-- ---------- 3) validation: one place for the rules ----------
-- Returns the cleaned choices (trimmed, inner spaces collapsed). 2-6 choices, 1-80 characters each, no two the same (ignoring case).
create or replace function public._poll_clean(p_options text[], p_hours int) returns text[]
language plpgsql immutable set search_path = public as $$
declare v text[]; x text; seen text[] := '{}';
begin
  if p_options is null then raise exception 'bad_poll'; end if;
  foreach x in array p_options loop
    x := btrim(regexp_replace(coalesce(x, ''), '\s+', ' ', 'g'));
    if x = '' then continue; end if;                       -- blank rows in the form are ignored
    if char_length(x) > 80 or lower(x) = any (seen) then raise exception 'bad_poll'; end if;
    seen := seen || lower(x); v := v || x;
  end loop;
  if v is null or cardinality(v) not between 2 and 6 then raise exception 'bad_poll'; end if;
  if p_hours is not null and p_hours not between 1 and 720 then raise exception 'bad_poll'; end if;   -- up to 30 days
  return v;
end $$;

-- Adds the choices to a post that was just created. Internal: callable by no client, only by the functions below.
create or replace function public._poll_attach(p_post uuid, p_options text[], p_multi boolean, p_hours int) returns void
language plpgsql security definer set search_path = public as $$
declare v text[] := public._poll_clean(p_options, p_hours); i int;
begin
  if not exists (select 1 from public.posts where id = p_post and kind = 'ask') then raise exception 'bad_poll'; end if;
  if exists (select 1 from public.poll_options where post_id = p_post) then raise exception 'bad_poll'; end if;
  for i in 1 .. cardinality(v) loop
    insert into public.poll_options (post_id, position, label) values (p_post, i, v[i]);
  end loop;
  perform set_config('fiiyou.poll_write', 'on', true);
  update public.posts set poll_multi = coalesce(p_multi, false),
         poll_closes_at = case when p_hours is null then null else now() + make_interval(hours => p_hours) end
   where id = p_post;
  perform set_config('fiiyou.poll_write', '', true);
end $$;
revoke all on function public._poll_clean(text[], int) from public, anon, authenticated;
revoke all on function public._poll_attach(uuid, text[], boolean, int) from public, anon, authenticated;

-- ---------- 4) create a question with a poll (one transaction: no question without its choices) ----------
-- SECURITY DEFINER only so it may call the internal helper; the author is always auth.uid(), and every trigger on posts
-- (spam guard, rate limit, restrictions) still fires on the insert exactly as for a normal post.
create or replace function public.create_poll_post(
  p_body text, p_options text[], p_multi boolean default false, p_hours int default null,
  p_locality int default null, p_place uuid default null, p_visibility text default 'public',
  p_image_path text default null, p_extra_images text[] default '{}')
returns public.posts language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); r public.posts;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  perform public._poll_clean(p_options, p_hours);          -- refuse early, before anything is written
  insert into public.posts (author_id, kind, body, locality_id, place_id, visibility, image_path, extra_images)
    values (v_uid, 'ask', p_body, p_locality, p_place, coalesce(p_visibility, 'public'), p_image_path, coalesce(p_extra_images, '{}'))
    returning * into r;
  perform public._poll_attach(r.id, p_options, p_multi, p_hours);
  select * into r from public.posts where id = r.id;
  return r;
end $$;
revoke all on function public.create_poll_post(text, text[], boolean, int, int, uuid, text, text, text[]) from public, anon;
grant execute on function public.create_poll_post(text, text[], boolean, int, int, uuid, text, text, text[]) to authenticated;

-- ---------- 5) reading a poll ----------
-- { multi, closes_at, closed, voters, show, mine: [option ids], options: [{ id, label, votes }] }
-- votes is null for every option while `show` is false. null when there is no poll or the caller may not see the post.
create or replace function public.poll_json(p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); po public.posts; v_closed boolean; v_mine uuid[]; v_show boolean; v_voters int;
begin
  if v_uid is null then return null; end if;
  select * into po from public.posts where id = p_post;
  if not found or po.kind <> 'ask' then return null; end if;
  -- the same rule as the posts_read policy (this function skips row level security so it can count votes)
  if not (po.author_id = v_uid or (not public.is_blocked_between(v_uid, po.author_id)
          and (po.visibility = 'public' or public.are_friends(po.author_id, v_uid)))) then return null; end if;
  if not exists (select 1 from public.poll_options where post_id = p_post) then return null; end if;
  v_closed := po.poll_closes_at is not null and po.poll_closes_at <= now();
  select coalesce(array_agg(option_id), '{}') into v_mine from public.poll_votes where post_id = p_post and user_id = v_uid;
  v_show := v_closed or po.author_id = v_uid or cardinality(v_mine) > 0;
  select count(distinct user_id) into v_voters from public.poll_votes where post_id = p_post;
  return jsonb_build_object('multi', po.poll_multi, 'closes_at', po.poll_closes_at, 'closed', v_closed, 'voters', v_voters,
    'show', v_show, 'mine', to_jsonb(v_mine),
    'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label,
                  'votes', case when v_show then (select count(*) from public.poll_votes v where v.option_id = o.id) end) order by o.position)
                from public.poll_options o where o.post_id = p_post));
end $$;
revoke all on function public.poll_json(uuid) from public, anon;
grant execute on function public.poll_json(uuid) to authenticated;

-- ---------- 6) voting ----------
create or replace function public.vote_poll(p_post uuid, p_options uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); po public.posts; v_opts uuid[]; n int; v_max int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into po from public.posts where id = p_post;
  if not found or public.poll_json(p_post) is null then raise exception 'not_found'; end if;   -- also covers "you may not see this post"
  if po.poll_closes_at is not null and po.poll_closes_at <= now() then raise exception 'poll_closed'; end if;
  v_opts := coalesce((select array_agg(distinct x) from unnest(coalesce(p_options, '{}')) x), '{}');
  v_max := case when po.poll_multi then 6 else 1 end;       -- (kept out of the IF: plpgsql would stop at the CASE's THEN)
  if cardinality(v_opts) > v_max then raise exception 'bad_vote'; end if;
  select count(*) into n from public.poll_options where post_id = p_post and id = any (v_opts);
  if n <> cardinality(v_opts) then raise exception 'bad_vote'; end if;
  delete from public.poll_votes where post_id = p_post and user_id = v_uid;
  insert into public.poll_votes (option_id, post_id, user_id) select x, p_post, v_uid from unnest(v_opts) x;
  return public.poll_json(p_post);
end $$;
revoke all on function public.vote_poll(uuid, uuid[]) from public, anon;
grant execute on function public.vote_poll(uuid, uuid[]) to authenticated;

-- The author can end their own poll early. (Reopening is not possible: people may already have seen the final result.)
create or replace function public.close_poll(p_post uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.posts where id = p_post and author_id = v_uid and kind = 'ask')
     or not exists (select 1 from public.poll_options where post_id = p_post) then raise exception 'not_found'; end if;
  perform set_config('fiiyou.poll_write', 'on', true);
  update public.posts set poll_closes_at = now() where id = p_post and (poll_closes_at is null or poll_closes_at > now());
  perform set_config('fiiyou.poll_write', '', true);
  return public.poll_json(p_post);
end $$;
revoke all on function public.close_poll(uuid) from public, anon;
grant execute on function public.close_poll(uuid) to authenticated;

-- ---------- 7) feed + single post carry the poll ----------
drop function if exists public.local_feed(int, boolean, timestamptz, int, text, uuid, boolean, boolean);
create function public.local_feed(
  p_locality int default null, p_only_friends boolean default false, p_before timestamptz default null, p_limit int default 20,
  p_kind text default null, p_place uuid default null, p_upcoming boolean default false, p_no_events boolean default false)
returns table (id uuid, author_id uuid, locality_id int, kind text, title text, body text, image_path text, extra_images text[], event_at timestamptz,
  event_place text, place_id uuid, place_name text, visibility text, created_at timestamptz, edited_at timestamptz,
  author_username text, author_display_name text, author_avatar_path text, author_official boolean, author_is_friend boolean,
  comment_count bigint, like_count bigint, liked boolean, poll jsonb)
language sql stable set search_path = public as $$
  select po.id, po.author_id, po.locality_id, po.kind, po.title, po.body, po.image_path, po.extra_images, po.event_at, po.event_place, po.place_id, pl.name,
         po.visibility, po.created_at, po.edited_at, pr.username, pr.display_name, pr.avatar_path, pr.is_official,
         exists (select 1 from public.friendships f where f.status = 'accepted' and ((f.requester_id = auth.uid() and f.addressee_id = po.author_id) or (f.requester_id = po.author_id and f.addressee_id = auth.uid()))),
         (select count(*) from public.post_comments c where c.post_id = po.id),
         (select count(*) from public.post_likes l where l.post_id = po.id),
         exists (select 1 from public.post_likes l where l.post_id = po.id and l.user_id = auth.uid()),
         case when po.kind = 'ask' then public.poll_json(po.id) end
  from public.posts po
  join public.profiles pr on pr.id = po.author_id
  left join public.places pl on pl.id = po.place_id
  where (p_locality is null or po.locality_id = p_locality)
    and (p_before is null or po.created_at < p_before)
    and (p_kind is null or po.kind = p_kind)
    and (p_place is null or po.place_id = p_place)
    and (not p_upcoming or po.event_at >= now() - interval '3 hours')
    and (not p_no_events or po.kind <> 'event')
    and (not p_only_friends or po.author_id = auth.uid() or exists (
          select 1 from public.friendships f where f.status = 'accepted'
            and ((f.requester_id = auth.uid() and f.addressee_id = po.author_id) or (f.requester_id = po.author_id and f.addressee_id = auth.uid()))))
  order by case when p_upcoming then po.event_at end asc nulls last, po.created_at desc
  limit least(greatest(p_limit, 1), 50)
$$;
revoke all on function public.local_feed(int, boolean, timestamptz, int, text, uuid, boolean, boolean) from public, anon;
grant execute on function public.local_feed(int, boolean, timestamptz, int, text, uuid, boolean, boolean) to authenticated;

drop function if exists public.get_post(uuid);
create function public.get_post(p_id uuid)
returns table (id uuid, author_id uuid, locality_id int, kind text, title text, body text, image_path text, extra_images text[], event_at timestamptz,
  event_place text, place_id uuid, place_name text, visibility text, created_at timestamptz, edited_at timestamptz,
  author_username text, author_display_name text, author_avatar_path text, author_official boolean, author_is_friend boolean,
  comment_count bigint, like_count bigint, liked boolean, poll jsonb)
language sql stable set search_path = public as $$
  select po.id, po.author_id, po.locality_id, po.kind, po.title, po.body, po.image_path, po.extra_images, po.event_at, po.event_place, po.place_id, pl.name,
         po.visibility, po.created_at, po.edited_at, pr.username, pr.display_name, pr.avatar_path, pr.is_official,
         exists (select 1 from public.friendships f where f.status = 'accepted' and ((f.requester_id = auth.uid() and f.addressee_id = po.author_id) or (f.requester_id = po.author_id and f.addressee_id = auth.uid()))),
         (select count(*) from public.post_comments c where c.post_id = po.id),
         (select count(*) from public.post_likes l where l.post_id = po.id),
         exists (select 1 from public.post_likes l where l.post_id = po.id and l.user_id = auth.uid()),
         case when po.kind = 'ask' then public.poll_json(po.id) end
  from public.posts po
  join public.profiles pr on pr.id = po.author_id
  left join public.places pl on pl.id = po.place_id
  where po.id = p_id
$$;
revoke all on function public.get_post(uuid) from public, anon;
grant execute on function public.get_post(uuid) to authenticated;

-- ---------- 8) scheduled questions ----------
-- scheduled_posts.poll = { options: [...], multi: bool, hours: int|null }. Checked and cleaned when it is saved, so publishing never fails on it.
alter table public.scheduled_posts add column if not exists poll jsonb;
create or replace function public.check_scheduled_poll() returns trigger language plpgsql security definer set search_path = public as $$
declare v text[]; h int;
begin
  if new.poll is null then return new; end if;
  if new.kind <> 'ask' or jsonb_typeof(new.poll) <> 'object' or jsonb_typeof(new.poll -> 'options') is distinct from 'array' then raise exception 'bad_poll'; end if;
  h := nullif(new.poll ->> 'hours', '')::int;
  v := public._poll_clean(array(select jsonb_array_elements_text(new.poll -> 'options')), h);
  new.poll := jsonb_build_object('options', to_jsonb(v), 'multi', coalesce((new.poll ->> 'multi')::boolean, false), 'hours', h);
  return new;
end $$;
revoke all on function public.check_scheduled_poll() from public, anon, authenticated;
drop trigger if exists scheduled_posts_poll on public.scheduled_posts;
create trigger scheduled_posts_poll before insert on public.scheduled_posts for each row execute function public.check_scheduled_poll();

-- same as 0029, plus: a scheduled question gets its choices when it goes out
create or replace function public.publish_due_posts() returns int language plpgsql security definer set search_path = public as $$
declare r public.scheduled_posts; n int := 0; v_id uuid;
begin
  for r in select * from public.scheduled_posts where publish_at <= now() order by publish_at limit 50 for update skip locked loop
    begin
      insert into public.posts (author_id, kind, title, body, image_path, extra_images, locality_id, place_id, visibility, event_at, event_place)
        values (r.author_id, r.kind, r.title, r.body, r.image_path, r.extra_images, r.locality_id, r.place_id, r.visibility, r.event_at, r.event_place)
        returning id into v_id;
      if r.poll is not null then
        perform public._poll_attach(v_id, array(select jsonb_array_elements_text(r.poll -> 'options')),
                                    coalesce((r.poll ->> 'multi')::boolean, false), nullif(r.poll ->> 'hours', '')::int);
      end if;
      delete from public.scheduled_posts where id = r.id;
      n := n + 1;
    exception when others then      -- the sub-transaction also rolls back the post when its poll failed
      raise notice 'scheduled post % not published yet: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.publish_due_posts() from public, anon;
grant execute on function public.publish_due_posts() to authenticated;

notify pgrst, 'reload schema';
