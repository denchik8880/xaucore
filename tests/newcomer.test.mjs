// WHOEVER HAS JUST SIGNED UP (2026-12-31, the owner before the first version for the subscribers: «новичка пофиксить нужно и удалите везде
// слово debug»). The game opens on 1 January 2027 at the device's midnight, in Kyiv the very second a trading day ends (New York's 17:00):
// the first thing a new person saw was that day's sum, «DAY 22 · O … STRONG BULL». And the console carried the developers' word on five
// languages. The engine is the page's own, in a closure, as in game-calendar.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const section = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a + start.length); assert.ok(a >= 0 && b > a, `source section exists: ${start}`); return html.slice(a, b); };
const CORE = section('const LANGS =', '/* =========================================================================\n   UI') + section('function forceRollover(){', '\n}\n') + '\n}\n';
const HOUR = 3600000, DAY = 24 * HOUR;

function engine(zone, seed = 5) {
  process.env.TZ = zone;
  let x = (seed * 2654435761) >>> 0;
  const math = Object.create(Math); math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const clock = { now: Date.UTC(2026, 11, 31, 18, 0) }, toasts = [];
  class FD extends Date { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const ctx = vm.createContext({
    Math: math, Date: FD, console, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {}, hidden: false }, toast: (k, m) => toasts.push(m), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet() {}, xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false,
    performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: () => 0, clearInterval() {}, fetch() { throw new Error('no network'); },
    crypto: { getRandomValues: a => { a[0] = 0x5eed5eed + seed; return a; } }, isOwnerHere: () => false, lgNewOn: () => true,
  });
  vm.runInContext(CORE.replace('function crowdNew(t){', 'function crowdNew(t){ return null;') + `
    var _loopRunning = true; save = () => {}; saveNow = () => {}; histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, DEFAULTS, seedMarket, engineFrame, forceRollover, dayEnd, startNewDay, CAL_START, lang(v){ LANG = v; } };`, ctx);
  const E = Object.assign(ctx.E, { toasts, clock });
  E.S = E.DEFAULTS(); E.seedMarket(); E.lang('ru');
  // the month before is played, the day it leaves off in began at the last 17:00 of New York before the opening; the person is let in at the device's midnight
  const S = E.S; delete S.genTo; S.simClock = E.CAL_START - 24 * HOUR; S.daySeq = 21; E.startNewDay(S.price.mid);
  S.simClock = E.CAL_START - 60000; const end = E.dayEnd(); if (end < E.CAL_START) { S.simClock = end; E.startNewDay(S.price.mid); }
  S.simClock = E.CAL_START + 100;
  // the frames of the live market while its clock goes on to t (no news: a release holds the day's end till it is over)
  E.until = t => { for (let n = 0; S.simClock < t; n++) { assert.ok(n < 20000); S.events = []; clock.now += 60; S.simClock = Math.min(t, S.simClock + 5 * 60000); E.engineFrame(); } };
  return E;
}
const sum = m => /^ДЕНЬ \d+ · O /.test(m);

test('a new person is not met by the sum of the day that ended as the game opened; their first whole day is summed up as ever', () => {
  for (const [zone, first] of [['Europe/Kiev', 0], ['Europe/Moscow', 1], ['Asia/Kolkata', 3.5]]) {
    const E = engine(zone), S = E.S, seq = S.daySeq;
    assert.ok(Math.abs(E.dayEnd() - E.CAL_START - first * HOUR) < 1000, `${zone}: the day under way ends ${first} h after the opening`);
    E.until(E.CAL_START + first * HOUR + 10 * 60000);
    assert.equal(S.daySeq, seq + 1, `${zone}: the day is over all the same`); assert.equal(S.dayLog[0].index, seq, 'and in the log of days');
    assert.deepEqual(E.toasts.filter(sum), [], `${zone}: not a word of it`);
    const next = E.dayEnd(); assert.ok(next - E.CAL_START > DAY / 2);
    E.until(next + 10 * 60000);
    assert.equal(E.toasts.filter(sum).length, 1, `${zone}: the first day lived here is summed up`); assert.ok(E.toasts.find(sum).startsWith(`ДЕНЬ ${seq + 1} · `));
  }
});

test('where the first day is lived for its greater part it is summed up; one ended by hand always is', () => {
  const E = engine('America/New_York');
  assert.ok(Math.abs(E.dayEnd() - E.CAL_START - (17 + 48) * HOUR) < 1000, '17 hours of the Friday, and the weekend that goes by at once');
  E.until(E.dayEnd() + 10 * 60000); assert.equal(E.toasts.filter(sum).length, 1);
  const K = engine('Europe/Kiev'); K.until(K.CAL_START + 60000 * 5); K.toasts.length = 0;
  K.forceRollover(); assert.equal(K.toasts.filter(sum).length, 1, '«Форсировать смену дня / своп» answers the one who pressed it');
});

test('the developers\' word is nowhere in the page, in no language; what it named has a name of its own', () => {
  assert.doesNotMatch(html, /debug|d[ée]bog|hata ay[ıi]klama|отладк|налагодж|дебаг/i);
  const I18N = new Function(section('const I18N =', '\n};\n') + '\n};\nreturn I18N;')();
  assert.deepEqual(I18N['Консоль'], ['Console', 'Консоль', 'Console', 'Konsol']);
  assert.deepEqual(I18N['Подробнее'], ['Details', 'Докладніше', 'Détails', 'Ayrıntılar']);
  assert.equal(html.split('data-act="gotoconsole"').length, 3, 'two ways to it: «Настройки» and the card «Торговый день»');
  assert.match(html, /data-act="gotoconsole"[^>]*>\$\{L\("Подробнее"\)\}<\/button>/); assert.match(html, /data-act="gotoconsole">\$\{pfIc\("term", "#30b0c7"\)\}<span class="pf-t">\$\{L\("Консоль"\)\}/);
  assert.match(section('function screenConsole(){', '\n}\n'), /return appbar\(L\("Консоль"\),\{back:true\}\)/);
});

test('every screen has its tab, and a saved state that points at a screen of another name opens «Рынки», not an empty page', () => {
  const body = section('function render(){', '  const navHtml = bottomNav();');
  const routes = [...body.matchAll(/\bt === "(\w+)"/g)].map(m => m[1]), icons = new Function(section('const NAV_ICONS = [', '\n];\n') + '\n];\nreturn NAV_ICONS;')();
  assert.deepEqual([...new Set(routes)].sort(), icons.flatMap(x => x[3]).sort(), 'the lists of the tabs are the screens there are');
  const guard = /^  if\(!NAV_ICONS\.some\(.*$/m.exec(body)[0], S = { ui: {} }, go = new Function('S', 'NAV_ICONS', guard + '\nreturn S.ui.tab;');
  for (const t of routes) { S.ui.tab = t; assert.equal(go(S, icons), t); }
  for (const t of ['de' + 'bug', 'gone', undefined]) { S.ui.tab = t; assert.equal(go(S, icons), 'markets'); }
  const at = new Function(section('function navIndexOf(t){', '\n') + '\nreturn navIndexOf;')();
  for (const [i, x] of icons.entries()) for (const t of x[3]) assert.equal(at(t), i, t);
});
