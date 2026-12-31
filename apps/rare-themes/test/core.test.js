import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTheme, findAnswer, points, calibration, dailyPrompts, encodeChallenge, decodeChallenge, pairRound, pairScore, estimatedShares, normalize } from '../public/core.js';
import pair from '../public/themes/pair.js';
import lunar from '../public/themes/lunar.js';
import emoji from '../public/themes/emoji.js';
import longshot from '../public/themes/longshot.js';

const THEMES = [pair, lunar, emoji, longshot].map(buildTheme);

test('every theme has enough prompts and answers, and shares sum to 1', () => {
  for (const t of THEMES) {
    assert.ok(t.prompts.length >= 5, `${t.id} prompts`);
    for (const q of t.prompts) {
      assert.ok(q.answers.length >= (t.input === 'emoji' ? 28 : 35), `${t.id}/${q.id} has ${q.answers.length}`);
      const sum = q.answers.reduce((s, a) => s + a.share, 0);
      assert.ok(Math.abs(sum - 1) < 1e-9);
      assert.ok(q.answers[0].share > q.answers.at(-1).share);
      for (const a of q.answers) assert.equal(findAnswer(q, a.name)?.id, a.id, `${t.id}/${q.id} ${a.name}`);
    }
  }
});

test('aliases, plurals, Chinese names and emoji variants match', () => {
  const [p, l, e] = THEMES;
  assert.equal(findAnswer(p.prompts.find((q) => q.id === 'date'), 'the  Cafe!').name, 'Coffee');
  assert.equal(findAnswer(p.prompts.find((q) => q.id === 'share'), 'boba').name, 'Bubble tea');
  const dish = l.prompts.find((q) => q.id === 'dish');
  assert.equal(findAnswer(dish, '饺子').name, 'Dumplings');
  assert.equal(findAnswer(dish, 'jiaozi').zh, '饺子');
  assert.equal(findAnswer(dish, 'dumpling').name, 'Dumplings');
  assert.equal(findAnswer(dish, 'unicorn steak'), null);
  const crush = e.prompts.find((q) => q.id === 'crush');
  const gym = e.prompts.find((q) => q.id === 'gym');
  assert.equal(findAnswer(crush, '❤').name, findAnswer(crush, '❤️').name);
  assert.equal(findAnswer(gym, '💪🏽').id, findAnswer(gym, '💪').id);
  assert.equal(findAnswer(gym, '🎂'), null, 'an emoji that does not fit is refused');
  assert.equal(findAnswer(crush, 'hello'), null);
  assert.equal(normalize('Café Del Mar'), 'cafe del mar');
});

test('points and calibration', () => {
  assert.equal(points(0.1), 40);
  assert.equal(points(0.01), 80);
  assert.equal(points(0.0001), 100);
  assert.equal(calibration(0.05, 0.05), 50);
  assert.equal(calibration(0.5, 0.05), 25);
  assert.equal(calibration(0.0005, 0.05), 0);
});

test('daily draw is stable per day and differs across days', () => {
  const t = THEMES[0];
  assert.deepEqual(dailyPrompts(t, '20270214'), dailyPrompts(t, '20270214'));
  const days = new Set(['20270210', '20270211', '20270212', '20270213', '20270214'].map((d) => dailyPrompts(t, d).join()));
  assert.ok(days.size > 1);
  assert.equal(new Set(dailyPrompts(t, '20270214')).size, 5);
});

test('challenge links round-trip and reject junk', () => {
  const c = { day: '20270214', ids: [3, 0, 7, 1, 5], picks: [12, null, 0, 44, 2], name: 'Alex <b>' };
  const back = decodeChallenge(encodeChallenge(c));
  assert.deepEqual(back, { day: '20270214', ids: c.ids, picks: c.picks, name: 'Alex b' });
  assert.equal(decodeChallenge('nope'), null);
  assert.equal(decodeChallenge('20270214~<script>~x'), null);
});

test('pair scoring rewards shared rare answers', () => {
  const rare = { id: 9, share: 0.005 };
  const common = { id: 0, share: 0.12 };
  assert.equal(pairRound(rare, rare), 100);
  assert.equal(pairRound(common, common), 40);
  assert.equal(pairRound(common, null), 0);
  assert.equal(pairScore([100, 100, 100, 100, 100]), 100);
  assert.ok(pairScore([100, 0, 0, 0, 0]) > 40);
  assert.ok(estimatedShares(10)[0] < 0.25);
});
