-- 0059: the admin can lift the 15-photo limit for chosen people. Needs t.* helpers from 10_tests.sql.
do $$
declare adm uuid := gen_random_uuid(); mem uuid := gen_random_uuid(); vip uuid := gen_random_uuid(); i int; lim int;
begin
  perform t.as_admin();
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (adm, 'p59admin@t.t', now(), '{"username":"p59admin","display_name":"Boss"}'),
    (mem, 'p59member@t.t', now(), '{"username":"p59member","display_name":"Member"}'),
    (vip, 'p59vip@t.t', now(), '{"username":"p59vip","display_name":"Vip"}');
  insert into admin_emails (email) values ('p59admin@t.t');

  -- 1. everybody starts at 15 and can ask what their own limit is
  perform t.as_user(vip);
  perform t.ok(my_photo_limit() = 15, 'a normal member sees a limit of 15');

  -- 2. the group is invisible and untouchable for members, directly and through the functions
  perform t.fails('select * from public.photo_limit_exempt', 'members cannot read the exempt group', 'permission denied');
  perform t.fails(format($q$insert into public.photo_limit_exempt (user_id) values (%L)$q$, vip), 'members cannot add themselves to the group', 'permission denied');
  perform t.fails(format($q$select admin_set_photo_exempt(%L, true)$q$, vip), 'members cannot lift a limit', 'forbidden');
  perform t.fails('select * from admin_photo_exempt_list()', 'members cannot read the list', 'forbidden');
  perform t.fails(format($q$select photo_limit_of(%L)$q$, vip), 'the internal helper is not callable by members', 'permission denied');

  -- 3. a member at 15 photos is stopped
  for i in 1..15 loop
    insert into public.photos (owner_id, path, position) values (vip, vip::text || '/' || gen_random_uuid() || '.webp', i);
  end loop;
  perform t.fails(format($q$insert into public.photos (owner_id, path, position) values (%L, %L, 16)$q$, vip, vip::text || '/' || gen_random_uuid() || '.webp'),
    'at 15 the member is stopped', 'photo_limit');

  -- 4. an admin lifts the limit: the group lists the person, the limit changes, the action is logged
  perform t.as_user(adm);
  perform admin_set_photo_exempt(vip, true);
  perform admin_set_photo_exempt(vip, true);   -- twice is harmless
  perform t.ok((select count(*) from admin_photo_exempt_list() where username = 'p59vip') = 1, 'the person is in the group exactly once');
  perform t.ok((select count(*) from admin_log(50) where action = 'add_photo_exempt' and details->>'username' = 'p59vip') >= 1, 'lifting the limit is written to the admin log');
  perform t.fails(format($q$select admin_set_photo_exempt(%L, true)$q$, gen_random_uuid()), 'an unknown person cannot be added', 'not_found');

  perform t.as_user(vip);
  perform t.ok(my_photo_limit() = 200, 'the person now sees the higher limit');
  insert into public.photos (owner_id, path, position) values (vip, vip::text || '/' || gen_random_uuid() || '.webp', 16);
  perform t.ok((select count(*) from public.photos where owner_id = vip) = 16, 'the person can go past 15');

  -- 5. the lifted limit is a ceiling, not unlimited
  perform t.as_admin();
  alter table public.photos disable trigger photos_limit;
  for i in 17..200 loop
    insert into public.photos (owner_id, path, position) values (vip, vip::text || '/' || gen_random_uuid() || '.webp', i);
  end loop;
  alter table public.photos enable trigger photos_limit;
  perform t.as_user(vip);
  perform t.fails(format($q$insert into public.photos (owner_id, path, position) values (%L, %L, 201)$q$, vip, vip::text || '/' || gen_random_uuid() || '.webp'),
    'the group has a ceiling too', 'photo_limit_max');

  -- 6. it applies to that person only
  perform t.as_user(mem);
  perform t.ok(my_photo_limit() = 15, 'another member is still at 15');

  -- 7. restoring the limit deletes nothing: the person keeps their photos but cannot add
  perform t.as_user(adm);
  perform admin_set_photo_exempt(vip, false);
  perform t.ok((select count(*) from admin_photo_exempt_list() where username = 'p59vip') = 0, 'the person left the group');
  perform t.ok((select count(*) from admin_log(50) where action = 'remove_photo_exempt') >= 1, 'restoring the limit is logged too');
  perform t.as_user(vip);
  perform t.ok(my_photo_limit() = 15, 'the limit is back to 15');
  perform t.ok((select count(*) from public.photos where owner_id = vip) = 200, 'no photo was deleted');
  perform t.fails(format($q$insert into public.photos (owner_id, path, position) values (%L, %L, 999)$q$, vip, vip::text || '/' || gen_random_uuid() || '.webp'),
    'but nothing more can be added', 'photo_limit');

  perform t.as_admin();
end $$;
