// Pure game logic, no DOM, so node --test can load it. Shares are estimates from list order
// (most common first) until a theme gets real answer counts.
export const ROUNDS = 5;

export function normalize(text) {
  return String(text)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/^(a|an|the|my|to) /, '');
}
// Emoji: drop variation selectors, skin tones and joiners' trailing gender signs for matching.
export const emojiKey = (s) => String(s).trim().replace(/[\uFE0E\uFE0F]|\u{1F3FB}|\u{1F3FC}|\u{1F3FD}|\u{1F3FE}|\u{1F3FF}/gu, '');
const singular = (k) => (k.length > 3 && /[a-z]s$/.test(k) && !k.endsWith('ss') ? k.slice(0, -1) : k);

export function estimatedShares(count) {
  const raw = Array.from({ length: count }, (_, i) => 1 / Math.pow(i + 4, 1.15));
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((x) => x / total);
}

/** "Name~中文=alias;alias|Name2" -> answers with id, name, zh, share and a lookup map. */
export function buildPrompt(p, emoji = false) {
  const items = (Array.isArray(p.answers) ? p.answers : p.answers.split('|')).map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const entries = [];
  for (const item of items) {
    const [label, aliases] = item.split('=');
    const [name, zh] = label.split('~');
    const key = emoji ? emojiKey(name) : normalize(name);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ name: name.trim(), zh: zh?.trim(), aliases: aliases ? aliases.split(';') : [] });
  }
  const shares = estimatedShares(entries.length);
  const answers = entries.map((e, id) => ({ ...e, id, share: shares[id] }));
  const lookup = new Map();
  for (const a of answers) {
    for (const l of [a.name, a.zh, ...a.aliases].filter(Boolean)) {
      const k = emoji ? emojiKey(l) : normalize(l);
      for (const x of emoji ? [k] : [k, singular(k)]) if (x && !lookup.has(x)) lookup.set(x, a.id);
    }
  }
  return { ...p, answers, lookup, emoji };
}

export function findAnswer(prompt, text) {
  if (prompt.emoji) {
    const id = prompt.lookup.get(emojiKey(text));
    return id === undefined ? null : prompt.answers[id];
  }
  const k = normalize(text);
  const id = prompt.lookup.get(k) ?? prompt.lookup.get(singular(k));
  return id === undefined ? null : prompt.answers[id];
}

/** Rarity points: 10% share -> 40, 1% -> 80, 0.3% or rarer -> 100. */
export const points = (share) => Math.max(1, Math.min(100, Math.round(-Math.log10(share) * 40)));
export const tile = (share) => (share == null ? '⬛' : share >= 0.08 ? '🟦' : share >= 0.03 ? '🟩' : share >= 0.012 ? '🟨' : '🟪');
export const pct = (share) => { const p = share * 100; return p < 1 ? (p < 0.1 ? '<0.1%' : `${p.toFixed(1)}%`) : `${Math.round(p)}%`; };

/** Guess-your-rarity bonus: exact guess 50, off by 10x 25, off by 100x 0. guess and share are fractions. */
export function calibration(guess, share) {
  const off = Math.abs(Math.log10(guess / share));
  return Math.max(0, Math.round(50 - 25 * off));
}

// Seeded daily draw so everyone gets the same prompts on the same day.
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
export function dayKey(d = new Date()) { return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; }
export function dailyPrompts(theme, day, n = ROUNDS) {
  const r = rng(hash(`${theme.id}:${day}`));
  const idx = theme.prompts.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.slice(0, Math.min(n, idx.length));
}

// Challenge links (Rare Pair): only answer ids travel, never free text except a short name.
export function encodeChallenge({ day, picks, ids, name }) {
  const body = picks.map((p, i) => `${ids[i].toString(36)}.${p == null ? 'x' : p.toString(36)}`).join('-');
  const who = String(name || '').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 20);
  return `${day}~${body}~${encodeURIComponent(who)}`;
}
export function decodeChallenge(str) {
  const m = /^(\d{8})~([0-9a-z.x-]+)~(.*)$/.exec(String(str || ''));
  if (!m) return null;
  const rounds = m[2].split('-').map((s) => s.split('.'));
  if (!rounds.length || rounds.length > 10 || rounds.some((r) => r.length !== 2)) return null;
  let name = '';
  try { name = decodeURIComponent(m[3]).replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 20); } catch { /* bad name */ }
  return { day: m[1], ids: rounds.map((r) => parseInt(r[0], 36)), picks: rounds.map((r) => (r[1] === 'x' ? null : parseInt(r[1], 36))), name };
}

/** Same scoring as Duo Sync: shared rare answers are worth most. a, b are {id, share} or null. */
export function pairRound(a, b) {
  if (!a || !b) return 0;
  if (a.id === b.id) { const s = a.share; return s >= 0.1 ? 40 : s >= 0.05 ? 55 : s >= 0.02 ? 70 : s >= 0.01 ? 85 : 100; }
  if (a.share < 0.01 && b.share < 0.01) return 20;
  if (a.share >= 0.03 && b.share >= 0.03) return 15;
  return 5;
}
export function pairScore(rounds) {
  if (!rounds.length) return 0;
  const avg = rounds.reduce((s, x) => s + x, 0) / rounds.length;
  return Math.min(100, Math.round(Math.sqrt(avg / 100) * 100));
}

export function buildTheme(raw) {
  return { ...raw, prompts: raw.prompts.map((p) => buildPrompt(p, raw.input === 'emoji')) };
}
