import { SLOTS } from './options.js';

export const RARE_BELOW = 0.12;
export const MEASURED_AFTER = 200;

export const validPicks = (p) =>
  Array.isArray(p) && p.length === SLOTS.length && p.every((v, i) => Number.isInteger(v) && v >= 0 && v < SLOTS[i].options.length);

/** Our estimate until enough cards exist, then the real share of cards with this pick. */
export function shareOf(slot, option, counts = []) {
  const total = counts.reduce((sum, n) => sum + (n || 0), 0);
  return total >= MEASURED_AFTER ? (counts[option] || 0) / total : SLOTS[slot].options[option].share;
}

export const titleOf = (picks) => `${SLOTS[0].options[picks[0]].word} ${SLOTS[3].options[picks[3]].word}`;

/** 20 per square, plus 5 when the right answer is a rare one. 100 is the ceiling. */
export function judge(picks, guess, counts = []) {
  const squares = picks.map((pick, i) => {
    const hit = guess[i] === pick;
    const rare = shareOf(i, pick, counts[i]) < RARE_BELOW;
    return { pick, guess: guess[i], hit, rare, points: hit ? (rare ? 25 : 20) : 0 };
  });
  return {
    squares,
    got: squares.filter((s) => s.hit).length,
    points: squares.reduce((sum, s) => sum + s.points, 0),
  };
}
