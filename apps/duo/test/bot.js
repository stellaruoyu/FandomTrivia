// Joins a game you opened in a browser and plays along, so one person can try it.
// Usage: node test/bot.js 1234
const BASE = process.env.BASE || 'http://localhost:8799';
const code = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let token = '';
const call = async (path, body) => (await fetch(BASE + path, body
  ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  : { headers: { 'x-room-token': token } })).json();

token = (await call(`/api/rooms/${code}/join`, { adult: true, player: 'bot' })).token;
if (!token) throw new Error('could not join');
for (;;) {
  const s = await call(`/api/rooms/${code}`);
  if (s.error || s.phase === 'done') break;
  if (s.phase === 'answering' && !s.startsInMs && !s.yourAnswer) {
    const names = await call(`/api/answers/${s.questionId}`);
    await call(`/api/rooms/${code}/answer`, { token, round: s.round, answer: names[Math.floor(Math.random() * names.length)][0] });
  }
  if (s.phase === 'reveal' && !s.youReady) await call(`/api/rooms/${code}/next`, { token, round: s.round });
  await sleep(1000);
}
