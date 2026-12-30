import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS } from '../src/options.js';
import { judge, validPicks, titleOf, shareOf, MEASURED_AFTER } from '../src/score.js';

test('four squares, six options, estimates sum to 1', () => {
  assert.equal(SLOTS.length, 4);
  for (const s of SLOTS) {
    assert.equal(s.options.length, 6);
    assert.ok(Math.abs(s.options.reduce((a, o) => a + o.share, 0) - 1) < 1e-9, s.id);
  }
});

test('picks are validated', () => {
  assert.ok(validPicks([0, 5, 2, 3]));
  for (const bad of [[0, 1, 2], [0, 1, 2, 6], [0, 1, 2, -1], [0, 1, 2, '3'], null]) assert.ok(!validPicks(bad));
});

test('20 a square, 25 for a rare one, 100 at most', () => {
  assert.equal(judge([0, 0, 0, 0], [0, 0, 0, 0]).points, 80);
  assert.equal(judge([5, 5, 1, 5], [5, 5, 1, 5]).points, 100);
  assert.deepEqual([judge([0, 1, 2, 3], [1, 2, 3, 4]).got, judge([0, 1, 2, 3], [1, 2, 3, 4]).points], [0, 0]);
});

test('real counts replace estimates only after enough cards', () => {
  assert.equal(shareOf(0, 5, [0, 0, 0, 0, 0, MEASURED_AFTER - 1]), SLOTS[0].options[5].share);
  assert.equal(shareOf(0, 5, [100, 0, 0, 0, 0, 100]), 0.5);
});

test('titles never talk about class or income', () => {
  for (let h = 0; h < 6; h++) for (let d = 0; d < 6; d++) assert.doesNotMatch(titleOf([h, 0, 0, d]), /class|rich|poor|income/i);
});
