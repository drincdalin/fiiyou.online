import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanOptions, optionsProblem, percentages, votesLabel, closesLabel, withMyVote, blankOptions } from '../../src/lib/pollForm.js';

test('blank rows are dropped and spaces tidied', () => {
  assert.deepEqual(cleanOptions(['  Yes  ', '', 'No   way', null]), ['Yes', 'No way']);
  assert.equal(blankOptions().length, 2);
});
test('optionsProblem: count, length and duplicates', () => {
  assert.match(optionsProblem(['Only one', '']), /at least 2/);
  assert.equal(optionsProblem(['A', 'B']), null);
  assert.match(optionsProblem(['A', 'a']), /same/);
  assert.match(optionsProblem(['a', 'b', 'c', 'd', 'e', 'f', 'g']), /up to 6/);
  assert.match(optionsProblem(['x'.repeat(81), 'b']), /80/);
});
test('percentages always add up to 100', () => {
  assert.deepEqual(percentages([0, 0]), [0, 0]);
  for (const v of [[1, 1, 1], [1, 2], [3, 3, 1], [5], [1, 1, 1, 1, 1, 1, 1]]) assert.equal(percentages(v).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(percentages([1, 1, 1]), [34, 33, 33]);
});
test('labels', () => {
  assert.equal(votesLabel(0), 'No votes yet'); assert.equal(votesLabel(1), '1 vote'); assert.equal(votesLabel(2), '2 votes');
  const now = Date.parse('2026-11-29T10:00:00Z');
  assert.equal(closesLabel(null, now), '');
  assert.equal(closesLabel({ closed: true }, now), 'Poll closed');
  assert.equal(closesLabel({ closes_at: null }, now), '');
  assert.equal(closesLabel({ closes_at: '2026-11-29T10:30:00Z' }, now), 'Closes in 30 min');
  assert.equal(closesLabel({ closes_at: '2026-11-29T13:00:00Z' }, now), 'Closes in 3 hours');
  assert.equal(closesLabel({ closes_at: '2026-12-02T10:00:00Z' }, now), 'Closes in 3 days');
});
test('withMyVote moves a vote only when counts are visible', () => {
  const poll = { voters: 2, mine: ['a'], options: [{ id: 'a', votes: 2 }, { id: 'b', votes: 0 }] };
  const n = withMyVote(poll, ['b']);
  assert.deepEqual(n.options.map((o) => o.votes), [1, 1]); assert.equal(n.voters, 2);
  const hidden = withMyVote({ voters: 0, mine: [], options: [{ id: 'a', votes: null }, { id: 'b', votes: null }] }, ['a']);
  assert.deepEqual(hidden.options.map((o) => o.votes), [null, null]); assert.equal(hidden.voters, 1);
});
