-- 0063: a phone sticker's horizontal offset (x) is a valid, saved key.
-- Needs the t.* helpers from 10_tests.sql. Fails (first assertion, check constraint) without 0063.
do $$
declare a uuid := gen_random_uuid();
        cid uuid; sid uuid;
begin
  perform t.as_admin();

  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (a, 'c63a@t.t', now(), '{"username":"phone63a","display_name":"Ada"}');

  select id into cid from public.profile_cards where profile_id = a and type = 'about';

  perform t.as_user(a);
  insert into public.profile_cards (profile_id, type, content) values (a, 'sticker', '{"images":[]}') returning id into sid;

  -- 1. a sticker keeps an x: the value is stored, so a drag left or right survives a reload
  update public.profile_cards set phone_layout = '{"x":120,"y":-40,"scale":1}'::jsonb where id = sid;
  perform t.ok((select phone_layout->>'x' = '120' and phone_layout->>'y' = '-40'
                from public.profile_cards where id = sid),
    'a sticker phone layout with x = 120 is accepted and saved');

  -- 2. the ends of the range are accepted, like y
  update public.profile_cards set phone_layout = '{"x":-30000}'::jsonb where id = sid;
  perform t.ok((select phone_layout->>'x' = '-30000' from public.profile_cards where id = sid),
    'x = -30000 (the low end) is accepted');
  update public.profile_cards set phone_layout = '{"x":30000}'::jsonb where id = sid;
  perform t.ok((select phone_layout->>'x' = '30000' from public.profile_cards where id = sid),
    'x = 30000 (the high end) is accepted');

  -- 3. an x outside the range is rejected
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":30001}', sid),
    'x above the max is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":-30001}', sid),
    'x below the min is rejected', 'check constraint');

  -- 4. a non-numeric x is rejected (a string, a bool, a fraction)
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":"120"}', sid),
    'a non-numeric x is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":true}', sid),
    'a boolean x is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":12.5}', sid),
    'a fractional x is rejected', 'check constraint');

  -- 5. nothing else was widened: x is a sticker key only, and the existing rules still hold
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":120}', cid),
    'x on a flow card is still rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"evil":1}', sid),
    'an unknown sticker key is still rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"order":3}', sid),
    'flow keys are still rejected on a sticker', 'check constraint');

  perform t.as_admin();
  raise notice '104_phone_sticker_x PASSED';
end $$;
