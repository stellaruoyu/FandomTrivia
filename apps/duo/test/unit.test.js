import test from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../src/bank.js';
import { MEASURED_AFTER, ROUNDS, findAnswer, normalize, shareOf, roundScore, syncScore, starters, starterText } from '../src/rarity.js';

test('enough questions, long lists, no duplicate answers or aliases', () => {
  assert.ok(BANK.ids.length >= 9 && BANK.ids.length >= ROUNDS);
  for (const id of BANK.ids) {
    const q = BANK.questions[id];
    assert.ok(q.answers.length >= 100, `${id}: ${q.answers.length}`);
    const seen = new Map();
    for (const a of q.answers) for (const label of [a.name, ...a.aliases]) {
      const key = normalize(label);
      assert.ok(key, `${id}: empty label`);
      assert.ok(!seen.has(key) || seen.get(key) === a.id, `${id}: duplicate "${label}"`);
      seen.set(key, a.id);
    }
    const total = q.answers.reduce((s, a) => s + a.share, 0);
    assert.ok(Math.abs(total - 1) < 1e-9);
  }
});

test('spelling variants resolve to one answer; unknown text is refused', () => {
  const city = BANK.questions.city;
  for (const text of ['New York', 'new york city', ' NYC ']) assert.equal(findAnswer(city, text).name, 'New York');
  assert.equal(findAnswer(city, 'Zürich').name, 'Zurich');
  assert.equal(findAnswer(BANK.questions.snack, 'cookies').name, 'Cookies');
  assert.equal(findAnswer(city, 'my house'), null);
});

test('rarer matches score higher; misses score low', () => {
  const common = { id: 1, share: 0.12 };
  const rare = { id: 2, share: 0.004 };
  assert.equal(roundScore(common, common), 40);
  assert.equal(roundScore(rare, rare), 100);
  assert.ok(roundScore(common, rare) < 40);
  assert.equal(roundScore(rare, null), 0);
  assert.equal(syncScore([{ points: 100 }, { points: 100 }]), 100);
  assert.equal(syncScore([]), 0);
});

test('estimates give way to measured shares after enough answers', () => {
  const q = BANK.questions.food;
  assert.equal(shareOf(q, 0, { total: MEASURED_AFTER - 1, byId: { 0: 1 } }).measured, false);
  const m = shareOf(q, 0, { total: MEASURED_AFTER, byId: { 0: 100 } });
  assert.equal(m.measured, true);
  assert.ok(m.share > 0.25 && m.share < 0.4);
});

test('always three starters, worded for each player', () => {
  const pick = (id, name, share) => ({ id, name, share });
  const rounds = [
    { short: 'the city', a: pick(1, 'Lisbon', 0.02), b: pick(1, 'Lisbon', 0.02) },
    { short: 'the snack', a: pick(2, 'Olives', 0.003), b: pick(3, 'Chips', 0.1) },
  ];
  const s = starters(rounds);
  assert.equal(s.length, 3);
  assert.match(starterText(s[0], 'a'), /both said Lisbon/);
  assert.match(starterText(s[1], 'a'), /^You picked Olives/);
  assert.match(starterText(s[1], 'b'), /^They picked Olives/);
  assert.equal(starters([]).length, 3);
});
