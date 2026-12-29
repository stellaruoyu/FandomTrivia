import qrcode from 'qrcode-generator';
import { BANK, QUESTION_IDS } from './bank.js';
import { ROUNDS, findAnswer, shareOf, roundScore, syncScore, starters, starterText } from './rarity.js';

const ANSWER_MS = 20000;
const GRACE_MS = 1000;
const REVEAL_MS = 12000;
const COUNTDOWN_MS = 3000;
const ROOM_TTL_MS = 2 * 3600 * 1000;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status, error) => json({ error }, status);
const randomInt = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const token = () => crypto.randomUUID().replace(/-/g, '');
const clean = (v) => String(v || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);

async function limited(env, request, action, max) {
  const hour = Math.floor(Date.now() / 3600000);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  // Only a salted hash of the address is kept, and only for the current hour.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${action}:${hour}:${ip}`));
  const key = [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const row = await env.DB.prepare(
    'INSERT INTO rate (key, hour, n) VALUES (?1, ?2, 1) ON CONFLICT(key, hour) DO UPDATE SET n = n + 1 RETURNING n'
  ).bind(key, hour).first();
  return row.n > max;
}

const logEvent = (env, name, body, room) =>
  env.DB.prepare('INSERT INTO events (at, name, player, room, is_return) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(Date.now(), name, clean(body.player) || 'unknown', room, body.returning ? 1 : 0).run();

function pickQuestions() {
  const pool = [...QUESTION_IDS];
  for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, ROUNDS);
}

async function createRoom(env, request, body) {
  if (body.adult !== true) return fail(403, 'adults_only');
  if (await limited(env, request, 'create', 60)) return fail(429, 'slow_down');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rooms WHERE created_at < ?1').bind(now - ROOM_TTL_MS),
    env.DB.prepare('DELETE FROM rate WHERE hour < ?1').bind(Math.floor(now / 3600000) - 1),
  ]);
  const secret = token();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = String(randomInt(10000)).padStart(4, '0');
    const done = await env.DB.prepare(
      'INSERT OR IGNORE INTO rooms (code, token_a, questions, phase_at, created_at) VALUES (?1, ?2, ?3, ?4, ?4)'
    ).bind(code, secret, JSON.stringify(pickQuestions()), now).run();
    if (done.meta.changes) {
      await logEvent(env, 'created', body, code);
      return json({ code, token: secret });
    }
  }
  return fail(503, 'busy');
}

async function joinRoom(env, request, body, code) {
  if (body.adult !== true) return fail(403, 'adults_only');
  if (await limited(env, request, 'join', 40)) return fail(429, 'slow_down');
  const secret = token();
  const now = Date.now();
  const done = await env.DB.prepare(
    "UPDATE rooms SET token_b = ?1, phase = 'answering', phase_at = ?2 WHERE code = ?3 AND token_b IS NULL AND created_at > ?4"
  ).bind(secret, now + COUNTDOWN_MS, code, now - ROOM_TTL_MS).run();
  if (!done.meta.changes) return fail(409, 'room_unavailable');
  await logEvent(env, 'joined', body, code);
  return json({ code, token: secret });
}

const getRoom = (env, code) => env.DB.prepare('SELECT * FROM rooms WHERE code = ?1').bind(code).first();

async function countsFor(env, question) {
  const { results } = await env.DB.prepare('SELECT answer, n FROM answer_counts WHERE question = ?1').bind(question).all();
  const byId = {};
  let total = 0;
  for (const r of results) { byId[r.answer] = r.n; total += r.n; }
  return { byId, total };
}

/** Moves the room forward. Every write is conditional, so two polls cannot both advance it. */
async function advance(env, room) {
  const now = Date.now();
  if (room.phase === 'answering') {
    const both = room.ans_a !== null && room.ans_b !== null;
    if (!both && now < room.phase_at + ANSWER_MS + GRACE_MS) return room;
    // Re-read so an answer that arrived a moment ago is not lost.
    const fresh = await getRoom(env, room.code);
    if (fresh.phase !== 'answering' || fresh.round !== room.round) return fresh;
    const qid = JSON.parse(fresh.questions)[fresh.round];
    const q = BANK.questions[qid];
    const counts = await countsFor(env, qid);
    const pick = (id) => (id === null ? null : { id, name: q.answers[id].name, ...shareOf(q, id, counts) });
    const a = pick(fresh.ans_a);
    const b = pick(fresh.ans_b);
    const results = JSON.parse(fresh.results);
    results.push({ qid, short: q.short, a, b, points: roundScore(a, b) });
    const moved = await env.DB.prepare(
      "UPDATE rooms SET phase = 'reveal', phase_at = ?1, results = ?2, next_a = 0, next_b = 0 WHERE code = ?3 AND round = ?4 AND phase = 'answering' AND ans_a IS ?5 AND ans_b IS ?6"
    ).bind(now, JSON.stringify(results), fresh.code, fresh.round, fresh.ans_a, fresh.ans_b).run();
    if (moved.meta.changes) {
      const tally = env.DB.prepare(
        'INSERT INTO answer_counts (question, answer, n) VALUES (?1, ?2, 1) ON CONFLICT(question, answer) DO UPDATE SET n = n + 1'
      );
      const writes = [a, b].filter(Boolean).map((x) => tally.bind(qid, x.id));
      if (writes.length) await env.DB.batch(writes);
    }
    return getRoom(env, room.code);
  }
  if (room.phase === 'reveal') {
    if (!(room.next_a && room.next_b) && now < room.phase_at + REVEAL_MS) return room;
    const last = room.round + 1 >= ROUNDS;
    const moved = await env.DB.prepare(
      "UPDATE rooms SET phase = ?1, round = ?2, phase_at = ?3, ans_a = NULL, ans_b = NULL WHERE code = ?4 AND round = ?5 AND phase = 'reveal'"
    ).bind(last ? 'done' : 'answering', last ? room.round : room.round + 1, now, room.code, room.round).run();
    if (moved.meta.changes && last) await logEvent(env, 'finished', {}, room.code);
    return getRoom(env, room.code);
  }
  return room;
}

function view(room, me) {
  const other = me === 'a' ? 'b' : 'a';
  const now = Date.now();
  const results = JSON.parse(room.results);
  const mine = (r) => ({ short: r.short, prompt: BANK.questions[r.qid].prompt, you: r[me], them: r[other], points: r.points });
  const out = { code: room.code, phase: room.phase, round: room.round, rounds: ROUNDS, sync: syncScore(results) };
  if (room.phase === 'answering') {
    out.question = BANK.questions[JSON.parse(room.questions)[room.round]].prompt;
    out.questionId = JSON.parse(room.questions)[room.round];
    out.startsInMs = Math.max(0, room.phase_at - now);
    out.leftMs = Math.max(0, Math.min(ANSWER_MS, room.phase_at + ANSWER_MS - now));
    const mineId = room[`ans_${me}`];
    out.yourAnswer = mineId === null ? null : BANK.questions[out.questionId].answers[mineId].name;
    out.theyAnswered = room[`ans_${other}`] !== null; // never the answer itself
  }
  if (room.phase === 'reveal') {
    out.reveal = mine(results[room.round]);
    out.leftMs = Math.max(0, room.phase_at + REVEAL_MS - now);
    out.youReady = !!room[`next_${me}`];
  }
  if (room.phase === 'done') {
    out.history = results.map(mine);
    out.starters = starters(results).map((s) => starterText(s, me));
  }
  return out;
}

async function roomRoute(env, request, code, action) {
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
  if (action === 'join' && request.method === 'POST') return joinRoom(env, request, body, code);
  let room = await getRoom(env, code);
  if (!room || room.created_at < Date.now() - ROOM_TTL_MS) return fail(404, 'no_room');
  const secret = request.method === 'POST' ? body.token : request.headers.get('x-room-token');
  const me = secret && secret === room.token_a ? 'a' : secret && secret === room.token_b ? 'b' : null;
  if (!me) return fail(403, 'not_in_room');
  room = await advance(env, room);

  if (request.method === 'GET' && !action) return json(view(room, me));
  if (request.method !== 'POST') return fail(405, 'method');

  if (action === 'answer') {
    if (room.phase !== 'answering' || body.round !== room.round) return fail(409, 'too_late');
    const q = BANK.questions[JSON.parse(room.questions)[room.round]];
    const answer = findAnswer(q, String(body.answer || '').slice(0, 80));
    if (!answer) return fail(422, 'not_on_the_chart');
    const done = await env.DB.prepare(
      `UPDATE rooms SET ans_${me} = ?1 WHERE code = ?2 AND round = ?3 AND phase = 'answering' AND ans_${me} IS NULL`
    ).bind(answer.id, code, room.round).run();
    if (!done.meta.changes) return fail(409, 'already_answered');
    return json(view(await advance(env, await getRoom(env, code)), me));
  }
  if (action === 'next') {
    if (room.phase === 'reveal' && body.round === room.round) {
      await env.DB.prepare(`UPDATE rooms SET next_${me} = 1 WHERE code = ?1 AND round = ?2 AND phase = 'reveal'`).bind(code, room.round).run();
      room = await advance(env, await getRoom(env, code));
    }
    return json(view(room, me));
  }
  if (action === 'event') {
    if (room.phase === 'done' && ['replay', 'share'].includes(body.name)) await logEvent(env, body.name, body, code);
    return json({ ok: true });
  }
  return fail(404, 'not_found');
}

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 12, scalable: true });
}

const SECURITY_HEADERS = {
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
};

async function route(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'api') {
    // /j/1234 is what the QR code points at; the page reads the code from the path.
    if (parts[0] === 'j') return env.ASSETS.fetch(new Request(new URL('/', url), request));
    return env.ASSETS.fetch(request);
  }
  if (request.method === 'POST' && !(request.headers.get('content-type') || '').includes('application/json')) return fail(415, 'json_only');
  if (parts[1] === 'rooms' && parts.length === 2 && request.method === 'POST')
    return createRoom(env, request, await request.json().catch(() => ({})));
  if (parts[1] === 'rooms' && /^\d{4}$/.test(parts[2] || '')) return roomRoute(env, request, parts[2], parts[3]);
  if (parts[1] === 'answers' && Object.hasOwn(BANK.questions, parts[2] || '')) {
    // Names only, alphabetical: the order of our list would give the popularity away.
    const names = BANK.questions[parts[2]].answers.map((a) => [a.name, ...a.aliases]).sort((x, y) => x[0].localeCompare(y[0]));
    return new Response(JSON.stringify(names), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
  }
  if (parts[1] === 'qr' && /^\d{4}$/.test(parts[2] || ''))
    return new Response(qrSvg(`${url.origin}/j/${parts[2]}`), { headers: { 'content-type': 'image/svg+xml' } });
  return fail(404, 'not_found');
}

export default {
  async fetch(request, env) {
    const response = await route(request, env);
    const out = new Response(response.body, response);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    return out;
  },
};
