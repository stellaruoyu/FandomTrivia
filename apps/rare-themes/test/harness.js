import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const PUB = new URL('../public', import.meta.url).pathname;
const html = fs.readFileSync(`${PUB}/index.html`, 'utf8').replace(/<script[^>]*><\/script>/, '');
const { buildTheme, findAnswer } = await import(`${PUB}/core.js`);
const themes = {};
for (const n of ['pair', 'lunar', 'emoji', 'longshot']) themes[n] = buildTheme((await import(`${PUB}/themes/${n}.js`)).default);
let n = 0; let clip = '';
const errors = [];
export async function open(url, storage) {
  const dom = new JSDOM(html, { url, pretendToBeVisual: true });
  const w = dom.window;
  if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  w.addEventListener('error', (e) => errors.push(e.message));
  w.scrollTo = () => {};
  for (const k of ['window', 'document', 'location', 'localStorage', 'history', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US', clipboard: { writeText: async (t) => { clip = t; } } }, configurable: true });
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.HTMLElement = w.HTMLElement;
  w.HTMLElement.prototype.focus = () => {};
  await import(`${PUB}/app.js?v=${n++}`);
  return { w, d: w.document, dom };
}
export const text = (d, sel) => (d.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
export const click = (d, sel) => d.querySelector(sel).dispatchEvent(new d.defaultView.MouseEvent('click', { bubbles: true }));
export function promptFor(theme, d, lang = 'en') {
  const h = text(d, 'h2');
  return themes[theme].prompts.find((q) => (lang === 'zh' ? q.promptZh : q.prompt) === h);
}
export function answer(d, value) {
  d.querySelector('#a').value = value;
  d.querySelector('#f').dispatchEvent(new d.defaultView.Event('submit', { bubbles: true, cancelable: true }));
}
export { themes, errors };
export const clipboard = () => clip;
