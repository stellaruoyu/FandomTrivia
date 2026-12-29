// Two clients play a whole game against a running `wrangler dev`.
import assert from 'node:assert/strict';
const BASE = process.env.BASE || 'http://localhost:8799';
const call = async (path, body, token) => {
  const res = await fetch(BASE + path, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: { 'x-room-token': token || '' } });
  return { status: res.status, data: await res.json() };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

assert.equal((await call('/api/rooms', { player: 'x' })).status, 403, 'age gate');
const a = (await call('/api/rooms', { adult: true, player: 'e2e-a' })).data;
assert.match(a.code, /^\d{4}$/);
const b = (await call(`/api/rooms/${a.code}/join`, { adult: true, player: 'e2e-b' })).data;
assert.equal((await call(`/api/rooms/${a.code}/join`, { adult: true, player: 'e2e-c' })).status, 409, 'room is full');
assert.equal((await call(`/api/rooms/${a.code}`, null, 'nope')).status, 403);
const state = async (p) => (await call(`/api/rooms/${a.code}`, null, p.token)).data;
await sleep(3200);

for (let round = 0; round < 7; round++) {
  const s = await state(a);
  assert.equal(s.phase, 'answering');
  assert.equal(s.round, round);
  const names = (await call(`/api/answers/${s.questionId}`)).data;
  const first = names[0][0];
  const second = round % 2 ? names[1][0] : first;
  assert.equal((await call(`/api/rooms/${a.code}/answer`, { token: a.token, round, answer: 'zzzz not listed' })).status, 422);
  await call(`/api/rooms/${a.code}/answer`, { token: a.token, round, answer: first });
  const seen = await state(b);
  assert.equal(seen.theyAnswered, true);
  assert.ok(!JSON.stringify(seen).includes(`"${first}"`), 'the other answer stays hidden');
  const after = (await call(`/api/rooms/${a.code}/answer`, { token: b.token, round, answer: second })).data;
  assert.equal(after.phase, 'reveal');
  assert.equal(after.reveal.them.name, first);
  await call(`/api/rooms/${a.code}/next`, { token: a.token, round });
  await call(`/api/rooms/${a.code}/next`, { token: b.token, round });
}
const end = await state(a);
assert.equal(end.phase, 'done');
assert.equal(end.history.length, 7);
assert.equal(end.starters.length, 3);
assert.ok(end.sync > 0 && end.sync <= 100);
assert.equal((await state(b)).sync, end.sync);
await call(`/api/rooms/${a.code}/event`, { token: a.token, name: 'replay', player: 'e2e-a' });
assert.equal((await fetch(`${BASE}/api/qr/${a.code}`)).headers.get('content-type'), 'image/svg+xml');
assert.match(await (await fetch(`${BASE}/j/${a.code}`)).text(), /Duo Sync/);
console.log('e2e ok: full game, sync', end.sync, end.starters);
