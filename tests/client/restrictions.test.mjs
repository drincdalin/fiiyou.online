import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRestricted, restrictedMessage, byScope, bannerText } from '../../src/lib/restrictions.js';

const err = (scope, iso) => ({ message: 'restricted', details: `${scope} ${iso}` });
test('parseRestricted reads the scope and end time, ignores other errors', () => {
  const r = parseRestricted(err('comments', '2026-12-03T12:20:00Z'));
  assert.equal(r.scope, 'comments'); assert.equal(r.until.toISOString(), '2026-12-03T12:20:00.000Z');
  assert.equal(parseRestricted({ message: 'rate_limit' }), null);
  assert.equal(parseRestricted(null), null);
  assert.deepEqual(parseRestricted({ message: 'restricted' }), { scope: null, until: null });
});
test('restrictedMessage names the action', () => {
  assert.match(restrictedMessage(err('messages', '2026-12-03T12:20:00Z')), /cannot send messages until/);
  assert.match(restrictedMessage(err('posts', '2026-12-03T12:20:00Z')), /cannot post until/);
  assert.match(restrictedMessage({ message: 'restricted' }), /right now/);
  assert.equal(restrictedMessage(new Error('nope')), null);
});
test('byScope keeps the latest end per scope and drops finished ones', () => {
  const now = Date.parse('2026-11-29T10:00:00Z');
  const m = byScope([
    { scopes: ['comments', 'posts'], expires_at: '2026-11-30T10:00:00Z', user_message: 'a' },
    { scopes: ['comments'], expires_at: '2026-12-05T10:00:00Z', user_message: 'b' },
    { scopes: ['messages'], expires_at: '2026-11-28T10:00:00Z', user_message: 'old' }], now);
  assert.deepEqual(Object.keys(m).sort(), ['comments', 'posts']);
  assert.equal(m.comments.message, 'b'); assert.equal(m.posts.message, 'a');
});
test('bannerText joins the verbs and uses the latest end', () => {
  const m = { posts: { until: new Date('2026-12-01T00:00:00Z'), message: 'x' }, comments: { until: new Date('2026-12-02T00:00:00Z'), message: 'y' } };
  const b = bannerText(m, ['posts', 'comments']);
  assert.match(b.text, /post or comment until/); assert.equal(+b.until, +m.comments.until);
  assert.equal(bannerText(m, ['messages']), null);
});
