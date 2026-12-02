-- 0064: a phone sticker is a free box on the page ({ x, y, w, rot, z }), with no card and no edge.
-- Needs the t.* helpers from 10_tests.sql. Fails (first assertions) without 0064: 0063 rejects `w`,
-- `rot` and `z` on a sticker.
do $$
declare a uuid := gen_random_uuid();
        cid uuid; sid uuid;
begin
  perform t.as_admin();

  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (a, 'c64a@t.t', now(), '{"username":"phone64a","display_name":"Ada"}');

  select id into cid from public.profile_cards where profile_id = a and type = 'about';

  perform t.as_user(a);
  insert into public.profile_cards (profile_id, type, content) values (a, 'sticker', '{"images":[]}') returning id into sid;

  -- 1. the free model is accepted and stored: a place on the page, its own size, rotation and z
  update public.profile_cards set phone_layout = '{"x":50,"y":30,"w":15,"rot":-12,"z":3}'::jsonb where id = sid;
  perform t.ok((select phone_layout->>'x' = '50' and phone_layout->>'y' = '30' and phone_layout->>'w' = '15'
                       and phone_layout->>'rot' = '-12' and phone_layout->>'z' = '3'
                from public.profile_cards where id = sid),
    'a free sticker layout { x, y, w, rot, z } is accepted and saved');

  -- 2. no card and no edge are needed: a width on its own is a valid layout
  update public.profile_cards set phone_layout = '{"w":10}'::jsonb where id = sid;
  perform t.ok((select phone_layout->>'w' = '10' and not (phone_layout ? 'pin')
                from public.profile_cards where id = sid),
    'a sticker with only a width is accepted (no pin, no edge)');

  -- 3. the centre and the width may carry two decimals (the client rounds to 2)
  update public.profile_cards set phone_layout = '{"x":12.5,"y":7.25,"w":15.5}'::jsonb where id = sid;
  perform t.ok((select phone_layout->>'x' = '12.5' and phone_layout->>'y' = '7.25' and phone_layout->>'w' = '15.5'
                from public.profile_cards where id = sid),
    'x / y / w keep two decimals');

  update public.profile_cards set phone_layout = '{"visible":false,"x":0,"y":100,"w":4}'::jsonb where id = sid;
  perform t.ok((select phone_layout->>'w' = '4' and (phone_layout->>'visible')::boolean is false
                from public.profile_cards where id = sid),
    'the ends of the range (0, 100, 4) and a phone-only hide are accepted');

  -- 4. a centre outside the page, or a width outside 4..60, is rejected
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":101,"w":10}', sid),
    'a centre past the right edge is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"y":-1,"w":10}', sid),
    'a centre above the page is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":61}', sid),
    'a width above 60% is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":3}', sid),
    'a width below 4% is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":10,"x":12.505}', sid),
    'more than two decimals is rejected', 'check constraint');

  -- 5. rot and z are whole numbers in their own ranges
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":10,"rot":361}', sid),
    'a rotation past 360 is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":10,"rot":1.5}', sid),
    'a fractional rotation is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":10,"z":1000}', sid),
    'a stacking order past 999 is rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":10,"z":true}', sid),
    'a boolean stacking order is rejected', 'check constraint');

  -- 6. nothing else was widened: unknown and flow keys are still rejected on a sticker
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":10,"evil":1}', sid),
    'an unknown sticker key is still rejected', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"w":10,"order":3}', sid),
    'flow keys are still rejected on a sticker', 'check constraint');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"x":50,"y":50}', cid),
    'x / y on a flow card are still rejected', 'check constraint');

  -- 7. an old anchored layout still validates, so a row written by 0054–0063 can still be updated
  --    (the client converts it the first time the phone page draws it; see 0064's header)
  update public.profile_cards set phone_layout =
    format('{"pin":{"card":"%s","v":"b"},"x":120,"y":-40,"scale":1.5}', cid)::jsonb where id = sid;
  perform t.ok((select phone_layout->>'x' = '120' and phone_layout->>'scale' = '1.5'
                from public.profile_cards where id = sid),
    'a legacy pinned layout is still accepted, with its old ranges');
  perform t.fails(format('update public.profile_cards set phone_layout = %L where id = %L', '{"y":-30001}', sid),
    'a legacy offset is still bounded by its old range', 'check constraint');

  -- 8. a free layout is not confused with the flow-card rules (w is % for a sticker, units for a card)
  update public.profile_cards set phone_layout = '{"order":3,"w":900,"h":600}'::jsonb where id = cid;
  perform t.ok((select phone_layout->>'w' = '900' from public.profile_cards where id = cid),
    'a flow card still takes order / w / h in units');

  perform t.as_admin();
  raise notice '105_free_stickers PASSED';
end $$;
