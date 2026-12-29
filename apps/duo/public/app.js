const app = document.querySelector('#app');
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => v.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const pct = (s) => (s < 0.01 ? 'under 1%' : `${Math.round(s * 100)}%`);

let player = store.get('duo-player');
const returning = !!player;
if (!player) { player = crypto.randomUUID?.() || String(Math.random()).slice(2); store.set('duo-player', player); }

let session = null; // {code, token}
let timer = null;
let drawn = '';
let clockEnd = 0;

async function api(path, body) {
  const res = await fetch(path, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: { 'x-room-token': session?.token || '' } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'network'), { status: res.status });
  return data;
}

const MESSAGES = {
  adults_only: 'Please confirm you are 18 or older.',
  room_unavailable: 'That game is full or has ended. Open a new one.',
  no_room: 'That game has ended. Open a new one.',
  slow_down: 'Too many games from this network. Try again later.',
  not_on_the_chart: 'Not on our star chart yet. Try another, or pick from the list.',
  too_late: 'Time was up for that one.',
};
const message = (e) => MESSAGES[e.message] || 'Something went wrong. Check your connection and try again.';

function screen(html) { app.innerHTML = html; window.scrollTo(0, 0); }
function setSync(value) {
  const bar = document.querySelector('#sync');
  bar.hidden = value === null;
  if (value === null) return;
  document.querySelector('#sync-fill').style.width = `${value}%`;
  document.querySelector('#sync-value').textContent = `${value}%`;
}

function home(joinCode, problem = '') {
  clearTimeout(timer); session = null; drawn = ''; setSync(null);
  screen(`
    <h1>${joinCode ? 'Someone wants to see how in sync you are' : 'How close are your two stars?'}</h1>
    <p>${joinCode ? `Game ${esc(joinCode)}.` : 'Meet someone new. One of you opens a game, the other scans the code.'} Seven quick questions, 20 seconds each. The rarer the answer you share, the higher you score.</p>
    <label class="check"><input type="checkbox" id="adult"${store.get('duo-adult') ? ' checked' : ''}><span>I am 18 or older.</span></label>
    <div class="stack">
      <button id="go">${joinCode ? 'Join the game' : 'Open a game'}</button>
      ${joinCode ? '' : '<input type="text" id="code" inputmode="numeric" maxlength="4" placeholder="Or type a 4-digit code" aria-label="4-digit game code">'}
    </div>
    <p class="problem" id="problem">${esc(problem)}</p>
    <p class="muted">No sign-up, no names, no messages.</p>`);
  const go = app.querySelector('#go');
  const code = app.querySelector('#code');
  code?.addEventListener('input', () => { code.value = code.value.replace(/\D/g, ''); go.textContent = code.value.length === 4 ? 'Join the game' : 'Open a game'; });
  go.addEventListener('click', async () => {
    const adult = app.querySelector('#adult').checked;
    if (!adult) { app.querySelector('#problem').textContent = MESSAGES.adults_only; return; }
    store.set('duo-adult', true);
    go.disabled = true;
    const target = joinCode || (code.value.length === 4 ? code.value : null);
    try {
      session = await api(target ? `/api/rooms/${target}/join` : '/api/rooms', { adult, player, returning });
      sessionStorage.setItem('duo-session', JSON.stringify(session));
      history.replaceState(null, '', '/');
      poll();
    } catch (e) { go.disabled = false; app.querySelector('#problem').textContent = message(e); }
  });
}

async function poll() {
  clearTimeout(timer);
  if (!session) return;
  try {
    render(await api(`/api/rooms/${session.code}`));
  } catch (e) {
    if (e.status === 404 || e.status === 403) { sessionStorage.removeItem('duo-session'); return home(null, message(e)); }
  }
  if (drawn !== 'done' && session) timer = setTimeout(poll, 1500);
}

function render(s) {
  if (!session) return;
  setSync(s.phase === 'waiting' ? null : s.sync);
  if (s.phase === 'waiting') return waiting(s);
  if (s.phase === 'answering') return s.startsInMs > 0 ? countdown(s) : question(s);
  if (s.phase === 'reveal') return reveal(s);
  return result(s);
}

function waiting(s) {
  if (drawn === 'waiting') return;
  drawn = 'waiting';
  const link = `${location.origin}/j/${s.code}`;
  screen(`<h2>Show this to your person</h2>
    <div class="qr"><img src="/api/qr/${s.code}" alt="QR code to join game ${s.code}"></div>
    <p class="muted" style="text-align:center">or enter this code</p><p class="code">${s.code}</p>
    <button class="quiet" id="send">Send the link instead</button>
    <p class="problem" id="problem"></p><p class="muted">The game starts by itself when they join.</p>`);
  app.querySelector('#send').addEventListener('click', () => share({ title: 'Duo Sync', text: 'Seven questions. How in sync are we?', url: link }));
}

async function share(data) {
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(`${data.text} ${data.url}`); app.querySelector('#problem').textContent = 'Link copied.'; }
    return true;
  } catch { return false; }
}

function countdown(s) {
  const n = Math.ceil(s.startsInMs / 1000);
  drawn = `count`;
  screen(`<h1 style="text-align:center">Both of you are in</h1><p class="score">${n}</p><p style="text-align:center">Answer on your own screen. No peeking.</p>`);
}

let names = [];
function question(s) {
  const key = `q${s.round}:${s.yourAnswer ?? ''}`;
  clockEnd = Date.now() + s.leftMs;
  if (drawn !== key) {
    drawn = key;
    screen(`<div class="timer"><span>Question ${s.round + 1} of ${s.rounds}</span><span id="seconds"></span></div>
      <div class="clock"><i id="clock"></i></div>
      <h2>${esc(s.question)}</h2>
      ${s.yourAnswer
        ? `<div class="pick you"><small>You said</small><strong>${esc(s.yourAnswer)}</strong></div>`
        : `<form id="form" autocomplete="off"><input type="text" id="answer" maxlength="60" placeholder="Start typing" aria-label="Your answer" enterkeyhint="send"><div class="suggest" id="suggest"></div><button>Lock it in</button></form><p class="problem" id="problem"></p>`}
      <div class="lamp" id="lamp"><i></i><span></span></div>`);
    if (!s.yourAnswer) wireAnswer(s);
    tick();
  }
  const lamp = app.querySelector('#lamp');
  lamp.classList.toggle('on', s.theyAnswered);
  lamp.querySelector('span').textContent = s.theyAnswered ? 'They have locked in' : 'They are still thinking';
}

function tick() {
  const bar = app.querySelector('#clock');
  if (!bar) return;
  const left = Math.max(0, clockEnd - Date.now());
  bar.style.width = `${(left / 20000) * 100}%`;
  app.querySelector('#seconds').textContent = `${Math.ceil(left / 1000)}s`;
  if (left > 0) requestAnimationFrame(tick);
}

function wireAnswer(s) {
  const input = app.querySelector('#answer');
  const list = app.querySelector('#suggest');
  names = [];
  fetch(`/api/answers/${s.questionId}`).then((r) => r.json()).then((d) => { names = d; }).catch(() => {});
  const send = async (value) => {
    try { render(await api(`/api/rooms/${session.code}/answer`, { token: session.token, round: s.round, answer: value })); }
    catch (e) { const p = app.querySelector('#problem'); if (p) p.textContent = message(e); }
  };
  input.addEventListener('input', () => {
    const q = norm(input.value);
    app.querySelector('#problem').textContent = '';
    const hits = q.length < 2 ? [] : names.filter((group) => group.some((n) => norm(n).split(' ').some((_, i, words) => words.slice(i).join(' ').startsWith(q)))).slice(0, 4);
    list.innerHTML = hits.map((g) => `<button type="button">${esc(g[0])}</button>`).join('');
  });
  list.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') send(e.target.textContent); });
  app.querySelector('#form').addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim()) send(input.value); });
  input.focus();
}

function reveal(s) {
  const key = `r${s.round}`;
  if (drawn !== key) {
    drawn = key;
    const { you, them, prompt, points } = s.reveal;
    const same = you && them && you.id === them.id;
    // Distance between the stars shows how far apart the two answers are (10% = together, 50% = edges).
    const from = same ? 43 : 38 - Math.min(28, points);
    const card = (who, label, pick) => `<div class="pick ${who}"><small>${label}</small><strong>${pick ? esc(pick.name) : 'No answer'}</strong>${pick ? `<small>${pct(pick.share)} say this (${pick.measured ? 'players so far' : 'estimate'})</small>` : ''}</div>`;
    const shout = same
      ? (you.share < 0.01 ? 'Fewer than 1% say what you both said' : you.share < 0.03 ? `Only ${pct(you.share)} say what you both said` : 'Same answer')
      : you && them ? 'Different orbits' : 'Time ran out';
    screen(`<p class="muted">${esc(prompt)}</p>
      <div class="sky" style="--from:${from}%"><span class="star you">&#9733;</span><span class="star them">&#9733;</span></div>
      <p class="shout">${esc(shout)}</p>
      <div class="picks">${card('you', 'You', you)}${card('them', 'Them', them)}</div>
      <button id="next">${s.round + 1 === s.rounds ? 'See your result' : 'Next question'}</button>`);
    app.querySelector('#next').addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Waiting for them';
      try { render(await api(`/api/rooms/${session.code}/next`, { token: session.token, round: s.round })); } catch { /* the next poll catches up */ }
    });
  }
  if (s.youReady) { const b = app.querySelector('#next'); if (b) { b.disabled = true; b.textContent = 'Waiting for them'; } }
}

function result(s) {
  if (drawn === 'done') return;
  drawn = 'done';
  const matches = s.history.filter((r) => r.you && r.them && r.you.id === r.them.id).length;
  screen(`<p class="score">${s.sync}%</p><p style="text-align:center">in sync, with ${matches} of ${s.rounds} answers the same</p>
    <h2>Keep talking</h2>
    ${s.starters.map((t) => `<div class="card">${esc(t)}</div>`).join('')}
    <details><summary>All seven answers</summary><table>${s.history.map((r) => `<tr><td>${esc(r.prompt)}</td><td>${r.you ? esc(r.you.name) : '-'}</td><td>${r.them ? esc(r.them.name) : '-'}</td></tr>`).join('')}</table><p class="muted">Columns: you, them.</p></details>
    <div class="stack"><button id="again">Try someone new</button><button class="quiet" id="share">Share our score</button></div>
    <p class="problem" id="problem"></p>`);
  const track = (name) => api(`/api/rooms/${session.code}/event`, { token: session.token, name, player }).catch(() => {});
  app.querySelector('#share').addEventListener('click', async () => {
    if (await share({ title: 'Duo Sync', text: `We were ${s.sync}% in sync. Beat that.`, url: location.origin })) track('share');
  });
  app.querySelector('#again').addEventListener('click', async () => {
    await track('replay');
    sessionStorage.removeItem('duo-session');
    home(null);
    app.querySelector('#go').click();
  });
}

const joinMatch = location.pathname.match(/^\/j\/(\d{4})$/);
const saved = (() => { try { return JSON.parse(sessionStorage.getItem('duo-session')); } catch { return null; } })();
if (joinMatch && saved?.code !== joinMatch[1]) home(joinMatch[1]);
else if (saved) { session = saved; poll(); }
else home(null);
