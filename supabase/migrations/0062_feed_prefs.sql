-- 0062: Feed Tuner preferences live on the account (profiles.feed_prefs), so they follow a person across devices and browsers.
--
-- What is stored: { v, algo, hasChosen, dismissCount, lastDismissedAt, updatedAt }  (written and validated by the app; see src/lib/feedAlgoStore.js)
--   NULL = this account has never synced Feed Tuner. The app then migrates whatever the browser kept in localStorage (fy:diy:<id>) on first load.
--
-- Privacy: other signed-in people can read profiles (profiles_read, 0003), and the topics / muted words in feed_prefs are private.
--   So feed_prefs is NOT readable through the table: SELECT is granted column by column to everything except feed_prefs, and the owner reads
--   it through my_feed_prefs() (SECURITY DEFINER, own row only). Writing uses a column-level UPDATE grant, like every other editable profile column (0011).
--   Consequence: `select *` on profiles no longer works for the API roles; the app now lists its columns (src/api/profiles.js).
--   Any NEW profiles column needs its own `grant select (col) on public.profiles to authenticated;`.
--
-- Safe to re-run. Rollback at the bottom.

-- ---- 1) the column: nullable, no default (NULL = never synced), shape and size checked ----
alter table public.profiles add column if not exists feed_prefs jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_feed_prefs_check' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_feed_prefs_check
      check (feed_prefs is null or (jsonb_typeof(feed_prefs) = 'object' and length(feed_prefs::text) <= 8192));
  end if;
end $$;

-- ---- 2) writes: same column-level grant pattern as phone_theme (0054); RLS profiles_update_own (id = auth.uid()) still decides which row ----
grant update (feed_prefs) on public.profiles to authenticated;

-- ---- 3) reads: every column except feed_prefs, for everyone signed in. Built from the live column list so nothing existing is lost. ----
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles' and column_name <> 'feed_prefs';
  execute 'revoke select on public.profiles from authenticated';
  execute format('grant select (%s) on public.profiles to authenticated', cols);
end $$;

-- ---- 4) the owner reads their own value ----
create or replace function public.my_feed_prefs() returns jsonb
language sql stable security definer set search_path = public as $$
  select feed_prefs from public.profiles where id = auth.uid()
$$;
revoke all on function public.my_feed_prefs() from public, anon;
grant execute on function public.my_feed_prefs() to authenticated;

-- Check after applying (should return no rows): the column must not be readable by the API role.
--   select 1 where has_column_privilege('authenticated', 'public.profiles', 'feed_prefs', 'select');

-- ---- rollback (run only to undo) ----
-- drop function if exists public.my_feed_prefs();
-- grant select on public.profiles to authenticated;
-- alter table public.profiles drop constraint if exists profiles_feed_prefs_check;
-- alter table public.profiles drop column if exists feed_prefs;
