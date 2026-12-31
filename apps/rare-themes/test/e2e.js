// Plays every theme in a simulated browser (jsdom): npm install, then npm run e2e.
import { open, text, click, promptFor, answer, themes, errors, clipboard } from './harness.js';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

// chooser on an unknown host
{ const { d } = await open('https://www.fandom-trivia.com/'); ok(d.querySelectorAll('a.button').length === 4, 'chooser lists 4 games'); }

// daily text themes, longshot with guesses
for (const id of ['longshot', 'lunar']) {
  const { d, w } = await open(`https://${id}.fandom-trivia.com/`);
  ok(text(d, '.brand').includes(themes[id].name), `${id}: brand from host`);
  click(d, '#go');
  for (let i = 0; i < 5; i++) {
    const q = promptFor(id, d);
    ok(!!q, `${id} round ${i + 1}: prompt found`);
    answer(d, 'qwerty nonsense');
    if (i === 0) ok(/Not on our list/.test(text(d, '#problem')), `${id}: made-up answer refused`);
    const pick = i === 2 ? q.answers.at(-1) : q.answers[i * 5];
    answer(d, i === 1 && pick.aliases[0] ? pick.aliases[0] : pick.name);
    if (id === 'longshot') { ok(!!d.querySelector('#g'), `${id}: guess slider shown`); d.querySelector('#g').value = '40'; click(d, '#ok'); }
    ok(!!d.querySelector('#next'), `${id} round ${i + 1}: reveal shown (${text(d, '.answer')})`);
    if (i === 0) console.log('   reveal:', text(d, 'main').slice(0, 220));
    click(d, '#next');
  }
  console.log('   result:', text(d, 'main').slice(0, 260));
  ok(/\d/.test(text(d, '.big-score')), `${id}: total shown`);
  click(d, '#share'); await new Promise((r) => setTimeout(r, 10));
  console.log('   share text:', JSON.stringify(clipboard()));
  w.close();
}

// lunar in Chinese, answering in Chinese
{
  const { d, w } = await open('https://lunar.fandom-trivia.com/', { 'rare-lang': '"zh"' });
  click(d, '#go');
  const q = promptFor('lunar', d, 'zh');
  ok(!!q, 'lunar zh: prompt in Chinese');
  answer(d, q.answers[3].zh);
  ok(text(d, '.answer').includes(q.answers[3].zh), `lunar zh: Chinese answer accepted (${text(d, '.answer')})`);
  w.close();
}

// emoji: tap buttons
{
  const { d, w } = await open('https://emoji.fandom-trivia.com/');
  click(d, '#go');
  ok(d.querySelectorAll('.em').length > 200, `emoji: picker has ${d.querySelectorAll('.em').length}`);
  for (let i = 0; i < 5; i++) {
    const q = promptFor('emoji', d);
    if (i === 0) { d.querySelector('.em[data-e="🎂"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true })); ok(/doesn't fit/.test(text(d, '#problem')), `emoji: unfitting emoji refused (${text(d, '#problem')})`); }
    const want = i === 0 ? q.answers[0].name : q.answers.at(-i).name;
    [...d.querySelectorAll('.em')].find((b) => b.dataset.e === want).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    ok(!!d.querySelector('#next'), `emoji round ${i + 1}: ${text(d, '.answer')}`);
    click(d, '#next');
  }
  click(d, '#share'); await new Promise((r) => setTimeout(r, 10));
  console.log('   share text:', JSON.stringify(clipboard()));
  w.close();
}

// pair: A plays, sends link, B opens it and plays
let link = '';
const aAnswers = [];
{
  const { d, w } = await open('https://pair.fandom-trivia.com/');
  click(d, '#go');
  for (let i = 0; i < 5; i++) {
    const q = promptFor('pair', d);
    const pick = q.answers[i === 0 ? 40 : i === 1 ? 2 : 10 + i];
    aAnswers.push([q.id, pick]);
    answer(d, pick.name);
  }
  ok(/locked in/.test(text(d, 'h1')), 'pair A: send screen');
  d.querySelector('#me').value = 'Alex<script>';
  click(d, '#send'); await new Promise((r) => setTimeout(r, 10));
  link = clipboard().split('\n')[1];
  console.log('   link:', link);
  ok(link.startsWith('https://pair.fandom-trivia.com/#c='), 'pair A: link made');
  w.close();
}
{
  const { d, w } = await open(link);
  ok(/Alex/.test(text(d, '.kicker')) && !d.querySelector('main script, main b script'), `pair B: intro names sender safely (${text(d, '.kicker')})`);
  click(d, '#go');
  for (let i = 0; i < 5; i++) {
    const q = promptFor('pair', d);
    const [qid, pick] = aAnswers[i];
    ok(q.id === qid, `pair B round ${i + 1}: same prompt as A`);
    answer(d, i < 2 ? pick.name : q.answers[0].name); // match the first two (one rare, one common)
  }
  console.log('   pair result:', text(d, 'main').slice(0, 400));
  ok(/%/.test(text(d, '.big-score')), 'pair B: pair score shown');
  click(d, '#back'); await new Promise((r) => setTimeout(r, 10));
  ok(/#c=/.test(clipboard()), 'pair B: send-back link made');
  w.close();
}

// timer: an unanswered round runs out
{
  const { d, w } = await open('https://longshot.fandom-trivia.com/', { 'rare-longshot-x': '1' });
  click(d, '#go');
  const key = Object.keys(w.localStorage).find((k) => k.startsWith('rare-longshot-2'));
  const st = JSON.parse(w.localStorage.getItem(key));
  ok(st.startedAt > 0, 'timer start saved (refresh keeps the clock)');
  w.close();
}
ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
