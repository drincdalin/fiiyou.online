import test from 'node:test';
import assert from 'node:assert/strict';
import { profilePath, internalTarget, splitTrailing } from '../../src/lib/links.js';

const HOSTS = ['app.fiiyou.online', 'localhost:5173'];
const ID = '0a1b2c3d-1111-4222-8333-444455556666';

test('profilePath: lower-cased, @ ignored, junk refused', () => {
  assert.equal(profilePath('Dalin'), '/dalin'); assert.equal(profilePath('@Dalin '), '/dalin'); assert.equal(profilePath('a_b_9'), '/a_b_9');
  for (const bad of ['', null, undefined, 'a', 'has space', 'x'.repeat(31), '../etc', 'a/b', '<script>']) assert.equal(profilePath(bad), '', String(bad));
});
test('profile addresses of this platform become in-app links, in every spelling', () => {
  for (const u of ['https://app.fiiyou.online/dalin', 'https://app.fiiyou.online/Dalin/', 'https://app.fiiyou.online/@dalin', 'https://app.fiiyou.online/u/dalin', 'http://localhost:5173/dalin?x=1#top'])
    assert.deepEqual(internalTarget(u, HOSTS), { kind: 'profile', path: '/dalin', label: '@dalin' }, u);
});
test('posts and hashtags open in the app; a made-up post id does not', () => {
  assert.deepEqual(internalTarget(`https://app.fiiyou.online/post/${ID}`, HOSTS), { kind: 'post', path: `/post/${ID}`, label: 'Post' });
  assert.deepEqual(internalTarget('https://app.fiiyou.online/tag/Cycling', HOSTS), { kind: 'tag', path: '/tag/cycling', label: '#cycling' });
  assert.equal(internalTarget('https://app.fiiyou.online/post/not-an-id', HOSTS), null);
  assert.equal(internalTarget('https://app.fiiyou.online/tag/', HOSTS), null);
});
test('other hosts, other schemes and app pages are never turned into profile links', () => {
  for (const u of ['https://evil.example/dalin', 'https://app.fiiyou.online.evil.example/dalin', 'javascript:alert(1)', 'ftp://app.fiiyou.online/dalin', 'not a url', '', 'https://app.fiiyou.online/', 'https://app.fiiyou.online/settings', 'https://app.fiiyou.online/map', 'https://app.fiiyou.online/chat/abc', 'https://app.fiiyou.online/u/'])
    assert.equal(internalTarget(u, HOSTS), null, u);
  assert.equal(internalTarget('https://app.fiiyou.online/dalin', []), null);
});
test('trailing punctuation is not part of the address', () => {
  assert.deepEqual(splitTrailing('https://x.y/dalin).'), ['https://x.y/dalin', ').']); assert.deepEqual(splitTrailing('https://x.y/dalin'), ['https://x.y/dalin', '']);
  assert.deepEqual(splitTrailing('https://x.y/a?b=1,'), ['https://x.y/a?b=1', ',']);
});
