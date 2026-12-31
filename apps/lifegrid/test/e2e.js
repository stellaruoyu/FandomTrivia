import assert from 'node:assert/strict';

const base = process.env.BASE_URL || 'http://localhost:8798';
const call = async (path, body, headers = {}) => {
  const res = await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) } : { headers });
  return { status: res.status, type: res.headers.get('content-type'), data: (res.headers.get('content-type') || '').includes('json') ? await res.json() : null };
};

const run = Math.random().toString(36).slice(2, 8);
const owner = `e2e-owner-${run}`;
const friend = `e2e-friend-${run}`;

const card = await call('/api/cards', { picks: [5, 1, 0, 3], player: owner });
assert.equal(card.status, 200);
const { code, key } = card.data;

const pub = await call(`/api/cards/${code}`);
assert.deepEqual(pub.data, { code }, 'public view must not leak picks');
assert.equal((await call(`/api/cards/${code}/owner`, null, { 'x-owner-key': 'wrong' })).status, 403);
assert.equal((await call(`/api/cards/${code}/guess`, { guess: [5, 1, 0, 3], player: owner })).data.error, 'own_card');

await call(`/api/cards/${code}/event`, { name: 'share', player: owner });
await call(`/api/cards/${code}/event`, { name: 'open', player: friend });
const first = await call(`/api/cards/${code}/guess`, { guess: [5, 0, 0, 3], player: friend });
assert.deepEqual([first.data.got, first.data.points], [3, 65]);
const again = await call(`/api/cards/${code}/guess`, { guess: [5, 1, 0, 3], player: friend });
assert.equal(again.data.got, 3, 'only the first guess counts');

const mine = await call(`/api/cards/${code}/owner`, null, { 'x-owner-key': key });
assert.equal(mine.data.guesses.length, 1);
assert.equal((await call('/api/cards', { picks: [0, 0, 0, 0], player: friend, from: code })).status, 200);
assert.equal((await call('/api/cards', { picks: [9, 0, 0, 0], player: owner })).status, 400);
assert.match((await call(`/api/qr/${code}`)).type, /svg/);
assert.match((await call(`/g/${code}`)).type, /html/);
assert.equal((await call('/api/cards/zzzzzzzz')).status, 404);
for (const s of ['home', 'ride', 'food', 'dayoff']) for (let o = 0; o < 6; o++) assert.match((await call(`/img/${s}-${o}.webp`)).type || '', /webp/, `${s}-${o}`);
console.log('e2e ok', base, 'test players', owner, friend);
