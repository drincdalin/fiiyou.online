-- 0066: the owner's phone layout is a valid, saved key on profiles.phone_theme.
-- Needs the t.* helpers from 10_tests.sql. Fails (first assertion, check constraint) without 0066:
-- 0054 rejects every key except bg_image and font_size.
do $$
declare a uuid := gen_random_uuid();
begin
  perform t.as_admin();

  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (a, 'c66a@t.t', now(), '{"username":"phone66a","display_name":"Ada"}');

  perform t.as_user(a);

  -- 1. all three layouts are accepted and stored
  update public.profiles set phone_theme = '{"layout":"focused"}'::jsonb where id = a;
  perform t.ok((select phone_theme->>'layout' = 'focused' from public.profiles where id = a),
    'layout = focused is accepted and saved');
  update public.profiles set phone_theme = '{"layout":"stacked"}'::jsonb where id = a;
  perform t.ok((select phone_theme->>'layout' = 'stacked' from public.profiles where id = a),
    'layout = stacked is accepted and saved');
  update public.profiles set phone_theme = '{"layout":"media"}'::jsonb where id = a;
  perform t.ok((select phone_theme->>'layout' = 'media' from public.profiles where id = a),
    'layout = media is accepted and saved');

  -- 2. it composes with the keys 0054 already allowed
  update public.profiles set phone_theme = '{"layout":"stacked","font_size":"18"}'::jsonb where id = a;
  perform t.ok((select phone_theme->>'layout' = 'stacked' and phone_theme->>'font_size' = '18'
                from public.profiles where id = a),
    'layout and font_size are saved together');

  -- 3. anything outside the three ids is rejected
  perform t.fails(format('update public.profiles set phone_theme = %L where id = %L', '{"layout":"grid"}', a),
    'layout = grid is rejected', 'check constraint');
  perform t.fails(format('update public.profiles set phone_theme = %L where id = %L', '{"layout":"Stacked"}', a),
    'a differently cased layout is rejected', 'check constraint');
  perform t.fails(format('update public.profiles set phone_theme = %L where id = %L', '{"layout":1}', a),
    'a non-string layout is rejected', 'check constraint');

  -- 4. nothing else was widened: the existing rules still hold
  perform t.fails(format('update public.profiles set phone_theme = %L where id = %L', '{"accent_color":"#ff0000"}', a),
    'the shared accent is still rejected', 'check constraint');
  perform t.fails(format('update public.profiles set phone_theme = %L where id = %L', '{"evil":"x"}', a),
    'an unknown phone-theme key is still rejected', 'check constraint');

  perform t.as_admin();
  raise notice '107_phone_layout_preset PASSED';
end $$;
