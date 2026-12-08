-- 0067: no more 80-file cap in the media bucket; the folder rule is still enforced. Needs t.* helpers from 10_tests.sql.
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); i int;
begin
  perform t.as_admin();
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (a, 'm67a@t.t', now(), '{"username":"nocap67a","display_name":"Mia"}'),
    (b, 'm67b@t.t', now(), '{"username":"nocap67b","display_name":"Max"}');

  -- 1. well past the old limit of 80 files: all accepted
  perform t.as_user(a);
  for i in 1..95 loop
    insert into storage.objects (bucket_id, name, owner) values ('media', a::text || '/' || gen_random_uuid() || '.webp', a);
  end loop;
  perform t.ok((select count(*) from storage.objects where bucket_id = 'media' and name like a || '/%') = 95, 'an account can hold more than 80 files');

  -- 2. the folder rule still holds: nobody writes into someone else's folder
  perform t.fails(format($q$insert into storage.objects (bucket_id, name, owner) values ('media', %L, %L)$q$, b::text || '/' || gen_random_uuid() || '.webp', a),
    'writing into another person''s folder is still refused', 'row-level security');

  -- 3. other buckets are not opened up by this policy
  perform t.fails(format($q$insert into storage.objects (bucket_id, name, owner) values ('other', %L, %L)$q$, a::text || '/x.webp', a),
    'the policy only covers the media bucket', 'row-level security');

  perform t.as_admin();
end $$;
