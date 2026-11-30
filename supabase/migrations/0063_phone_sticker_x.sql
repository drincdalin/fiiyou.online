-- 0063: a phone sticker remembers its horizontal position.
-- 0054 lets a sticker's phone layout carry pin / y / scale, and is_valid_phone_layout rejects any
-- other key, so a sticker dragged left or right lost its x: the CHECK refused the write and the
-- client cleaner (src/lib/phoneLayout.js: cleanPhoneLayout) dropped the value before it was sent.
-- This migration adds `x` (an integer, -30000..30000 inclusive, optional) as the sticker key next to
-- `y`, and nothing else: the units are the same as `y`, so the range is the same range.
-- Replaces only the function; the CHECK constraint profile_cards_phone_layout_check (0054) already
-- calls it. Existing rows are untouched (no sticker has an x in phone_layout today, and an absent
-- key stays valid). See docs/PHONE_PROFILE.md and tests/104_phone_sticker_x.sql.

-- ---- rollback (run only to undo; restores the 0054 definition of the function) ----
-- Copied verbatim from supabase/migrations/0054_phone_profile.sql (lines 32-76), which is the
-- latest version that defines it (0055 does not redefine it; 0056 only re-grants it):
--
-- create or replace function public.is_valid_phone_layout(p_type text, c jsonb) returns boolean
-- language plpgsql immutable as $$
-- declare k text; v jsonb; n numeric;
-- begin
--   if c is null or jsonb_typeof(c) <> 'object' then return false; end if;
--   if length(c::text) > 1024 then return false; end if;
--   for k, v in select key, value from jsonb_each(c) loop
--     if k = 'visible' then
--       if jsonb_typeof(v) <> 'boolean' then return false; end if;
--     elsif p_type = 'sticker' then
--       if k = 'pin' then
--         if jsonb_typeof(v) <> 'object' then return false; end if;
--         if exists (select 1 from jsonb_object_keys(v) kk where kk not in ('card','v')) then return false; end if;
--         if not (v ? 'card' and v ? 'v') then return false; end if;
--         if jsonb_typeof(v->'card') not in ('string','null') then return false; end if;
--         if jsonb_typeof(v->'card') = 'string'
--            and (v->>'card') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
--         if jsonb_typeof(v->'v') <> 'string' or v->>'v' not in ('t','b') then return false; end if;
--       elsif k = 'y' then
--         if jsonb_typeof(v) <> 'number' then return false; end if;
--         n := (v #>> '{}')::numeric;
--         if n <> floor(n) or n not between -30000 and 30000 then return false; end if;
--       elsif k = 'scale' then
--         if jsonb_typeof(v) <> 'number' then return false; end if;
--         n := (v #>> '{}')::numeric;
--         if n < 0.2 or n > 5 then return false; end if;
--       else
--         return false;
--       end if;
--     else
--       if k = 'order' then
--         if jsonb_typeof(v) <> 'number' then return false; end if;
--         n := (v #>> '{}')::numeric;
--         if n <> floor(n) or n not between 0 and 79 then return false; end if;
--       elsif k = 'w' or k = 'h' then
--         if jsonb_typeof(v) <> 'number' then return false; end if;
--         n := (v #>> '{}')::numeric;
--         if n <> floor(n) or n not between 40 and 2000 then return false; end if;
--       else
--         return false;
--       end if;
--     end if;
--   end loop;
--   return true;
-- end $$;
--
-- The grants are unchanged by a create-or-replace, so undoing the function body is enough.

-- ---- the validator: 0054's body, plus `x` for a sticker (an integer offset, like `y`) ----
create or replace function public.is_valid_phone_layout(p_type text, c jsonb) returns boolean
language plpgsql immutable as $$
declare k text; v jsonb; n numeric;
begin
  if c is null or jsonb_typeof(c) <> 'object' then return false; end if;
  if length(c::text) > 1024 then return false; end if;
  for k, v in select key, value from jsonb_each(c) loop
    if k = 'visible' then
      if jsonb_typeof(v) <> 'boolean' then return false; end if;
    elsif p_type = 'sticker' then
      if k = 'pin' then
        if jsonb_typeof(v) <> 'object' then return false; end if;
        if exists (select 1 from jsonb_object_keys(v) kk where kk not in ('card','v')) then return false; end if;
        if not (v ? 'card' and v ? 'v') then return false; end if;
        if jsonb_typeof(v->'card') not in ('string','null') then return false; end if;
        if jsonb_typeof(v->'card') = 'string'
           and (v->>'card') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
        if jsonb_typeof(v->'v') <> 'string' or v->>'v' not in ('t','b') then return false; end if;
      elsif k = 'y' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n <> floor(n) or n not between -30000 and 30000 then return false; end if;
      elsif k = 'x' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n <> floor(n) or n not between -30000 and 30000 then return false; end if;
      elsif k = 'scale' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n < 0.2 or n > 5 then return false; end if;
      else
        return false;
      end if;
    else
      if k = 'order' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n <> floor(n) or n not between 0 and 79 then return false; end if;
      elsif k = 'w' or k = 'h' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n <> floor(n) or n not between 40 and 2000 then return false; end if;
      else
        return false;
      end if;
    end if;
  end loop;
  return true;
end $$;

-- ---- grants: unchanged from 0056 (revoke PUBLIC + anon, execute for the writing roles) ----
-- create-or-replace keeps the existing privileges; these lines state them so a fresh replay of the
-- migrations ends in the same place as an upgrade, without leaving EXECUTE on PUBLIC.
revoke all on function public.is_valid_phone_layout(text, jsonb) from public, anon;
grant execute on function public.is_valid_phone_layout(text, jsonb) to authenticated;

do $$ begin if exists (select 1 from pg_roles where rolname='service_role') then grant execute on function public.is_valid_phone_layout(text, jsonb) to service_role; end if; end $$;
