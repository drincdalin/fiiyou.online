import test from 'node:test'; import assert from 'node:assert/strict';
import { makeTrack, emptyQueue, currentOf, reduce, chooseCover } from '../../src/lib/playerQueue.js';

/* Which picture a track shows: the cover the person uploaded, or YouTube's thumbnail. An upload is never replaced by a thumbnail.
   The last three tests are the queue half: a saved new cover reaches a song that is already queued or playing, without a replay. */
const SRC = 'https://youtu.be/dQw4w9WgXcQ';
const OTHER = 'https://youtu.be/9bZkp7q19f0';
const UPLOAD = 'https://sb.supabase.co/storage/v1/object/sign/media/00000000-0000-0000-0000-00000000000a/cover.webp?token=abc';
const NEW_UPLOAD = 'https://sb.supabase.co/storage/v1/object/sign/media/00000000-0000-0000-0000-00000000000a/new.webp?token=def';
const YT = { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', lb: false };
const YT_HQ = { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', lb: true };

test('an uploaded cover always wins over the YouTube thumbnail', () => {
  const t = makeTrack({ src: SRC, cover: UPLOAD });
  assert.deepEqual(chooseCover(t, YT), { url: UPLOAD, lb: false });
  assert.deepEqual(chooseCover(t, YT_HQ), { url: UPLOAD, lb: false });
  assert.deepEqual(chooseCover(t), { url: UPLOAD, lb: false });   // no probe needed at all
});

test('the track itself carries the upload, and nothing pretends to be one', () => {
  const t = makeTrack({ src: SRC, cover: UPLOAD });
  assert.equal(t.cover, UPLOAD);
  assert.equal(makeTrack(t).cover, UPLOAD);   // re-wrapped into a queue: still the upload
  assert.equal(makeTrack({ src: SRC }).cover, '');   // no upload: no picture yet (the thumbnail is chosen when it is shown)
});

test('with no upload, the YouTube thumbnail is the picture', () => {
  const t = makeTrack({ src: SRC });
  assert.deepEqual(chooseCover(t, YT), YT);
  assert.deepEqual(chooseCover(t, YT_HQ), YT_HQ);
});

test('a slow or failed probe never replaces anything (null = still unknown)', () => {
  assert.equal(chooseCover(makeTrack({ src: SRC }), null), null);
  assert.equal(chooseCover(null, null), null);
  assert.deepEqual(chooseCover(null, YT), YT);
});

test('removing the upload falls back to the YouTube thumbnail', () => {
  const t = makeTrack({ src: SRC, cover: UPLOAD });
  assert.equal(chooseCover(t, YT).url, UPLOAD);
  const after = makeTrack({ src: SRC, cover: '' });   // the editor drops music.cover, so the card rebuilds the track without one
  assert.equal(after.cover, '');
  assert.deepEqual(chooseCover(after, YT), YT);
  assert.equal(makeTrack({ src: SRC, cover: 'javascript:x' }).cover, '');   // an invalid or stale value is not a cover
});

/* The queue half: the card dispatches { type: 'cover', videoId, cover } when the profile's picture changes. */

test('a new upload reaches the song that is already queued and playing', () => {
  const a = makeTrack({ src: SRC, title: 'A' });
  const b = makeTrack({ src: OTHER, title: 'B' });
  const set = reduce(emptyQueue(), { type: 'set', tracks: [a, b], start: 0 });   // A is playing, B waits behind it
  const s = reduce(set, { type: 'cover', videoId: a.videoId, cover: UPLOAD });
  assert.equal(currentOf(s).cover, UPLOAD);              // the playing song shows the new picture at once
  assert.deepEqual(chooseCover(currentOf(s), YT), { url: UPLOAD, lb: false });   // the upload wins over the thumbnail
  assert.equal(currentOf(s).qid, a.qid);                 // same entry, so the player does not reload it
  assert.equal(currentOf(s).key, a.key);
  assert.equal(s.cursor, set.cursor);                    // nothing is reordered or restarted
  assert.deepEqual(s.queue.map((t) => t.qid), [a.qid, b.qid]);
  assert.deepEqual(s.played, set.played);
  const later = reduce(reduce(set, { type: 'goto', index: 1, dir: 'next' }), { type: 'cover', videoId: b.videoId, cover: NEW_UPLOAD });
  assert.equal(later.queue[1].cover, NEW_UPLOAD);         // a song further down the queue follows too
  assert.equal(later.cursor, 1);
});

test('removing the upload puts the YouTube thumbnail back in the queue', () => {
  const a = makeTrack({ src: SRC, cover: UPLOAD });
  const s = reduce(reduce(emptyQueue(), { type: 'set', tracks: [a], start: 0 }), { type: 'cover', videoId: a.videoId, cover: '' });
  assert.equal(s.queue[0].cover, '');
  assert.deepEqual(chooseCover(currentOf(s), YT), YT);
  assert.equal(s.cursor, 0);   // still the same song, still playing
});

test('only that video changes, and an unchanged queue is the same state', () => {
  const a = makeTrack({ src: SRC, cover: UPLOAD });
  const b = makeTrack({ src: OTHER });                 // a different song, no upload of its own
  const set = reduce(emptyQueue(), { type: 'set', tracks: [a, b], start: 0 });
  const s = reduce(set, { type: 'cover', videoId: a.videoId, cover: NEW_UPLOAD });
  assert.equal(s.queue[0].cover, NEW_UPLOAD);
  assert.equal(s.queue[1].cover, '');                  // the other song keeps its own picture
  assert.equal(reduce(s, { type: 'cover', videoId: a.videoId, cover: NEW_UPLOAD }), s);   // nothing to do: the same state (no re-render)
  assert.equal(reduce(s, { type: 'cover', videoId: 'not-a-video', cover: UPLOAD }), s);
  assert.equal(reduce(emptyQueue(), { type: 'cover', videoId: a.videoId, cover: UPLOAD }).queue.length, 0);
  assert.equal(reduce(s, { type: 'cover', videoId: a.videoId, cover: 'javascript:x' }).queue[0].cover, '');   // not a picture: dropped, the thumbnail shows
});
