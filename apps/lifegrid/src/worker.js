import qrcode from 'qrcode-generator';
import { SLOTS } from './options.js';
import { validPicks, titleOf, judge } from './score.js';

const TTL_MS = 30 * 24 * 3600 * 1000;
const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status, error) => json({ error }, status);
const clean = (v) => String(v || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
const newKey = () => crypto.randomUUID().replace(/-/g, '');

async function limited(env, request, action, max) {
  const hour = Math.floor(Date.now() / 3600000);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  // Only a hash of the address is kept, and only for about an hour.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${action}:${hour}:${ip}`));
  const key = [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('DELETE FROM rate WHERE hour < ?1').bind(hour - 1).run();
  const row = await env.DB.prepare(
    'INSERT INTO rate (key, hour, n) VALUES (?1, ?2, 1) ON CONFLICT(key, hour) DO UPDATE SET n = n + 1 RETURNING n'
  ).bind(key, hour).first();
  return row.n > max;
}

const logEvent = (env, name, player, code) =>
  env.DB.prepare('INSERT INTO events (at, name, player, code) VALUES (?1, ?2, ?3, ?4)').bind(Date.now(), name, player, code);

const getCard = (env, code) =>
  env.DB.prepare('SELECT * FROM cards WHERE code = ?1 AND created_at > ?2').bind(code, Date.now() - TTL_MS).first();

async function countsFor(env) {
  const { results } = await env.DB.prepare('SELECT slot, option, n FROM pick_counts').all();
  const counts = SLOTS.map((s) => s.options.map(() => 0));
  for (const r of results) if (counts[r.slot]) counts[r.slot][r.option] = r.n;
  return counts;
}

async function createCard(env, request, body) {
  if (!validPicks(body.picks)) return fail(400, 'bad_picks');
  const player = clean(body.player);
  if (!player) return fail(400, 'bad_player');
  if (await limited(env, request, 'create', 60)) return fail(429, 'slow_down');
  const now = Date.now();
  const old = now - TTL_MS;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM guesses WHERE at < ?1').bind(old),
    env.DB.prepare('DELETE FROM cards WHERE created_at < ?1').bind(old),
  ]);
  // A card only counts as "brought by a friend" if the source card exists and is someone else's.
  const source = body.from ? await getCard(env, clean(body.from)) : null;
  const from = source && source.owner !== player ? source.code : null;
  const code = newCode();
  const key = newKey();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO cards (code, picks, owner_key, owner, from_code, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(code, JSON.stringify(body.picks), key, player, from, now),
    ...body.picks.map((option, slot) =>
      env.DB.prepare('INSERT INTO pick_counts (slot, option, n) VALUES (?1, ?2, 1) ON CONFLICT(slot, option) DO UPDATE SET n = n + 1').bind(slot, option)),
    logEvent(env, 'created', player, code),
  ]);
  return json({ code, key, title: titleOf(body.picks) });
}

async function guessCard(env, request, body, card) {
  const player = clean(body.player);
  if (!player || !validPicks(body.guess)) return fail(400, 'bad_guess');
  if (player === card.owner) return fail(409, 'own_card');
  if (await limited(env, request, 'guess', 120)) return fail(429, 'slow_down');
  // First guess wins: a second try from the same player gets the first result back.
  const added = await env.DB.prepare('INSERT OR IGNORE INTO guesses (code, player, guess, at) VALUES (?1, ?2, ?3, ?4)')
    .bind(card.code, player, JSON.stringify(body.guess), Date.now()).run();
  if (added.meta.changes) await logEvent(env, 'guessed', player, card.code).run();
  const row = await env.DB.prepare('SELECT guess FROM guesses WHERE code = ?1 AND player = ?2').bind(card.code, player).first();
  const picks = JSON.parse(card.picks);
  return json({ title: titleOf(picks), ...judge(picks, JSON.parse(row.guess), await countsFor(env)) });
}

async function ownerView(env, card) {
  const picks = JSON.parse(card.picks);
  const counts = await countsFor(env);
  const { results } = await env.DB.prepare('SELECT guess, at FROM guesses WHERE code = ?1 ORDER BY at DESC LIMIT 100').bind(card.code).all();
  const guesses = results.map((r) => {
    const { got, points } = judge(picks, JSON.parse(r.guess), counts);
    return { got, points, at: r.at };
  });
  return json({ code: card.code, picks, title: titleOf(picks), guesses });
}

async function cardRoute(env, request, code, action) {
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
  const card = await getCard(env, code);
  if (!card) return fail(404, 'no_card');
  // The public view never contains the picks.
  if (request.method === 'GET' && !action) return json({ code: card.code });
  if (request.method === 'GET' && action === 'owner')
    return request.headers.get('x-owner-key') === card.owner_key ? ownerView(env, card) : fail(403, 'not_yours');
  if (request.method === 'POST' && action === 'guess') return guessCard(env, request, body, card);
  if (request.method === 'POST' && action === 'event') {
    const player = clean(body.player);
    const ok = player && ((body.name === 'open' && player !== card.owner) || (body.name === 'share' && player === card.owner));
    if (ok && !(await limited(env, request, 'event', 240))) await logEvent(env, body.name, player, card.code).run();
    return json({ ok: true });
  }
  return fail(404, 'not_found');
}

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  // Fixed width and height (not scalable) so a canvas can draw it.
  return qr.createSvgTag({ cellSize: 8, margin: 16 });
}

const SECURITY_HEADERS = {
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
};

async function route(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'api') {
    // /g/<code> is the link friends open; the page reads the code from the path.
    if (parts[0] === 'g') return env.ASSETS.fetch(new Request(new URL('/', url), request));
    return env.ASSETS.fetch(request);
  }
  if (request.method === 'POST' && !(request.headers.get('content-type') || '').includes('application/json')) return fail(415, 'json_only');
  if (parts[1] === 'cards' && parts.length === 2 && request.method === 'POST')
    return createCard(env, request, await request.json().catch(() => ({})));
  if (parts[1] === 'cards' && /^[a-z2-9]{8}$/.test(parts[2] || '')) return cardRoute(env, request, parts[2], parts[3]);
  if (parts[1] === 'slots')
    // Names only: the estimated shares would give the popular answers away.
    return json(SLOTS.map((s) => ({ id: s.id, label: s.label, ask: s.ask, options: s.options.map((o) => o.name) })));
  if (parts[1] === 'qr' && /^[a-z2-9]{8}$/.test(parts[2] || ''))
    return new Response(qrSvg(`${url.origin}/g/${parts[2]}`), { headers: { 'content-type': 'image/svg+xml' } });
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
