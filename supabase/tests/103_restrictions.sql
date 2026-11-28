-- 0061: timed account restrictions. Needs the t.* helpers from 10_tests.sql.
-- (one DO block = one transaction, so now() never moves: "time passes" is simulated by moving the stored times into the past)
do $$
declare
  ad uuid := gen_random_uuid(); md uuid := gen_random_uuid(); md2 uuid := gen_random_uuid();
  x uuid := gen_random_uuid(); y uuid := gen_random_uuid();
  rid uuid; rid2 uuid; res jsonb; own_post uuid; own_msg uuid; pq uuid; n int; detail text; sched uuid;
begin
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (ad,  'r59admin@t.t', now(), '{"username":"r59admin","display_name":"Admin"}'),
    (md,  'r59mod@t.t',   now(), '{"username":"r59mod","display_name":"Mod"}'),
    (md2, 'r59mod2@t.t',  now(), '{"username":"r59mod2","display_name":"Mod2"}'),
    (x,   'r59x@t.t',     now(), '{"username":"r59xavier","display_name":"Xavier"}'),
    (y,   'r59y@t.t',     now(), '{"username":"r59yara","display_name":"Yara"}');
  update auth.users set created_at = now() - interval '30 days' where id in (ad, md, md2, x, y);
  perform t.as_admin();
  insert into admin_emails (email) values ('r59admin@t.t');
  insert into staff_roles (user_id, role) values (md, 'moderator'), (md2, 'moderator');
  insert into friendships (requester_id, addressee_id, status) values (x, y, 'accepted');
  insert into posts (author_id, body) values (y, 'Yara''s post') returning id into pq;
  insert into posts (author_id, body) values (x, 'Xavier''s older post') returning id into own_post;
  insert into messages (sender_id, recipient_id, body) values (x, y, 'an old message') returning id into own_msg;

  -- ---------- who may restrict ----------
  perform t.as_user(y);
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, 'Please stop')$q$, x), 'a member cannot restrict anyone', 'forbidden');
  perform t.fails('select * from admin_restrictions()', 'a member cannot list restrictions', 'forbidden');
  perform t.fails($q$select * from staff_search_users('xa')$q$, 'a member cannot search users as staff', 'forbidden');
  perform t.ok(not has_table_privilege('authenticated', 'public.account_restrictions', 'select'), 'the restrictions table is closed to clients');
  perform t.ok(not has_function_privilege('authenticated', 'public.restricted_until(uuid,text)', 'execute'), 'restricted_until is internal');

  perform t.as_user(md);
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, 'Please stop')$q$, md), 'cannot restrict yourself', 'cannot_restrict_self');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, 'Please stop')$q$, ad), 'nobody can restrict an admin', 'forbidden');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, 'Please stop')$q$, md2), 'a moderator cannot restrict another moderator', 'forbidden');
  perform t.fails(format($q$select admin_restrict_user(%L, array['likes'], 24, null, 'Please stop')$q$, x), 'an unknown scope is refused', 'bad_scope');
  perform t.fails(format($q$select admin_restrict_user(%L, array[]::text[], 24, null, 'Please stop')$q$, x), 'at least one scope is needed', 'bad_scope');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 0, null, 'Please stop')$q$, x), 'a duration of 0 is refused', 'bad_duration');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 8761, null, 'Please stop')$q$, x), 'more than a year is refused', 'bad_duration');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, null)$q$, x), 'the person must be told why', 'reason_required');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, 'no')$q$, x), 'a too-short message is refused', 'reason_required');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, %L)$q$, x, repeat('a', 301)), 'a too-long message is refused', 'reason_too_long');
  perform t.fails(format($q$select admin_restrict_user(%L, array['comments'], 24, null, 'Please stop')$q$, gen_random_uuid()), 'a missing account is refused', 'not_found');
  perform t.as_admin();
  perform t.ok((select count(*) from account_restrictions) = 0, 'refused calls stored nothing');

  -- ---------- comments scope ----------
  perform t.as_user(md);
  res := admin_restrict_user(x, array['comments'], 24, 'second time this week', 'Repeated insults in comments');
  perform t.ok((res->>'notified')::boolean and (res->>'expires_at')::timestamptz > now() + interval '23 hours', 'restricted for 24 hours, the person is emailed');
  rid := (res->>'id')::uuid;
  perform t.as_admin();
  perform t.ok((select count(*) from moderation_outbox where kind = 'account_restricted' and to_email = 'r59x@t.t' and payload->>'reason_text' = 'Repeated insults in comments') = 1, 'the email is queued with the message for the person');
  perform t.ok(not exists (select 1 from moderation_outbox where payload::text like '%second time this week%'), 'the internal note is never put in the email');
  perform t.ok((select count(*) from admin_actions where action = 'restrict_user') = 1, 'the action is in the audit log');

  perform t.as_user(x);
  begin
    insert into post_comments (post_id, author_id, body) values (pq, x, 'you are all wrong');
    raise exception 'FAIL: a restricted person could comment';
  exception when others then
    get stacked diagnostics detail = pg_exception_detail;
    perform t.ok(sqlerrm = 'restricted' and detail like 'comments 20%Z', 'commenting is refused with scope and end time (' || coalesce(detail, '?') || ')');
  end;
  perform t.fails(format($q$insert into wall_comments (profile_id, author_id, body) values (%L, %L, 'hello')$q$, y, x), 'a guestbook note counts as a comment', 'restricted');
  insert into posts (author_id, body) values (x, 'posting is still fine');
  perform t.ok(true, 'the same person can still post');
  insert into messages (sender_id, recipient_id, body) values (x, y, 'messaging is still fine');
  perform t.ok(true, 'and still send messages');
  perform t.ok((select count(*) from my_restrictions()) = 1 and (select scopes from my_restrictions()) = array['comments'] and (select user_message from my_restrictions()) = 'Repeated insults in comments', 'the person can see their own restriction and the reason');
  perform t.ok(not exists (select 1 from my_restrictions() m where m.user_message like '%second time%'), 'but never the internal note');
  perform t.as_user(y);
  insert into post_comments (post_id, author_id, body) values (pq, y, 'someone else is not affected');
  perform t.ok((select count(*) from my_restrictions()) = 0, 'other people have no restriction');

  -- ---------- listing and searching (staff) ----------
  perform t.as_user(md);
  perform t.ok((select count(*) from admin_restrictions()) = 1 and (select username from admin_restrictions()) = 'r59xavier' and (select by_username from admin_restrictions()) = 'r59mod', 'staff list the active restriction with who set it');
  perform t.ok((select count(*) from staff_search_users('r59xa')) = 1 and (select restricted from staff_search_users('r59xa')), 'staff can find the member and see they are restricted');
  perform t.ok((select count(*) from staff_search_users('r')) = 0, 'a search needs two characters');
  perform t.ok((select count(*) from staff_search_users('%%')) = 0, 'a % in the search is a plain character, not a wildcard');

  -- ---------- posts scope + messages scope, combined ----------
  perform t.as_admin();
  insert into scheduled_posts (author_id, publish_at, body) values (x, now(), 'scheduled before the restriction') returning id into sched;
  perform t.as_user(ad);
  res := admin_restrict_user(x, array['messages', 'posts', 'posts'], 2, null, 'Spamming people with offers');
  perform t.ok(true, 'an admin can restrict too; repeated scopes are merged');
  perform t.as_user(x);
  perform t.fails($q$insert into posts (author_id, body) values (auth.uid(), 'new post')$q$, 'a post is refused', 'restricted');
  perform t.fails($q$insert into scheduled_posts (author_id, publish_at, body) values (auth.uid(), now() + interval '1 day', 'later')$q$, 'scheduling is refused too', 'restricted');
  perform t.fails($q$select create_poll_post('A question?', array['a', 'b'])$q$, 'a poll question is a post and is refused', 'restricted');
  perform t.fails(format($q$update posts set body = 'edited into spam' where id = %L$q$, own_post), 'editing the text of an old post is refused', 'restricted');
  update posts set visibility = 'friends' where id = own_post;
  perform t.ok(true, 'changing who can see a post is allowed');
  perform t.fails(format($q$insert into messages (sender_id, recipient_id, body) values (%L, %L, 'hi')$q$, x, y), 'a message is refused', 'restricted');
  perform t.fails(format($q$select edit_message(%L, 'edited into spam')$q$, own_msg), 'editing an old message is refused', 'restricted');
  perform delete_message(own_msg);
  perform t.ok((select body from messages where id = own_msg) = '[message deleted]', 'deleting your own message is still allowed');
  delete from posts where id = own_post;
  perform t.ok(not exists (select 1 from posts where id = own_post), 'deleting your own post is still allowed');
  perform t.as_admin();
  perform t.ok((publish_due_posts()) = 0 and exists (select 1 from scheduled_posts where id = sched), 'a post scheduled earlier waits while the restriction lasts');

  -- a restricted person can still vote, like and read
  perform t.as_user(y);
  pq := (create_poll_post('Vote please?', array['a', 'b'])).id;
  perform t.as_user(x);
  perform vote_poll(pq, array[(select id from poll_options where post_id = pq and position = 1)]);
  insert into post_likes (post_id, user_id) values (pq, x);
  perform t.ok(true, 'votes and likes are not restricted');

  -- ---------- the end of a restriction ----------
  perform t.as_admin();
  update account_restrictions set created_at = now() - interval '5 hours', expires_at = now() - interval '1 hour' where user_id = x;
  perform t.as_user(x);
  insert into posts (author_id, body) values (x, 'back again');
  insert into post_comments (post_id, author_id, body) values (pq, x, 'back again');
  insert into messages (sender_id, recipient_id, body) values (x, y, 'back again');
  perform t.ok((select count(*) from my_restrictions()) = 0, 'when the time is up everything works again, no cleanup needed');
  perform t.as_admin();
  perform t.ok(publish_due_posts() = 1, 'the earlier scheduled post goes out after the restriction ended');

  -- ---------- lifting early ----------
  perform t.as_user(md);
  res := admin_restrict_user(x, array['comments'], 48, null, 'Cooling off after the argument');
  rid2 := (res->>'id')::uuid;
  perform t.as_user(x);
  perform t.fails(format($q$insert into post_comments (post_id, author_id, body) values (%L, %L, 'x')$q$, pq, x), 'restricted again', 'restricted');
  perform t.as_user(y);
  perform t.fails(format($q$select admin_lift_restriction(%L)$q$, rid2), 'a member cannot lift it', 'forbidden');
  perform t.as_user(md2);
  perform admin_lift_restriction(rid2);
  perform t.as_user(x);
  insert into post_comments (post_id, author_id, body) values (pq, x, 'free again');
  perform t.ok(true, 'lifting makes commenting possible at once');
  perform t.as_user(md2);
  perform t.fails(format($q$select admin_lift_restriction(%L)$q$, rid2), 'lifting twice is refused', 'not_found');
  perform t.ok((select count(*) from admin_restrictions()) = 0 and (select count(*) from admin_restrictions(false)) >= 3, 'history is kept: active list is empty, full list is not');
  perform t.ok((select count(*) from admin_restrictions(false, x)) >= 3 and (select count(*) from admin_restrictions(false, y)) = 0, 'the list can be narrowed to one person');
  perform t.as_admin();
  perform t.ok((select count(*) from admin_actions where action = 'lift_restriction') = 1, 'lifting is in the audit log');

  -- a moderator can be restricted, but only by an admin
  perform t.as_user(ad);
  perform admin_restrict_user(md2, array['messages'], 1, null, 'Testing the rules for staff');
  perform t.as_user(x);
  perform t.ok(jsonb_typeof(export_my_data() -> 'restrictions') = 'array' and jsonb_array_length(export_my_data() -> 'restrictions') >= 3, 'the export lists my restrictions');
  perform t.ok(not (export_my_data() -> 'restrictions')::text like '%second time%', 'the export has no internal notes');

  -- deleting the account removes its restrictions
  perform t.as_admin();
  delete from auth.users where id = x;
  perform t.ok(not exists (select 1 from account_restrictions where user_id = x), 'deleting the account deletes its restrictions');
end $$;
