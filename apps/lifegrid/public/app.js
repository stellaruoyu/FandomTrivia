const app = document.querySelector('#app');
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let player = store.get('lg-player');
if (!player) { player = crypto.randomUUID?.() || String(Math.random()).slice(2); store.set('lg-player', player); }

let slots = [];
const art = (i, o) => `/img/${slots[i].id}-${o}.webp`;

async function api(path, body, headers) {
  const res = await fetch(path, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'network'), { status: res.status });
  return data;
}
const MESSAGES = { slow_down: 'Too many tries from this network. Try again in an hour.', no_card: 'That card has expired. Make your own instead.' };
const message = (e) => MESSAGES[e.message] || 'That did not go through. Check your connection and try again.';

function screen(html) { app.innerHTML = html; }
const on = (sel, fn) => app.querySelectorAll(sel).forEach((el) => el.addEventListener('click', () => fn(el)));

const picture = (i, o, extra = '') => `<img src="${art(i, o)}" alt="">${extra}<span class="tag">${esc(slots[i].options[o])}</span>`;
const cover = (i) => `<big>?</big><b>${esc(slots[i].label)}</b>`;
const optionGrid = (i, chosen) => `<div class="options">${slots[i].options.map((name, o) =>
  `<button type="button" class="option${chosen === o ? ' on' : ''}" data-option="${o}"><img src="${art(i, o)}" alt="">${esc(name)}</button>`).join('')}</div>`;

/** Four taps, one per square. Used both to make a card and to guess one. */
function chooser({ heading, sub, ask, done, doneLabel }) {
  const picks = [null, null, null, null];
  let at = 0;
  const draw = () => {
    const ready = picks.every((p) => p !== null);
    screen(`<h1>${heading}</h1><p>${sub}</p>
      <div class="grid small">${picks.map((p, i) => `<button type="button" class="cell${i === at ? ' now' : ''}" data-cell="${i}">${p === null ? cover(i) : picture(i, p)}</button>`).join('')}</div>
      <h2>${esc(ask(slots[at]))}</h2>${optionGrid(at, picks[at])}
      <div class="stack"><button class="button" id="done"${ready ? '' : ' disabled'}>${doneLabel}</button></div><p class="problem" id="problem"></p>`);
    on('[data-cell]', (el) => { at = +el.dataset.cell; draw(); });
    on('[data-option]', (el) => {
      picks[at] = +el.dataset.option;
      const next = picks.indexOf(null);
      if (next !== -1) at = next;
      draw();
      if (next === -1) app.querySelector('#done').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    on('#done', async (el) => {
      el.disabled = true;
      try { await done(picks); } catch (e) { el.disabled = false; app.querySelector('#problem').textContent = message(e); }
    });
  };
  draw();
}

function make(from) {
  window.scrollTo(0, 0);
  chooser({
    heading: 'Fill your four squares',
    sub: 'Then send the card covered up and see who really knows you.',
    ask: (s) => s.ask,
    doneLabel: 'Make my card',
    done: async (picks) => {
      const card = await api('/api/cards', { picks, player, from });
      store.set('lg-card', { code: card.code, key: card.key });
      history.pushState(null, '', `/g/${card.code}`);
      await mine();
    },
  });
}

const track = (code, name) => api(`/api/cards/${code}/event`, { name, player }).catch(() => {});

/** Draws the covered card as a picture to post: no spoilers, just four flaps and a QR code. */
async function cardPicture(code) {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1440;
  const g = c.getContext('2d');
  const font = (size) => `800 ${size}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
  g.fillStyle = '#145a57'; g.fillRect(0, 0, 1080, 1440);
  g.fillStyle = '#fbf3e2'; g.textAlign = 'center'; g.font = font(88);
  g.fillText('Can you guess my four?', 540, 140, 980);
  g.fillRect(60, 200, 960, 960);
  slots.forEach((s, i) => {
    const x = 90 + (i % 2) * 465, y = 230 + Math.floor(i / 2) * 465;
    g.fillStyle = '#f3b533'; g.fillRect(x, y, 435, 435);
    g.fillStyle = '#1b2748'; g.font = font(190); g.fillText('?', x + 217, y + 250);
    g.font = font(52); g.fillText(s.label, x + 217, y + 370);
  });
  const qr = new Image();
  qr.src = `/api/qr/${code}`;
  await qr.decode();
  g.drawImage(qr, 90, 1190, 210, 210);
  g.fillStyle = '#fbf3e2'; g.textAlign = 'left'; g.font = font(52);
  g.fillText('Scan and guess', 340, 1280);
  g.font = font(34); g.fillText(`${location.host}/g/${code}`, 340, 1340, 680);
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

async function mine() {
  window.scrollTo(0, 0);
  const saved = store.get('lg-card');
  const card = await api(`/api/cards/${saved.code}/owner`, null, { 'x-owner-key': saved.key });
  const link = `${location.origin}/g/${card.code}`;
  const best = card.guesses.length ? Math.max(...card.guesses.map((g) => g.got)) : null;
  screen(`<h1>${esc(card.title)}</h1><p>That is your card. Your friends only see four question marks.</p>
    <div class="grid">${card.picks.map((o, i) => `<div class="cell">${picture(i, o)}</div>`).join('')}</div>
    <div class="stack"><button class="button" id="send">Send it to friends</button><button class="button quiet" id="save">Save the covered picture</button></div>
    <p class="problem" id="problem"></p>
    <h2>${card.guesses.length ? `${card.guesses.length} ${card.guesses.length === 1 ? 'guess' : 'guesses'} so far, best ${best} of 4` : 'No guesses yet'}</h2>
    ${card.guesses.length
      ? `<ul class="list">${card.guesses.map((g, i) => `<li><span>Friend ${card.guesses.length - i}</span><b>${g.got} of 4 (${g.points} points)</b></li>`).join('')}</ul>`
      : '<p>Send the card, then come back here to see who got what.</p>'}
    <div class="stack"><button class="button text" id="refresh">Check for new guesses</button><button class="button text" id="again">Make a new card</button></div>`);
  const say = (t) => { app.querySelector('#problem').textContent = t; };
  on('#send', async () => {
    const data = { title: 'Life Grid', text: 'Home, ride, food, day off. Can you guess my four?', url: link };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(`${data.text} ${link}`); say('Link copied. Paste it to a friend.'); }
      track(card.code, 'share');
    } catch (e) { if (e.name !== 'AbortError') say(link); }
  });
  on('#save', async () => {
    try {
      const file = new File([await cardPicture(card.code)], 'life-grid.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      track(card.code, 'share');
    } catch (e) { if (e.name !== 'AbortError') say('Could not make the picture. Send the link instead.'); }
  });
  on('#refresh', mine);
  on('#again', () => { history.pushState(null, '', '/'); make(); });
}

function reveal(code, result) {
  window.scrollTo(0, 0);
  const verdict = ['A total mystery', 'You have met, at least', 'Half way there', 'You pay attention', 'You know them inside out'][result.got];
  screen(`<p class="score">${result.got} of 4</p><h1>${verdict}</h1><p>${result.points} points. Their card is called ${esc(result.title)}.</p>
    <div class="grid">${result.squares.map((s, i) => `<div class="cell flip" style="animation-delay:${i * 0.18}s">${picture(i, s.pick,
      `<span class="mark ${s.hit ? 'hit' : 'miss'}">${s.hit ? (s.rare ? 'Rare hit +5' : 'Hit') : 'Missed'}</span>`)}</div>`).join('')}</div>
    ${result.squares.some((s) => !s.hit) ? `<p class="note">You guessed ${result.squares.map((s, i) => (s.hit ? null : `${esc(slots[i].options[s.guess])} for ${esc(slots[i].label.toLowerCase())}`)).filter(Boolean).join(', ')}.</p>` : ''}
    <div class="stack"><button class="button" id="own">Make my own four</button><button class="button quiet" id="tell">Tell them my score</button></div><p class="problem" id="problem"></p>`);
  on('#own', () => { history.pushState(null, '', '/'); make(code); });
  on('#tell', async () => {
    const text = `I got ${result.got} of 4 on your card (${result.points} points).`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); app.querySelector('#problem').textContent = 'Copied. Paste it back to them.'; }
    } catch { /* closed the share sheet */ }
  });
}

async function guess(code) {
  await api(`/api/cards/${code}`);
  const done = store.get(`lg-guess-${code}`);
  if (done) return reveal(code, done);
  track(code, 'open');
  chooser({
    heading: 'Can you guess their four?',
    sub: 'One try. Tap a square, then pick what you think is under it.',
    ask: (s) => `Their ${s.label.toLowerCase()} is`,
    doneLabel: 'Lift the flaps',
    done: async (picks) => {
      const result = await api(`/api/cards/${code}/guess`, { guess: picks, player });
      store.set(`lg-guess-${code}`, result);
      reveal(code, result);
    },
  });
}

async function start() {
  const code = location.pathname.match(/^\/g\/([a-z2-9]{8})$/)?.[1];
  const saved = store.get('lg-card');
  try {
    if (!slots.length) slots = await api('/api/slots');
    if (code && saved?.code !== code) await guess(code);
    else if (saved) await mine();
    else make();
  } catch (e) {
    screen(`<h1>${e.status === 404 ? 'That card is gone' : 'Something went wrong'}</h1><p>${esc(message(e))}</p>
      <div class="stack"><button class="button" id="own">Make my own four</button></div>`);
    // A card that expired should not keep trapping its owner.
    if (e.status === 404 && saved && (!code || saved.code === code)) localStorage.removeItem('lg-card');
    on('#own', () => { history.pushState(null, '', '/'); make(); });
  }
}
window.addEventListener('popstate', start);
start();
