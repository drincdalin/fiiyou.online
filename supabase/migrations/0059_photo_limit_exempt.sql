-- 0059: a group of people the admin has exempted from the 15-photo limit. Run after 0058.
--
-- * public.photo_limit_exempt holds the group. Like staff_roles it has RLS on and NO policies, so no client can read or write it:
--   only the SECURITY DEFINER functions below touch it. (A flag on profiles would be one policy mistake away from self-promotion.)
-- * photo_limit_of(user) is the single place that knows the numbers: 15 for everyone, 200 for the group.
--   200 is a safety ceiling, not a target: it keeps one account from filling the storage without limit. Raise it here if you ever need to.
-- * limit_photos() (the insert trigger from 0011 / 0058) now asks photo_limit_of(). It runs as its owner so it can read the group.
-- * my_photo_limit() lets the app show the right counter to the signed-in person (the database stays the real rule).
-- * admin_set_photo_exempt / admin_photo_exempt_list: admin only (not moderators), every change goes to the admin log.
-- * Removing someone from the group does not delete anything: a person above 15 keeps their photos and just cannot add more (same as 0058).

create table if not exists public.photo_limit_exempt (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid,
  created_at timestamptz not null default now()
);
alter table public.photo_limit_exempt enable row level security;      -- no policies: invisible to every client
revoke all on public.photo_limit_exempt from anon, authenticated;

create or replace function public.photo_limit_of(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.photo_limit_exempt where user_id = p_user) then 200 else 15 end
$$;
revoke all on function public.photo_limit_of(uuid) from public, anon, authenticated;   -- internal: the trigger and my_photo_limit() call it as owner

create or replace function public.my_photo_limit() returns int
language sql stable security definer set search_path = public as $$
  select public.photo_limit_of(auth.uid())
$$;
revoke all on function public.my_photo_limit() from public, anon;
grant execute on function public.my_photo_limit() to authenticated;

create or replace function public.limit_photos() returns trigger
language plpgsql security definer set search_path = public as $$
declare cap int;
begin
  perform pg_advisory_xact_lock(hashtextextended('photos:' || new.owner_id::text, 0));   -- two parallel uploads must not both read "cap - 1"
  cap := public.photo_limit_of(new.owner_id);
  if (select count(*) from public.photos where owner_id = new.owner_id) >= cap then
    if cap > 15 then raise exception 'photo_limit_max' using errcode = 'P0001'; end if;   -- someone in the group reached the ceiling
    raise exception 'photo_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.admin_set_photo_exempt(p_user uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin perform public.assert_admin();
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'not_found'; end if;
  if p_on then insert into public.photo_limit_exempt (user_id, granted_by) values (p_user, auth.uid()) on conflict (user_id) do nothing;
  else delete from public.photo_limit_exempt where user_id = p_user; end if;
  perform public.log_admin(case when p_on then 'add_photo_exempt' else 'remove_photo_exempt' end, p_user::text,
    (select jsonb_build_object('username', username) from public.profiles where id = p_user));
end $$;

create or replace function public.admin_photo_exempt_list() returns table (id uuid, username text, display_name text, avatar_path text, granted_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin perform public.assert_admin();
  return query select p.id, p.username, p.display_name, p.avatar_path, e.created_at
    from public.photo_limit_exempt e join public.profiles p on p.id = e.user_id order by e.created_at desc;
end $$;

do $$
declare s text;
begin
  foreach s in array array['public.admin_set_photo_exempt(uuid,boolean)', 'public.admin_photo_exempt_list()'] loop
    execute format('revoke all on function %s from public, anon', s);
    execute format('grant execute on function %s to authenticated', s);
  end loop;
end $$;
