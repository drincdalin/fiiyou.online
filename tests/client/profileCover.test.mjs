import test from 'node:test'; import assert from 'node:assert/strict';
import { makeTrack, emptyQueue, reduce, currentOf, chooseCover } from '../../src/lib/playerQueue.js';

/* The profile card's picture, from the saved upload to what the card draws.
   The app signs a storage path into a URL and passes that URL to the card (App.jsx -> useImages -> Player). A local or self-hosted
   instance signs http://127.0.0.1:54321/... links; that upload must show just like an https one, or the card keeps its placeholder
   box until the visitor presses play (which only then asks YouTube for a thumbnail). See playerQueue.js URLISH. */
const SRC = 'https://youtu.be/dQw4w9WgXcQ';
const HOSTED = 'https://sb.supabase.co/storage/v1/object/sign/media/00000000-0000-0000-0000-00000000000a/cover.webp?token=abc';
const LOCAL = 'http://127.0.0.1:54321/storage/v1/object/sign/media/00000000-0000-0000-0000-00000000000a/cover.webp?token=abc';
const YT = { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', lb: false };

test('a signed upload shows whether the instance signs https or http links', () => {
  for (const url of [HOSTED, LOCAL]) {
    const t = makeTrack({ src: SRC, cover: url });
    assert.equal(t.cover, url);
    assert.deepEqual(chooseCover(t), { url, lb: false });          // known on the first render: no probe, no waiting for play
    assert.deepEqual(chooseCover(t, YT), { url, lb: false });      // and a YouTube thumbnail can never replace it
  }
});

test('the card has its picture before the visitor presses play, and YouTube is not asked for one', () => {
  const t = makeTrack({ src: SRC, cover: LOCAL });
  assert.deepEqual(chooseCover(t, null), { url: LOCAL, lb: false });   // null = no probe result yet, and none is needed
});

test('without an upload nothing is drawn until a picture is really known (privacy)', () => {
  const t = makeTrack({ src: SRC });
  assert.equal(t.cover, '');                     // no invented thumbnail: the card keeps its reserved placeholder box
  assert.equal(chooseCover(t), null);
  assert.deepEqual(chooseCover(t, YT), YT);      // only a real probe result fills it (after play)
});

test('a cover that is not a picture is still dropped', () => {
  for (const bad of ['', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '/relative/cover.webp', null, undefined]) {
    assert.equal(makeTrack({ src: SRC, cover: bad }).cover, '', String(bad));
  }
});

test('an http re-signed upload also reaches a song that is already queued', () => {
  const a = makeTrack({ src: SRC, title: 'A' });
  const set = reduce(emptyQueue(), { type: 'set', tracks: [a], start: 0 });
  const s = reduce(set, { type: 'cover', videoId: a.videoId, cover: LOCAL });
  assert.equal(currentOf(s).cover, LOCAL);
  assert.deepEqual(chooseCover(currentOf(s), YT), { url: LOCAL, lb: false });
  assert.equal(currentOf(s).qid, a.qid);         // the same entry: nothing is reloaded or restarted
  assert.equal(reduce(set, { type: 'cover', videoId: a.videoId, cover: 'javascript:x' }).queue[0].cover, '');
});
