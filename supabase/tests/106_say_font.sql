-- 0065: profiles.theme accepts the say-hi card's own face.
-- say_font: handwriting | sans | mono | serif
-- Needs the t.* helpers from 10_tests.sql. Fails (the first assertions) without 0065: the
-- validator rejects the key, so a profile save with it fails profiles_theme_check.
do $$
declare a uuid := gen_random_uuid();
begin
  perform t.as_admin();

  -- 1. a value of say_font: "serif" is accepted
  perform t.ok(public.is_valid_theme('{"say_font":"serif"}'::jsonb),
    'say_font "serif" is accepted');

  -- 2. the key sits beside the theme keys profiles already carry
  perform t.ok(public.is_valid_theme('{"accent_color":"#e0262f","font":"ubuntu","say_font":"handwriting"}'::jsonb),
    'say_font sits beside the existing theme keys');

  -- 3. the four ids offered, and only those
  perform t.ok(public.is_valid_theme('{"say_font":"handwriting"}'::jsonb)
           and public.is_valid_theme('{"say_font":"sans"}'::jsonb)
           and public.is_valid_theme('{"say_font":"mono"}'::jsonb)
           and public.is_valid_theme('{"say_font":"serif"}'::jsonb),
    'every offered “say hi” face is accepted');

  -- 4. a value not offered is refused
  perform t.ok(not public.is_valid_theme('{"say_font":"comic"}'::jsonb),
    'say_font "comic" is rejected');

  -- 5. a non-string is still refused, like every other theme value
  perform t.ok(not public.is_valid_theme('{"say_font":true}'::jsonb),
    'a non-string say_font is rejected');

  -- 6. a theme saved before 0065 (no key) is still valid
  perform t.ok(public.is_valid_theme('{"font":"ubuntu","accent_color":"#b3121b"}'::jsonb),
    'a theme without say_font is still accepted');

  -- 7. the profile CHECK stores the choice, so it survives a reload
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (a, 'c65a@t.t', now(), '{"username":"font65a","display_name":"Ada"}');

  perform t.as_user(a);
  update public.profiles set theme = theme || '{"say_font":"serif"}'::jsonb where id = a;
  perform t.ok((select theme->>'say_font' = 'serif' from public.profiles where id = a),
    'the profile saves say_font "serif"');

  -- 8. the check constraint refuses an id that is not offered
  perform t.fails(format('update public.profiles set theme = theme || %L::jsonb where id = %L',
                         '{"say_font":"comic"}', a),
    'the profile refuses say_font "comic"', 'check constraint');

  perform t.as_admin();
  raise notice '106_say_font PASSED';
end $$;
