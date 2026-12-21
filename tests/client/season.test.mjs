import test from 'node:test';
import assert from 'node:assert/strict';
import { isXmas } from '../../src/lib/season.js';

test('decorations are on from 1 December to 6 January only', () => {
  for (const [y, m, d] of [[2026, 11, 1], [2026, 11, 31], [2027, 0, 1], [2027, 0, 6]]) assert.equal(isXmas(new Date(y, m, d)), true);
  for (const [y, m, d] of [[2026, 10, 30], [2027, 0, 7], [2026, 5, 21]]) assert.equal(isXmas(new Date(y, m, d)), false);
});
