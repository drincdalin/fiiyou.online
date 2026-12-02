-- 0064: a phone sticker is FREE — it has a place on the page, not a card to hang from.
--
-- 0054–0063 model a sticker's phone layout as an ANCHORED box: `pin` ({card, v} — the card it hangs
-- from and which of its edges), `x` / `y` (offsets in that card's units) and `scale`. That is the
-- version the owner rejected: a sticker dragged anywhere jumped back to its card, and its size could
-- only be a multiple of the desktop one. The new model is one box on the page:
--
--   { x, y, w, rot, z, visible }   x, y  = the CENTRE, in % of the phone page (0–100, 2 decimals)
--                                  w     = the width, in % of the page (4–60, 2 decimals)
--                                  rot   = rotation in degrees (integer, -360…360)
--                                  z     = stacking order on the phone page (integer, 0–999)
--                                  visible = hidden on the phone only (optional, boolean)
--
-- No card id and no edge: the value no longer depends on anything on the page.
--
-- The OLD keys stay ACCEPTED, and only for a row that has no `w`, because a CHECK is re-evaluated on
-- every UPDATE of the row: without that, any sticker still holding a 0054–0063 layout could not even
-- have its title or its desktop rotation changed until it was rewritten. The client
-- (src/lib/phoneLayout.js, cleanPhoneLayout) never writes them: the first time the phone page draws
-- such a sticker it is measured where the anchored model put it and converted to the free model
-- (App.jsx), so nothing jumps and nothing is lost. Once no row carries them, a follow-up migration
-- can drop the legacy branch.
--
-- Replaces only the function; the CHECK constraint profile_cards_phone_layout_check (0054) already
-- calls it. Existing rows are untouched. See docs/PHONE_PROFILE.md and tests/105_free_stickers.sql.

-- ---- rollback (run only to undo; restores the 0063 definition of the function) ----
-- Copied verbatim from supabase/migrations/0063_phone_sticker_x.sql, the latest version before this
-- one (0063 itself replaced 0054's body; 0055 does not redefine it, 0056 only re-grants it):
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
--       elsif k = 'x' then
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

-- ---- the validator: flow cards as before; stickers are a free box on the page ----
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
      if k = 'x' or k = 'y' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if c ? 'w' then
          -- the free model: a centre in % of the page, at most 2 decimals
          if n < 0 or n > 100 or n <> round(n, 2) then return false; end if;
        else
          -- an old anchored offset in units of its card (0054–0063), integers in the old range
          if n <> floor(n) or n not between -30000 and 30000 then return false; end if;
        end if;
      elsif k = 'w' then
        -- the sticker's width, in % of the page: 4–60, at most 2 decimals
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n < 4 or n > 60 or n <> round(n, 2) then return false; end if;
      elsif k = 'rot' then
        -- degrees, a whole number
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n <> floor(n) or n not between -360 and 360 then return false; end if;
      elsif k = 'z' then
        -- stacking order on the phone page, a whole number
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n <> floor(n) or n not between 0 and 999 then return false; end if;
      elsif k = 'pin' then
        -- LEGACY (0054–0063), write-only from old clients: see the header. Never written by this one.
        if jsonb_typeof(v) <> 'object' then return false; end if;
        if exists (select 1 from jsonb_object_keys(v) kk where kk not in ('card','v')) then return false; end if;
        if not (v ? 'card' and v ? 'v') then return false; end if;
        if jsonb_typeof(v->'card') not in ('string','null') then return false; end if;
        if jsonb_typeof(v->'card') = 'string'
           and (v->>'card') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
        if jsonb_typeof(v->'v') <> 'string' or v->>'v' not in ('t','b') then return false; end if;
      elsif k = 'scale' then
        -- LEGACY (0054–0063), same as pin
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
