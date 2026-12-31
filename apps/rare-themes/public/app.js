import { ROUNDS, buildTheme, findAnswer, points, tile, pct, calibration, dayKey, dailyPrompts, encodeChallenge, decodeChallenge, pairRound, pairScore } from './core.js';
import pair from './themes/pair.js';
import lunar from './themes/lunar.js';
import emoji from './themes/emoji.js';
import longshot from './themes/longshot.js';

const RAW = { pair, lunar, emoji, longshot };
const ANSWER_MS = 25000;
const app = document.querySelector('#app');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// The first label of the host picks the theme (pair.fandom-trivia.com -> pair); ?t= works locally.
const label = location.hostname.split('.')[0];
const pickId = window.RARE_THEME || new URLSearchParams(location.search).get('t') || label; // RARE_THEME: preview pages
const raw = RAW[pickId];
if (!raw) { chooser(); } else { start(buildTheme(raw)); }

function chooser() {
  document.title = 'Rare answer games';
  app.innerHTML = `<h1>Rare answer games</h1><p>Pick one to try. On its own subdomain each one opens directly.</p>
    <div class="stack">${Object.values(RAW).map((t) => `<a class="button" href="?t=${t.id}">${t.emojiMark} ${esc(t.name)}</a>`).join('')}</div>`;
}

function start(theme) {
  const root = document.documentElement.style;
  root.setProperty('--accent', theme.accent); root.setProperty('--accent2', theme.accent2); root.setProperty('--bg', theme.bg);
  let lang = theme.bilingual ? (store.get('rare-lang') || (navigator.language?.startsWith('zh') ? 'zh' : 'en')) : 'en';
  const t = (en, zh) => (lang === 'zh' && zh ? zh : en);
  const nameOf = (a) => (a ? (lang === 'zh' && a.zh ? a.zh : a.name) : t('no answer', '没答'));
  const brand = document.querySelector('.brand');
  const setHead = () => {
    brand.textContent = `${theme.emojiMark} ${t(theme.name, theme.nameZh)}`;
    document.title = t(theme.title, theme.titleZh);
    document.documentElement.lang = lang === 'zh' ? 'zh' : 'en';
    document.querySelector('#foot-note').textContent = t('Shares are our estimates until enough people play. Your answers stay on this device.', '比例是我们的估计，玩的人多了会换成真实数据。答案只存在你的设备上。');
  };
  const toggle = document.querySelector('#lang');
  if (theme.bilingual) {
    toggle.hidden = false;
    toggle.addEventListener('click', () => { lang = lang === 'zh' ? 'en' : 'zh'; store.set('rare-lang', lang); setHead(); render(); });
  }
  setHead();

  const today = dayKey();
  const challenge = theme.mode === 'pair' ? decodeChallenge(decodeURIComponent(location.hash.replace(/^#c=/, ''))) : null;
  const validChallenge = challenge && challenge.ids.every((i, n) => theme.prompts[i] && (challenge.picks[n] == null || theme.prompts[i].answers[challenge.picks[n]]));
  const day = validChallenge ? challenge.day : today;
  const ids = validChallenge ? challenge.ids : dailyPrompts(theme, day, ROUNDS);
  const saveKey = `rare-${theme.id}-${day}${validChallenge ? `-vs-${location.hash.slice(3, 60)}` : ''}`;
  let state = store.get(saveKey) || { round: 0, picks: [], guesses: [], done: false };
  let render = intro;
  let clock = null;

  const save = () => store.set(saveKey, state);
  const screen = (html) => { app.innerHTML = html; window.scrollTo(0, 0); };
  const promptAt = (i) => theme.prompts[ids[i]];
  const answerAt = (i) => (state.picks[i] == null ? null : promptAt(i).answers[state.picks[i]]);

  function intro() {
    render = intro;
    if (state.done) return result();
    const from = validChallenge ? (challenge.name || t('Someone', '有人')) : '';
    screen(`
      ${validChallenge ? `<p class="kicker">${esc(from)} ${t('sent you a Rare Pair', '给你发了一局')}</p><h1>${t('Can you match their rare answers?', '你能和 TA 答到同一个冷门吗？')}</h1>` : `<h1>${esc(t(theme.title, theme.titleZh))}</h1>`}
      <p>${esc(t(theme.tagline, theme.taglineZh))}</p>
      <ul class="rules">
        <li>${t(`${ids.length} prompts, 25 seconds each.`, `${ids.length} 道题，每题 25 秒。`)}</li>
        <li>${theme.input === 'emoji' ? 'Tap one emoji per prompt.' : t('Type a real answer. Made-up ones are not on our list.', '写一个真实的答案，编的不算。')}</li>
        <li>${theme.mode === 'guess' ? 'Then guess what share of players said the same. Close guesses earn a bonus.' : theme.mode === 'pair' ? (validChallenge ? 'You see their answers only at the end.' : 'At the end you get a link to send to one person.') : t('The fewer people who would say it, the more points.', '越少人会这么答，分越高。')}</li>
      </ul>
      <button id="go">${state.round ? t('Keep going', '继续') : t('Play', '开始')}</button>
      <p class="muted">${t('New prompts every day.', '每天换题。')}</p>`);
    app.querySelector('#go').addEventListener('click', ask);
  }

  function ask() {
    render = ask;
    if (state.round >= ids.length) { state.done = true; save(); return result(); }
    const q = promptAt(state.round);
    const started = state.startedAt && state.startedRound === state.round ? state.startedAt : Date.now();
    state.startedAt = started; state.startedRound = state.round; save();
    screen(`
      <div class="timer"><span>${state.round + 1} / ${ids.length}</span><span id="secs"></span></div>
      <div class="clock"><i id="bar"></i></div>
      <h2>${esc(t(q.prompt, q.promptZh))}</h2>
      ${theme.input === 'emoji'
        ? `<div class="grid" role="group" aria-label="Pick one emoji">${theme.set.map((e) => `<button class="em" data-e="${esc(e)}" aria-label="${esc(e)}">${esc(e)}</button>`).join('')}</div>`
        : `<form id="f" class="stack"><input type="text" id="a" autocomplete="off" autocapitalize="off" maxlength="60" placeholder="${t('Your answer', '你的答案')}" aria-label="${t('Your answer', '你的答案')}"><button>${t('Lock it in', '就它了')}</button></form>`}
      <p class="problem" id="problem"></p>
      <button class="quiet" id="skip">${t('Skip', '跳过')}</button>`);
    const submit = (text) => {
      const hit = findAnswer(q, text);
      if (!hit) { app.querySelector('#problem').textContent = theme.input === 'emoji' ? `${text} doesn't fit this one. Try another.` : t('Not on our list. Try another real answer.', '不在我们的列表里，换一个真实的答案。'); return; }
      lock(hit.id);
    };
    if (theme.input === 'emoji') app.querySelectorAll('.em').forEach((b) => b.addEventListener('click', () => submit(b.dataset.e)));
    else {
      const input = app.querySelector('#a');
      input.focus();
      app.querySelector('#f').addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim()) submit(input.value); });
    }
    app.querySelector('#skip').addEventListener('click', () => lock(null));
    tick(started);
  }

  function tick(started) {
    clearTimeout(clock);
    const left = Math.max(0, started + ANSWER_MS - Date.now());
    const bar = document.querySelector('#bar');
    if (!bar) return;
    bar.style.width = `${(left / ANSWER_MS) * 100}%`;
    document.querySelector('#secs').textContent = `${Math.ceil(left / 1000)}s`;
    if (left <= 0) return lock(null);
    clock = setTimeout(() => tick(started), 250);
  }

  function lock(id) {
    clearTimeout(clock);
    state.picks[state.round] = id; save();
    if (theme.mode === 'guess' && id != null) return guess();
    if (theme.mode === 'pair') { state.round++; save(); return ask(); } // no reveal mid-game: the match is the payoff
    reveal();
  }

  function guess() {
    render = guess;
    const a = answerAt(state.round);
    screen(`
      <p class="kicker">${state.round + 1} / ${ids.length}</p>
      <h2>${t('What share of players said', '你猜多少人也答了')} “${esc(nameOf(a))}”?</h2>
      <p class="big" id="gv"></p>
      <input type="range" id="g" min="0" max="100" value="50" aria-label="Your guess">
      <div class="timer"><span>0.1%</span><span>50%</span></div>
      <button id="ok">${t('Guess', '猜')}</button>`);
    const g = app.querySelector('#g');
    const val = () => 0.001 * Math.pow(500, g.value / 100); // log scale 0.1% .. 50%
    const show = () => { app.querySelector('#gv').textContent = pct(val()); };
    g.addEventListener('input', show); show();
    app.querySelector('#ok').addEventListener('click', () => { state.guesses[state.round] = val(); save(); reveal(); });
  }

  function reveal() {
    render = reveal;
    const q = promptAt(state.round);
    const a = answerAt(state.round);
    const g = state.guesses[state.round];
    const pts = a ? points(a.share) : 0;
    const bonus = a && g ? calibration(g, a.share) : 0;
    const common = q.answers.slice(0, 3).map(nameOf).join(', ');
    const tail = q.answers.slice(-60);
    const rare = [tail[7], tail[31], tail[53]].filter(Boolean).map(nameOf).join(', ');
    screen(`
      <p class="kicker">${state.round + 1} / ${ids.length} · ${esc(t(q.short, q.shortZh))}</p>
      <div class="answer">${a ? `<span class="tile">${tile(a.share)}</span><strong>${esc(nameOf(a))}</strong><small>${t('about', '约')} ${pct(a.share)} ${t('of players', '的人')}</small>` : `<strong>${t('No answer', '没答')}</strong>`}</div>
      <p class="score">+${pts + bonus}</p>
      ${theme.mode === 'guess' && a ? `<p class="center muted">${t('Rarity', '冷门')} ${pts} · ${t('your guess', '你猜')} ${pct(g)} → +${bonus}</p>` : ''}
      <div class="card"><small>${t('Most people said', '大多数人说')}</small>${esc(common)}</div>
      <div class="card"><small>${t('Rare ones that also count', '也算数的冷门答案')}</small>${esc(rare)}</div>
      <button id="next">${state.round + 1 >= ids.length ? t('See my score', '看总分') : t('Next', '下一题')}</button>`);
    app.querySelector('#next').addEventListener('click', () => { state.round++; save(); ask(); });
  }

  function totals() {
    return ids.map((_, i) => {
      const a = answerAt(i);
      const g = state.guesses[i];
      return a ? points(a.share) + (theme.mode === 'guess' && g ? calibration(g, a.share) : 0) : 0;
    });
  }

  async function share(text, button) {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); button.textContent = t('Copied', '已复制'); }
    } catch { /* cancelled */ }
  }

  function streak() {
    const s = store.get(`rare-${theme.id}-streak`) || { last: '', n: 0 };
    if (s.last === day || validChallenge) return s.n;
    const y = new Date(); y.setDate(y.getDate() - 1);
    const next = { last: day, n: s.last === dayKey(y) ? s.n + 1 : 1 };
    store.set(`rare-${theme.id}-streak`, next);
    return next.n;
  }

  function result() {
    render = result;
    clearTimeout(clock);
    if (theme.mode === 'pair') return validChallenge ? pairResult() : pairSend();
    const scores = totals();
    const total = scores.reduce((x, y) => x + y, 0);
    const max = ids.length * (theme.mode === 'guess' ? 150 : 100);
    const tiles = ids.map((_, i) => tile(answerAt(i)?.share)).join('');
    const n = streak();
    const text = `${theme.emojiMark} ${t(theme.name, theme.nameZh)} ${day.slice(4, 6)}/${day.slice(6)}\n${tiles} ${total}/${max}\n${location.origin}`;
    screen(`
      <p class="kicker">${t('Today', '今天')} · ${t('streak', '连续')} ${n}</p>
      <p class="score big-score">${total}</p>
      <p class="center muted">${t('out of', '满分')} ${max}</p>
      <p class="tiles">${tiles}</p>
      <table>${ids.map((_, i) => `<tr><td>${esc(t(promptAt(i).short, promptAt(i).shortZh))}</td><td>${esc(nameOf(answerAt(i)))}</td><td>${answerAt(i) ? pct(answerAt(i).share) : '–'}</td><td>+${scores[i]}</td></tr>`).join('')}</table>
      <button id="share">${t('Share my score', '分享成绩')}</button>
      <p class="muted center">🟦 ${t('common', '大众')} 🟩 🟨 🟪 ${t('rare', '冷门')} ⬛ ${t('missed', '没答')}</p>`);
    app.querySelector('#share').addEventListener('click', (e) => share(text, e.target));
  }

  function link(name) {
    return `${location.origin}${location.pathname}#c=${encodeChallenge({ day, ids, picks: ids.map((_, i) => state.picks[i] ?? null), name })}`;
  }

  function pairSend() {
    screen(`
      <h1>Your five are locked in.</h1>
      <p>Now send this to one person: a partner, a crush or a best friend. They answer the same five without seeing yours, then you both find out how many rare answers you share.</p>
      <input type="text" id="me" maxlength="20" placeholder="Your first name (optional)" aria-label="Your first name" value="${esc(store.get('rare-pair-name') || '')}">
      <div class="stack" style="margin-top:10px"><button id="send">Send to my person</button></div>
      <details><summary>My answers</summary><table>${ids.map((_, i) => `<tr><td>${esc(promptAt(i).short)}</td><td>${esc(nameOf(answerAt(i)))}</td></tr>`).join('')}</table></details>`);
    app.querySelector('#send').addEventListener('click', (e) => {
      const me = app.querySelector('#me').value;
      store.set('rare-pair-name', me);
      share(`💞 Can you match my rare answers? Five questions, 2 minutes.\n${link(me)}`, e.target);
    });
  }

  function pairResult() {
    const theirs = (i) => (challenge.picks[i] == null ? null : promptAt(i).answers[challenge.picks[i]]);
    const rounds = ids.map((_, i) => pairRound(answerAt(i), theirs(i)));
    const score = pairScore(rounds);
    const who = esc(challenge.name || 'They');
    const matches = ids.map((_, i) => i).filter((i) => answerAt(i) && theirs(i) && answerAt(i).id === theirs(i).id).sort((x, y) => answerAt(x).share - answerAt(y).share);
    const best = matches[0];
    const tiles = rounds.map((r) => (r >= 70 ? '💞' : r >= 40 ? '💗' : r >= 15 ? '🤍' : '🖤')).join('');
    const text = `💞 Rare Pair with ${challenge.name || 'my person'}: ${score}%\n${tiles}\n${location.origin}`;
    screen(`
      <p class="kicker">You and ${who}</p>
      <p class="score big-score">${score}%</p>
      <p class="center">${best != null ? `You both said <b>${esc(nameOf(answerAt(best)))}</b> for ${esc(promptAt(best).short)}. About ${pct(answerAt(best).share)} of players pick that.` : 'No shared answers this time. The rare ones you each gave are below.'}</p>
      <p class="tiles">${tiles}</p>
      <table><tr><td></td><td><b>You</b></td><td><b>${who}</b></td></tr>${ids.map((_, i) => `<tr><td>${esc(promptAt(i).short)}</td><td>${esc(nameOf(answerAt(i)))}</td><td>${esc(nameOf(theirs(i)))}</td></tr>`).join('')}</table>
      <div class="stack" style="margin-top:14px"><button id="share">Share our score</button><button class="quiet" id="back">Send my answers back</button></div>`);
    app.querySelector('#share').addEventListener('click', (e) => share(text, e.target));
    app.querySelector('#back').addEventListener('click', (e) => share(`💞 My turn. Can you match my rare answers?\n${link(store.get('rare-pair-name') || '')}`, e.target));
  }

  window.addEventListener('hashchange', () => location.reload());
  render();
}
