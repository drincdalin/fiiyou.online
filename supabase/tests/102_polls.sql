-- 0060: polls on questions. Needs the t.* helpers from 10_tests.sql.
-- (one DO block = one transaction, so now() never moves: "expired" is simulated by moving the stored times into the past)
do $$
declare
  au uuid := gen_random_uuid(); fr uuid := gen_random_uuid(); st uuid := gen_random_uuid(); bl uuid := gen_random_uuid();
  p1 uuid; p2 uuid; p3 uuid; p4 uuid; legacy uuid; sched uuid; o1 uuid; o2 uuid; o3 uuid; x1 uuid;
  j jsonb; n int; r public.posts; msg text;
begin
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (au, 'p58au@t.t', now(), '{"username":"p58author","display_name":"Author"}'),
    (fr, 'p58fr@t.t', now(), '{"username":"p58friend","display_name":"Friend"}'),
    (st, 'p58st@t.t', now(), '{"username":"p58stranger","display_name":"Stranger"}'),
    (bl, 'p58bl@t.t', now(), '{"username":"p58blocked","display_name":"Blocked"}');
  update auth.users set created_at = now() - interval '30 days' where id in (au, fr, st, bl);
  insert into public.friendships (requester_id, addressee_id, status) values (au, fr, 'accepted');
  insert into public.blocks (blocker_id, blocked_id) values (au, bl);

  -- ---------- creating ----------
  perform t.as_user(au);
  r := create_poll_post('Best coffee?', array['Espresso', 'Filter', 'Tea']);
  p1 := r.id;
  perform t.ok(r.kind = 'ask' and r.author_id = au and not r.poll_multi and r.poll_closes_at is null, 'a poll is a question post, single choice, never closes by default');
  perform t.ok((select count(*) from poll_options where post_id = p1) = 3, 'the three choices were stored');
  perform t.ok((select string_agg(label, ',' order by position) from poll_options where post_id = p1) = 'Espresso,Filter,Tea', 'choices keep the order they were written in');

  perform t.fails($q$select create_poll_post('One option only?', array['Yes'])$q$, 'one choice is not a poll', 'bad_poll');
  perform t.fails($q$select create_poll_post('Seven?', array['1','2','3','4','5','6','7'])$q$, 'more than 6 choices is refused', 'bad_poll');
  perform t.fails($q$select create_poll_post('Dupes?', array['Tea', ' tea '])$q$, 'the same choice twice (ignoring case and spaces) is refused', 'bad_poll');
  perform t.fails(format($q$select create_poll_post('Long?', array['ok', %L])$q$, repeat('x', 81)), 'a choice over 80 characters is refused', 'bad_poll');
  perform t.fails($q$select create_poll_post('Hours?', array['a','b'], false, 0)$q$, 'a duration of 0 hours is refused', 'bad_poll');
  perform t.fails($q$select create_poll_post('Hours?', array['a','b'], false, 721)$q$, 'a duration over 30 days is refused', 'bad_poll');
  perform t.ok((select count(*) from posts where body in ('One option only?', 'Seven?', 'Dupes?', 'Long?', 'Hours?')) = 0, 'a refused poll leaves no question behind');
  r := create_poll_post('Blank rows?', array['A', '', '   ', ' B  c ']);
  perform t.ok((select count(*) from poll_options where post_id = r.id) = 2 and exists (select 1 from poll_options where post_id = r.id and label = 'B c'), 'blank rows are ignored and spaces tidied');
  r := create_poll_post('Several?', array['Red', 'Green', 'Blue'], true, 24);
  p2 := r.id;
  perform t.ok(r.poll_multi and r.poll_closes_at > now() + interval '23 hours' and r.poll_closes_at < now() + interval '25 hours', 'multiple answers and a 24 hour timer are stored');
  r := create_poll_post('Friends only?', array['Yes', 'No'], false, null, null, null, 'friends');
  p3 := r.id;
  perform t.as_admin();
  perform t.fails($q$select create_poll_post('no login', array['a','b'])$q$, 'signed-out callers cannot create a poll', 'not_authenticated');
  perform t.as_admin();
  set local session_replication_role = replica;   -- the posts-per-5-minutes limit would stop this fifth post
  insert into posts (author_id, kind, body) values (au, 'ask', 'An old text-only question') returning id into legacy;
  set local session_replication_role = origin;
  perform t.as_user(au);
  perform t.ok(poll_json(legacy) is null, 'an old text-only question has no poll');
  perform t.fails(format($q$select vote_poll(%L::uuid, array[gen_random_uuid()])$q$, legacy), 'nobody can vote on a question without a poll', 'not_found');

  -- ---------- nobody can tamper with the tables ----------
  select id into o1 from poll_options where post_id = p1 and position = 1;
  select id into o2 from poll_options where post_id = p1 and position = 2;
  select id into o3 from poll_options where post_id = p1 and position = 3;
  perform t.fails(format($q$insert into poll_options (post_id, position, label) values (%L, 4, 'Sneaky')$q$, p1), 'the author cannot add a choice afterwards');
  perform t.fails(format($q$update poll_options set label = 'Hacked' where post_id = %L$q$, p1), 'the author cannot rename a choice');
  perform t.fails(format($q$delete from poll_options where post_id = %L$q$, p1), 'the author cannot delete a choice');
  perform t.fails(format($q$update posts set poll_closes_at = now() + interval '9 days' where id = %L$q$, p1), 'the closing time cannot be changed with a plain update', 'forbidden');
  perform t.fails(format($q$update posts set poll_multi = true where id = %L$q$, p1), 'single choice cannot be switched to multiple with a plain update', 'forbidden');
  update posts set body = 'Best coffee in town?' where id = p1;
  perform t.ok((select body from posts where id = p1) = 'Best coffee in town?', 'the question text can still be edited');
  perform t.ok(not has_table_privilege('authenticated', 'public.poll_votes', 'select'), 'poll_votes cannot be read by clients');
  perform t.fails('select * from public.poll_votes', 'not even the author can read who voted');

  -- ---------- voting ----------
  perform t.as_user(st);
  j := (select poll from get_post(p1));
  perform t.ok(j is not null and not (j->>'show')::boolean and (j->>'voters')::int = 0, 'before voting: poll visible, results hidden');
  perform t.ok((select count(*) from jsonb_array_elements(j->'options') o where o->>'votes' is not null) = 0, 'no count is sent to someone who has not voted');
  perform t.ok((select count(*) from poll_options where post_id = p1) = 3, 'the choices themselves are readable');
  j := vote_poll(p1, array[o1]);
  perform t.ok((j->>'show')::boolean and (j->'mine'->>0)::uuid = o1 and (j->>'voters')::int = 1, 'after voting: results shown, my choice is marked');
  perform t.ok((select (o->>'votes')::int from jsonb_array_elements(j->'options') o where (o->>'id')::uuid = o1) = 1, 'the chosen option counts 1');
  j := vote_poll(p1, array[o2]);
  perform t.ok((select (o->>'votes')::int from jsonb_array_elements(j->'options') o where (o->>'id')::uuid = o1) = 0
           and (select (o->>'votes')::int from jsonb_array_elements(j->'options') o where (o->>'id')::uuid = o2) = 1, 'changing the vote moves it, it is never counted twice');
  perform t.fails(format($q$select vote_poll(%L::uuid, array[%L::uuid, %L::uuid])$q$, p1, o1, o2), 'a single-choice poll takes one answer', 'bad_vote');
  select id into x1 from poll_options where post_id = p2 limit 1;
  perform t.fails(format($q$select vote_poll(%L::uuid, array[%L::uuid])$q$, p1, x1), 'a choice from another poll is refused', 'bad_vote');
  perform t.fails(format($q$select vote_poll(%L::uuid, array[gen_random_uuid()])$q$, p1), 'an unknown choice is refused', 'bad_vote');
  j := vote_poll(p1, '{}');
  perform t.ok(not (j->>'show')::boolean and (j->>'voters')::int = 0 and jsonb_array_length(j->'mine') = 0, 'an empty vote takes the vote back, and the results hide again');
  j := vote_poll(p1, array[o1]);

  perform t.as_user(fr);
  j := vote_poll(p1, array[o1]);
  perform t.ok((j->>'voters')::int = 2 and (select (o->>'votes')::int from jsonb_array_elements(j->'options') o where (o->>'id')::uuid = o1) = 2, 'two people, two votes');

  -- the author always sees the results, but never who voted
  perform t.as_user(au);
  j := (select poll from get_post(p1));
  perform t.ok((j->>'show')::boolean and (j->>'voters')::int = 2 and (select (o->>'votes')::int from jsonb_array_elements(j->'options') o where (o->>'id')::uuid = o1) = 2, 'the author sees the counts without voting');
  perform t.ok((select count(*) from jsonb_array_elements(j->'options') o) = 3, 'the poll lists all its choices');
  perform t.ok((select poll->>'voters' from local_feed() where id = p1)::int = 2, 'the feed carries the poll too');

  -- multiple answers
  perform t.as_user(st);
  select id into o1 from poll_options where post_id = p2 and position = 1; select id into o2 from poll_options where post_id = p2 and position = 2;
  j := vote_poll(p2, array[o1, o2, o1]);
  perform t.ok(jsonb_array_length(j->'mine') = 2 and (j->>'voters')::int = 1, 'a multiple-choice poll takes several answers (a repeated one counts once)');

  -- ---------- who may vote ----------
  perform t.as_user(au);
  select id into o1 from poll_options where post_id = p3 limit 1;
  perform t.as_user(st);
  perform t.ok((select count(*) from get_post(p3)) = 0, 'a friends-only question is invisible to a stranger');
  perform t.fails(format($q$select vote_poll(%L::uuid, array[%L::uuid])$q$, p3, o1), 'a stranger cannot vote on a friends-only poll', 'not_found');
  perform t.ok(poll_json(p3) is null, 'and cannot read its results through poll_json either');
  perform t.as_user(fr);
  j := vote_poll(p3, array[o1]);
  perform t.ok((j->>'voters')::int = 1, 'a friend can vote on a friends-only poll');
  perform t.as_user(bl);
  perform t.fails(format($q$select vote_poll(%L::uuid, array[%L::uuid])$q$, p1, o1), 'a person the author blocked cannot vote', 'not_found');
  perform t.as_admin();
  perform t.fails(format($q$select vote_poll(%L::uuid, array[%L::uuid])$q$, p1, o1), 'signed-out callers cannot vote', 'not_authenticated');

  -- ---------- closing ----------
  perform t.as_user(st);
  perform t.fails(format($q$select close_poll(%L)$q$, p1), 'only the author can end a poll', 'not_found');
  perform t.as_user(au);
  j := close_poll(p1);
  perform t.ok((j->>'closed')::boolean, 'the author ended the poll');
  perform t.as_user(fr);
  select id into o1 from poll_options where post_id = p1 and position = 3;
  perform t.fails(format($q$select vote_poll(%L::uuid, array[%L::uuid])$q$, p1, o1), 'no vote after the poll is closed', 'poll_closed');
  perform t.ok((select (poll->>'show')::boolean from get_post(p1)), 'a closed poll shows its results');
  perform t.as_user(bl);
  perform t.as_user(st);
  perform t.ok((select (poll->>'show')::boolean from get_post(p1)), 'a closed poll shows results even to someone who never voted');

  -- the timer: move it into the past
  perform t.as_admin();
  set local fiiyou.poll_write = 'on';
  update posts set poll_closes_at = now() - interval '1 minute' where id = p2;
  set local fiiyou.poll_write = '';
  perform t.as_user(fr);
  perform t.fails(format($q$select vote_poll(%L::uuid, array[%L::uuid])$q$, p2, o2), 'no vote once the timer has run out', 'poll_closed');
  perform t.ok((select (poll->>'closed')::boolean from get_post(p2)), 'the timer closes the poll');

  perform t.as_admin();
  perform t.ok(true, 'polls: creating, voting, visibility and closing done');
end $$;

-- ---------- scheduled questions, deletion, export ----------
do $$
declare
  au uuid := gen_random_uuid(); st uuid := gen_random_uuid(); sched uuid; pid uuid; j jsonb; o uuid; n int;
begin
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    (au, 'p58sau@t.t', now(), '{"username":"p58sauthor","display_name":"SAuthor"}'),
    (st, 'p58sst@t.t', now(), '{"username":"p58sstranger","display_name":"SStranger"}');
  update auth.users set created_at = now() - interval '30 days' where id in (au, st);
  perform t.as_user(au);
  perform t.fails($q$insert into scheduled_posts (author_id, publish_at, kind, body, poll) values (auth.uid(), now(), 'status', 'x', '{"options":["a","b"]}')$q$, 'only a question can carry a poll', 'bad_poll');
  perform t.fails($q$insert into scheduled_posts (author_id, publish_at, kind, body, poll) values (auth.uid(), now(), 'ask', 'x', '{"options":["a"]}')$q$, 'a scheduled poll needs 2 choices', 'bad_poll');
  perform t.fails($q$insert into scheduled_posts (author_id, publish_at, kind, body, poll) values (auth.uid(), now(), 'ask', 'x', '{"options":["No","no"]}')$q$, 'a scheduled poll with a repeated choice is refused', 'bad_poll');
  insert into scheduled_posts (author_id, publish_at, kind, body, poll)
    values (au, now(), 'ask', 'Scheduled question?', '{"options": [" Yes ", "No"], "multi": true, "hours": 2}') returning id into sched;
  perform t.ok((select poll->'options' from scheduled_posts where id = sched) = '["Yes", "No"]'::jsonb, 'the scheduled poll is tidied when it is saved');
  n := publish_due_posts();
  perform t.ok(n = 1 and not exists (select 1 from scheduled_posts where id = sched), 'the due question was published');
  select id into pid from posts where author_id = au and body = 'Scheduled question?';
  perform t.ok((select count(*) from poll_options where post_id = pid) = 2, 'it came out with its choices');
  perform t.ok((select poll_multi from posts where id = pid) and (select poll_closes_at from posts where id = pid) > now() + interval '1 hour 59 minutes', 'multi and the timer start when it goes out');

  -- deleting the question removes its choices and votes
  perform t.as_user(st);
  select id into o from poll_options where post_id = pid limit 1;
  j := vote_poll(pid, array[o]);
  perform t.as_user(au);
  delete from posts where id = pid;
  perform t.as_admin();
  perform t.ok((select count(*) from poll_options where post_id = pid) = 0 and (select count(*) from poll_votes where post_id = pid) = 0, 'deleting the question deletes choices and votes');

  -- the data export carries my own votes
  perform t.as_user(st);
  perform t.ok(jsonb_typeof(export_my_data() -> 'poll_votes') = 'array', 'the export has a poll_votes list');
end $$;
