-- 0066: the OWNER chooses how their profile looks on a phone, and every visitor sees it.
-- 0054 lets profiles.phone_theme carry bg_image and font_size, and is_valid_phone_theme rejects any
-- other key, so the layout could only ever be a per-device preference (localStorage). This migration
-- adds `layout` — one of 'focused' | 'stacked' | 'media' — to the same phone_theme object, so it is
-- saved on the profile and read by everyone. The CSS that draws the three layouts already exists
-- (src/ui/phoneProfile.css, `.page.phoneview[data-preset=…]`); the ids are the ones in
-- src/lib/phonePreset.js.
-- Replaces only the function; the CHECK constraint profiles_phone_theme_check (0054) already calls it.
-- Existing rows are untouched (no phone_theme has a layout today, and an absent key stays valid).
-- See docs/PHONE_PROFILE.md and tests/107_phone_layout_preset.sql.

-- ---- rollback (run only to undo; restores the 0054 definition of the function) ----
-- Copied verbatim from supabase/migrations/0054_phone_profile.sql (lines 11-29), which is the
-- latest version that defines it (0055 and 0063/0064 do not redefine it; 0056 only re-grants it):
--
-- create or replace function public.is_valid_phone_theme(t jsonb) returns boolean
-- language plpgsql immutable as $$
-- declare k text; v jsonb; s text;
-- begin
--   if t is null or jsonb_typeof(t) <> 'object' then return false; end if;
--   if length(t::text) > 512 then return false; end if;
--   for k, v in select key, value from jsonb_each(t) loop
--     if jsonb_typeof(v) <> 'string' then return false; end if;
--     s := v #>> '{}';
--     if k = 'bg_image' then
--       if not public.is_media_path(s) then return false; end if;
--     elsif k = 'font_size' then
--       if s not in ('13','14','15','16','18') then return false; end if;
--     else
--       return false;
--     end if;
--   end loop;
--   return true;
-- end $$;
--
-- The grants are unchanged by a create-or-replace, so undoing the function body is enough.

-- ---- the validator: 0054's body, plus `layout` for the owner's phone layout ----
create or replace function public.is_valid_phone_theme(t jsonb) returns boolean
language plpgsql immutable as $$
declare k text; v jsonb; s text;
begin
  if t is null or jsonb_typeof(t) <> 'object' then return false; end if;
  if length(t::text) > 512 then return false; end if;
  for k, v in select key, value from jsonb_each(t) loop
    if jsonb_typeof(v) <> 'string' then return false; end if;
    s := v #>> '{}';
    if k = 'bg_image' then
      if not public.is_media_path(s) then return false; end if;
    elsif k = 'font_size' then
      if s not in ('13','14','15','16','18') then return false; end if;
    elsif k = 'layout' then
      if s not in ('focused','stacked','media') then return false; end if;
    else
      return false;
    end if;
  end loop;
  return true;
end $$;

-- ---- grants: unchanged from 0056 (revoke PUBLIC + anon, execute for the writing roles) ----
-- create-or-replace keeps the existing privileges; these lines state them so a fresh replay of the
-- migrations ends in the same place as an upgrade, without leaving EXECUTE on PUBLIC.
revoke all on function public.is_valid_phone_theme(jsonb) from public, anon;
grant execute on function public.is_valid_phone_theme(jsonb) to authenticated;

do $$ begin if exists (select 1 from pg_roles where rolname='service_role') then grant execute on function public.is_valid_phone_theme(jsonb) to service_role; end if; end $$;
