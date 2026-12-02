-- 0065: the theme validator accepts the say-hi card's own face.
--
-- The say-hi card lets its owner pick the face for the "say hi" line. 0045's
-- is_valid_theme() refuses every key it does not list, so storing that choice
-- in profiles.theme failed profiles_theme_check. This is 0045's function,
-- unchanged except for one line in `allowed`:
--
--   say_font  handwriting | sans | mono | serif   (sayHiFont.js SAY_FONTS)
--
-- It is a plain string like every other theme value; "handwriting" is the
-- stack the card printed before the choice existed. The "@handle" line has no
-- key of its own: it prints the profile's existing theme.font.
--
-- Safe to re-run.

create or replace function public.is_valid_theme(t jsonb) returns boolean
language plpgsql immutable as $$
declare k text; v jsonb; s text;
  allowed constant jsonb := '{
   "font":["default","ubuntu","serif","sans","mono","pixel","verdana","comic","custom"],
   "name_font":["default","ubuntu","serif","sans","mono","pixel","verdana","comic","custom"],
   "say_font":["handwriting","sans","mono","serif"],
   "radius":["0","4","6","8","10","12","14","16","18","20","24","28","32"], "step":["4","8","10","12","16"],
   "border_width":["0","1","2","3","4"], "border_style":["solid","dashed","dotted","double"],
   "shadow":["none","soft","hard"], "frame_opacity":["0","25","45","50","58","60","70","80","85","88","92","94","95","100"],
   "card_opacity":["0","50","58","70","85","88","100"], "blur":["0","2","4","6","8","16","20"], "overlay":["0","20","35","40","50","55","60","70","80","82","85","100"],
   "font_size":["13","14","15","16","18"], "name_case":["upper","normal"],
   "layout":["side-left","side-right","single"], "sidebar":["160","190","240"], "card_gap":["8","12","14","16","20","22","24","26","28","30","32","36"],
   "bg_repeat":["repeat","repeat-x","repeat-y","no-repeat","cover"], "bg_fixed":["fixed","scroll"],
   "cursor":["default","crosshair","pointer","help"]}';
begin
  if t is null or jsonb_typeof(t) <> 'object' then return false; end if;
  if length(t::text) > 2048 then return false; end if;
  for k, v in select key, value from jsonb_each(t) loop
    -- presets may carry their own id / name; they are metadata, not styling
    if k in ('id','name') then continue; end if;

    if jsonb_typeof(v) <> 'string' then return false; end if;
    s := v #>> '{}';
    if k in ('bg_color','text_color','link_color','accent_color','border_color','card_color','frame_color') then
      if not public.is_hex_color(s) then return false; end if;
    elsif k = 'bg_image' then
      if not public.is_media_path(s) then return false; end if;
    elsif k = 'font_file' then
      if not public.is_valid_font_path(s) then return false; end if;
    elsif allowed ? k then
      if not ((allowed -> k) ? s) then return false; end if;
    else return false; end if;
  end loop;
  return true;
end $$;
