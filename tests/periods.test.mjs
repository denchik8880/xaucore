// THE OTHER PERIODS (user 2026-12-23, the original's «Период» sheet: «в нас так же надо»): longer bars, Heikin-Ashi, tick, Renko
// and range charts, all made from the seven timeframes the market keeps - in memory, never stored.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const T0 = Date.UTC(2027, 0, 4) / 1000;                              // Monday

function env(bars = {}) {
  const more = [];
  const c = { GOLD: 'XAUUSD', TF: { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 }, S: { hist: { gen: 'g1' }, ui: {} },
    L: s => s, insPip: () => .01, histMore: (tf, sym) => more.push([tf, sym]), bars, chartData: (tf, sym) => c.bars[tf] || [], Math, Map, Number, Object, console };
  vm.createContext(c);
  vm.runInContext(sec('function candlesOf(sym, tf){', '// the instruments\' bars past INS_CAP')
    + '\nObject.assign(this, { candlesOf, perOf, perOk, perBase, perSec, perEven, perLabel, perStart, perEnd, perData, perTicks, barsMore, tkNote, PER_LIST, PER_FAV, PER_WANT, cacheOf: k => _perC.get(k) });', c);
  return Object.assign(c, { more });
}
// a walk of n bars of sec seconds from t
function walk(n, sec, t = T0, seed = 7, px = 4500, vol = 3) {
  let x = seed; const r = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }, out = []; let p = px;
  for (let i = 0; i < n; i++) { const o = p, c = +(o + (r() - .5) * 2 * vol).toFixed(2), h = +(Math.max(o, c) + r() * vol * .6).toFixed(2), l = +(Math.min(o, c) - r() * vol * .6).toFixed(2); out.push({ t: t + i * sec, o, h, l, c, v: 10 + i % 5 }); p = c; }
  return out;
}
const plain = a => JSON.parse(JSON.stringify(a)).map(({ t, o, h, l, c, v }) => [t, o, h, l, c, Math.round(v * 1e6) / 1e6]);

test('the original\'s lists: every period in them is known, named its way, and rests on a kept timeframe', () => {
  const E = env(), all = Object.values(E.PER_LIST).flat();
  assert.equal(all.length, 26 + 28 + 26 + 26 + 16); assert.equal(new Set(all).size, all.length);
  for (const id of all.concat(E.PER_FAV)) { assert.ok(E.perOk(id), id); assert.ok(E.TF[E.perBase(id)], id); }
  assert.deepEqual([...E.PER_FAV].map(E.perLabel), ['м#', 'м#', 'м#', 'м#', 'ч#', 'Д#', 'Hм#', 't1', 't1000', 'Re1', 'Re10', 'Ra50'].map((s, i) => s.replace('#', [1, 5, 10, 15, 1, 1, 1][i])));
  assert.deepEqual(['W1', 'MN1', 'HA_MN1', 'H12'].map(E.perLabel), ['Нед1', 'Мес1', 'HМес1', 'ч12']);
  for (const id of ['M11', 'HA_', 'HA_X', 'T0', 'RE', 'RA-5', '', null, undefined, '__proto__', 'constructor']) assert.equal(E.perOk(id), false, String(id));
  assert.equal(E.perBase('M5'), 'M5'); assert.equal(E.perSec('HA_H4'), 14400); assert.equal(E.perEven('T5'), false); assert.equal(E.perEven('HA_M7'), true);
});

test('longer bars begin where a clock and a calendar have them: a day at midnight, a week on Monday, a month on the 1st', () => {
  const E = env(), P = E.perOf, at = (y, m, d, h = 0, i = 0) => Date.UTC(y, m, d, h, i) / 1000;
  assert.equal(E.perStart(P('M7'), at(2027, 0, 5, 23, 59)), at(2027, 0, 5) + 205 * 420, 'the day\'s last bar of 7 minutes');
  assert.equal(E.perEnd('M7', at(2027, 0, 5) + 205 * 420), at(2027, 0, 6), '…is a short one');
  assert.equal(E.perStart(P('W1'), at(2027, 0, 10, 22)), at(2027, 0, 4)); assert.equal(E.perStart(P('W1'), at(2027, 0, 11)), at(2027, 0, 11));
  assert.equal(E.perStart(P('MN1'), at(2027, 1, 28, 23)), at(2027, 1, 1)); assert.equal(E.perEnd('MN1', at(2027, 1, 1)), at(2027, 2, 1));
  assert.equal(E.perEnd('M5', at(2027, 0, 5)), at(2027, 0, 5, 0, 5));
});

test('a joined bar is its bars\' open, high, low, close and volume; the live one follows its source; nothing is built twice', () => {
  const src = walk(1000, 300), E = env({ M5: src }), out = E.candlesOf('XAUUSD', 'M10');
  assert.equal(out.length, 500);
  out.forEach((b, i) => { const [x, y] = [src[2 * i], src[2 * i + 1]]; assert.deepEqual([b.t, b.o, b.h, b.l, b.c, b.v], [x.t, x.o, Math.max(x.h, y.h), Math.min(x.l, y.l), y.c, x.v + y.v]); });
  assert.equal(E.candlesOf('XAUUSD', 'M10'), out, 'the same array while nothing changes');
  Object.assign(src[999], { c: 9999, h: 9999 }); assert.equal(E.candlesOf('XAUUSD', 'M10').at(-1).h, 9999, 'a tick');
  src.push({ ...src[999], t: src[999].t + 300, o: 9999, c: 9998, h: 9999, l: 9990, v: 1 });
  const b = E.candlesOf('XAUUSD', 'M10'); assert.equal(b.length, 501); assert.deepEqual([b.at(-1).o, b.at(-1).c], [9999, 9998]);
  // older bars read back from the history: the whole of it anew
  const old = walk(200, 300, T0 - 200 * 300, 3); E.bars = { M5: old.concat(src) }; assert.equal(E.candlesOf('XAUUSD', 'M10').length, 601);
  E.S.hist.gen = 'g2'; E.bars = { M5: walk(10, 300) }; assert.equal(E.candlesOf('XAUUSD', 'M10').length, 5, 'another market');
  assert.equal(E.candlesOf('XAUUSD', 'M5'), E.bars.M5, 'a kept timeframe is the market\'s own array');
});

test('Heikin-Ashi by its formula, of a kept timeframe and of a joined one', () => {
  const src = walk(300, 300), E = env({ M5: src }), out = E.candlesOf('XAUUSD', 'HA_M5'); let q = null;
  src.forEach((b, i) => { const c = (b.o + b.h + b.l + b.c) / 4, o = q ? (q.o + q.c) / 2 : (b.o + b.c) / 2; q = { o, c }; assert.ok(Math.abs(out[i].c - c) < 1e-9 && Math.abs(out[i].o - o) < 1e-9 && out[i].h >= Math.max(o, c, b.h) - 1e-9); });
  assert.equal(E.candlesOf('XAUUSD', 'HA_M10').length, 150);
});

test('ticks: a minute\'s path starts at its open, ends at its close, touches its high and low and no more, and is always the same', () => {
  const src = walk(50, 60), E = env({ M1: src });
  for (const b of src) { const t = E.perTicks('XAUUSD', b); assert.equal(t[0], b.o); assert.equal(t.at(-1), b.c); assert.equal(Math.max(...t), b.h); assert.equal(Math.min(...t), b.l); assert.deepEqual([...E.perTicks('XAUUSD', b)], [...t]); }
  // a minute seen live is drawn from its own ticks
  const b = { t: T0, o: 10, h: 13, l: 9, c: 12, v: 3 }; for (const p of [11, 9, 13, 12]) E.tkNote('XAUUSD', T0 + 5, p);
  assert.deepEqual([...E.perTicks('XAUUSD', b)], [10, 11, 9, 13, 12, 12]);
  assert.notDeepEqual([...E.perTicks('XAUUSD', { ...b, h: 14 })].length, 6, 'one seen only in part is not');
});

test('tick, Renko and range bars: so many ticks, bricks of one size, ranges never wider - and live they grow as they would be built anew', () => {
  const src = walk(400, 60, T0, 11), E = env({ M1: src });
  const t100 = E.candlesOf('XAUUSD', 'T100'); t100.slice(1).forEach((b, i) => assert.equal(b.o, t100[i].c, 'chained'));
  assert.ok(t100.length > 300 && t100.length < 600, 'about 115 ticks a minute: ' + t100.length);
  const re = E.candlesOf('XAUUSD', 'RE100').slice(0, -1); assert.ok(re.length > 100);
  re.forEach(b => assert.ok(Math.abs(Math.abs(b.c - b.o) - 1) < 1e-6, 'a brick of 100 pips is $1: ' + (b.c - b.o)));
  re.slice(1).forEach((b, i) => { const a = re[i], up = a.c > a.o, same = (b.c > b.o) === up; assert.ok(Math.abs(b.o - (same ? a.c : a.o)) < 1e-6, 'the next one on from the last, a turn from a brick back'); });
  const ra = E.candlesOf('XAUUSD', 'RA100'); ra.slice(0, -1).forEach(b => assert.ok(Math.abs(b.h - b.l - 1) < 1e-6, 'closed at its range')); assert.ok(ra.at(-1).h - ra.at(-1).l <= 1 + 1e-9);
  // the running numbers go on: the time axis counts by them
  for (const a of [t100, ra]) a.slice(1).forEach((b, i) => assert.equal(b.k, a[i].k + 1));
  // bar by bar and tick by tick is the same chart as all at once
  for (const id of ['T100', 'RE100', 'RA100', 'M7', 'HA_M3']) {
    const G = env({ M1: src.slice(0, 300).map(b => ({ ...b })) }); G.candlesOf('XAUUSD', id); const from = G.cacheOf('XAUUSD|' + id).from || 0;
    for (let i = 300; i < 400; i++) { const b = src[i]; G.bars.M1.push({ ...b, h: Math.max(b.o, (b.o + b.h) / 2), l: b.o, c: b.o }); G.candlesOf('XAUUSD', id); G.bars.M1[i] = { ...b }; G.candlesOf('XAUUSD', id); }
    const H = env({ M1: src.slice(from).map(b => ({ ...b })) }), whole = H.candlesOf('XAUUSD', id), got = G.candlesOf('XAUUSD', id);
    if (id === 'M7' || id === 'HA_M3' || from === (H.cacheOf('XAUUSD|' + id).from || 0)) assert.deepEqual(plain(got.slice(-60)), plain(whole.slice(-60)), id);
  }
});

test('a chart scrolled to a brick chart\'s oldest bar builds more of it, then asks the minutes\' own history', () => {
  const E = env({ M1: walk(3000, 60, T0, 5) }); E.chartDraw = () => { E.drawn = (E.drawn || 0) + 1; };
  const n = E.candlesOf('XAUUSD', 'RE20').length; assert.ok(n >= 300 && E.cacheOf('XAUUSD|RE20').from > 0, 'only the newest at first');
  E.barsMore('RE20', 'XAUUSD'); assert.ok(E.candlesOf('XAUUSD', 'RE20').length > n * 1.4, 'twice as far back'); assert.deepEqual(E.more, []); assert.equal(E.drawn, 1);
  E.candlesOf('XAUUSD', 'T1000'); E.barsMore('T1000', 'XAUUSD'); assert.deepEqual(E.more, [['M1', 'XAUUSD']], 'all the minutes are in it: their history');
  E.candlesOf('XAUUSD', 'M10'); E.barsMore('M10', 'XAUUSD'); E.barsMore('H1', 'XAUUSD'); assert.deepEqual(E.more.slice(1), [['M5', 'XAUUSD'], ['H1', 'XAUUSD']]);
  // a jump of the price past more bricks than a screen holds ends, and goes on from there
  const J = env({ M1: [{ t: T0, o: 10, h: 10, l: 10, c: 10, v: 1 }, { t: T0 + 60, o: 10, h: 9000, l: 10, c: 9000, v: 1 }] }); assert.ok(J.candlesOf('XAUUSD', 'RE1').length < 60000);
});

test('a long press puts a period into ★ and chooses nothing, however long the finger stays; a tap and a scroll are no long press', () => {
  const timers = []; let now = 1000;
  let late = false;
  const c = { setTimeout: (f, ms, ...a) => { timers.push({ f: () => f(...a), at: now + ms }); return timers.length; }, clearTimeout: n => { if (n) timers[n - 1].f = null; }, performance: { now: () => now }, tapTick() {}, Math, Infinity,
    navigator: { scheduling: { isInputPending: () => late } } };
  vm.createContext(c); vm.runInContext(sec('function holdPress(root, sel, held){', 'const PER_STAR = ') + '\nthis.holdPress = holdPress;', c);
  const L = {}, held = [], tile = { id: 'M7' }, root = { addEventListener: (t, f) => (L[t] ||= []).push(f) };
  c.holdPress(root, '[data-per]', b => held.push(b.id));
  const at = t => { now = t; for (const x of timers) if (x.f && x.at <= now) { const f = x.f; x.f = null; f(); } };
  const fire = (t, o = {}) => { const e = { target: { closest: () => tile }, button: 0, clientX: 0, clientY: 0, ok: true, stopPropagation() { this.ok = false; }, preventDefault() {}, ...o }; for (const f of L[t] || []) f(e); return e.ok; };
  for (const [stay, name] of [[700, 'a long press'], [2600, 'a longer one']]) {
    held.length = 0; const t0 = now; fire('pointerdown'); at(t0 + stay); assert.deepEqual(held, ['M7'], name); fire('pointerup');
    assert.equal(fire('click'), false, 'the browser\'s click is no choice'); at(now + 85); assert.equal(fire('click'), false, 'nor the glass row\'s own'); at(now + 2000);
  }
  held.length = 0; fire('pointerdown'); at(now + 120); fire('pointerup'); assert.equal(fire('click'), true, 'a tap chooses'); at(now + 1000); assert.deepEqual(held, []);
  fire('pointerdown'); at(now + 100); fire('pointermove', { clientY: 14 }); at(now + 900); fire('pointercancel'); assert.deepEqual(held, [], 'a scroll');
  // a busy phone: the time is up, but the finger's moves are still waiting to be heard - they say it went
  fire('pointerdown'); late = true; at(now + 500); assert.deepEqual(held, [], 'not decided yet'); late = false; fire('pointermove', { clientX: 30 }); at(now + 500); assert.deepEqual(held, []); fire('pointerup');
  fire('pointerdown'); at(now + 600); fire('pointerup'); assert.deepEqual(held, ['M7']); fire('pointerdown'); at(now + 50); fire('pointerup'); assert.equal(fire('click'), true, 'the very next tap chooses again');
});
