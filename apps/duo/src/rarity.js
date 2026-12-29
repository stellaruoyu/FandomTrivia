// Answer matching, estimated shares and sync scoring. No I/O here, so it is easy to test.
export const ROUNDS = 7;
export const MEASURED_AFTER = 200;

export function normalize(text) {
  return String(text)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ')
    .replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(a|an|the) /, '');
}

const singular = (key) => (key.length > 3 && key.endsWith('s') && !key.endsWith('ss') ? key.slice(0, -1) : key);

// Estimated share by position in the list: a long-tail curve that sums to 1.
function estimatedShares(count) {
  const raw = Array.from({ length: count }, (_, i) => 1 / Math.pow(i + 4, 1.15));
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((x) => x / total);
}

export function buildBank(raw) {
  const questions = {};
  for (const q of raw) {
    const entries = q.answers.split('|').map((item) => {
      const [name, aliases] = item.split('=');
      return { name: name.trim(), aliases: aliases ? aliases.split(';') : [] };
    });
    const shares = estimatedShares(entries.length);
    const answers = entries.map((e, id) => ({ id, name: e.name, aliases: e.aliases, share: shares[id] }));
    const lookup = new Map();
    for (const a of answers) {
      for (const label of [a.name, ...a.aliases]) {
        const key = normalize(label);
        for (const k of [key, singular(key)]) if (!lookup.has(k)) lookup.set(k, a.id);
      }
    }
    questions[q.id] = { id: q.id, prompt: q.prompt, short: q.short, answers, lookup };
  }
  return { ids: raw.map((q) => q.id), questions };
}

export function findAnswer(question, text) {
  const key = normalize(text);
  const id = question.lookup.get(key) ?? question.lookup.get(singular(key));
  return id === undefined ? null : question.answers[id];
}

/** Share of an answer: the estimate until MEASURED_AFTER real answers, then the measured value. */
export function shareOf(question, answerId, counts) {
  if (counts && counts.total >= MEASURED_AFTER) {
    // +1 smoothing so an answer nobody has given yet is rare, not impossible.
    const share = ((counts.byId[answerId] || 0) + 1) / (counts.total + question.answers.length);
    return { share, measured: true };
  }
  return { share: question.answers[answerId].share, measured: false };
}

/** 0-100 for one question. a and b are {id, share} or null when a player ran out of time. */
export function roundScore(a, b) {
  if (!a || !b) return 0;
  if (a.id === b.id) {
    const s = a.share;
    return s >= 0.1 ? 40 : s >= 0.05 ? 55 : s >= 0.02 ? 70 : s >= 0.01 ? 85 : 100;
  }
  if (a.share < 0.01 && b.share < 0.01) return 20; // both far off the beaten path
  if (a.share >= 0.03 && b.share >= 0.03) return 15; // both crowd favourites
  return 5;
}

/** Sync percent. Matches are worth a lot more than near misses, so the curve is lifted. */
export function syncScore(rounds) {
  if (!rounds.length) return 0;
  const avg = rounds.reduce((sum, r) => sum + r.points, 0) / rounds.length;
  return Math.min(100, Math.round(Math.sqrt(avg / 100) * 100));
}

export function percentLabel(share) {
  const p = share * 100;
  return p < 1 ? 'under 1%' : `${Math.round(p)}%`;
}

const only = (share) => (share < 0.01 ? 'Fewer than 1%' : `Only ${percentLabel(share)}`);

/** Three conversation starters from what actually happened: rare matches first, then rare picks. */
export function starters(rounds) {
  const out = [];
  const used = new Set();
  const add = (i, text) => { if (out.length < 3 && !used.has(i)) { used.add(i); out.push(text); } };
  rounds.map((r, i) => ({ r, i })).filter(({ r }) => r.a && r.b && r.a.id === r.b.id)
    .sort((x, y) => x.r.a.share - y.r.a.share)
    .forEach(({ r, i }) => add(i, `You both said ${r.a.name} for ${r.short}. ${only(r.a.share)} pick that. Who got there first, and how?`));
  rounds.flatMap((r, i) => [['a', r, i], ['b', r, i]])
    .filter(([who, r]) => r[who] && !(r.a && r.b && r.a.id === r.b.id))
    .sort((x, y) => x[1][x[0]].share - y[1][y[0]].share)
    .forEach(([who, r, i]) => add(i, { who, name: r[who].name, short: r.short, share: r[who].share }));
  const spare = [
    'Which of these seven questions was hardest to answer, and why?',
    'Trade one recommendation each: something you want the other to try this month.',
    'What question should have been on this list?',
  ];
  for (const s of spare) if (out.length < 3) out.push(s);
  return out;
}

/** Turns the neutral starters into "you / they" wording for one of the two players. */
export function starterText(starter, me) {
  if (typeof starter === 'string') return starter;
  const { who, name, short, share } = starter;
  const rare = `${only(share)} say that.`;
  return who === me
    ? `You picked ${name} for ${short}. ${rare} Tell them the story behind it.`
    : `They picked ${name} for ${short}. ${rare} Ask them why.`;
}
