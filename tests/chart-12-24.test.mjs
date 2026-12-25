// THE CHART, the audit of 2026-12-24 (its numbers in brackets): a chart scrolled back stays where it was put, the charts of ticks, bricks and
// ranges are made of what came, their history is all there, the axes say what is under them, the fingers on it are its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { source, section, engine } from './lib/engine.mjs';

const H = 3600000;
const market = (seed = 5) => { const E = engine({ crowd: false, seed, real: true }), S = E.S; delete S.genTo; S.events = []; return E; };
// a live tick: the clock on by ms, the price by the engine (or by hand), the candles after it
const tick = (E, ms, px) => { const S = E.S; S.simClock += ms; if (px == null) E.ev('priceStep')(ms / 1000); else S.price.mid = px; E.ev('applyPriceDerived(); pushTick(); updateCandles()'); };

test('a tick chart takes one candle a tick: no invented hundred on a minute\'s first tick, none ahead of the clock (24, 115)', () => {
  const E = market(), S = E.S, per = E.ev('perData'); let last = 0, leaps = 0, ahead = 0;
  S.simClock = Math.ceil(S.simClock / 60000) * 60000 - 1;
  for (let i = 0; i < 400; i++) {
    tick(E, 2600); const a = per('T1', 'XAUUSD'); if (last && Math.abs(a.length - last) > 3) leaps++; last = a.length;
    if (a.at(-1).t > S.simClock / 1000 + 1e-6) ahead++;
  }
  assert.ok(leaps <= 1, `the chart leapt ${leaps} times`); assert.equal(ahead, 0, 'no candle in the future');
});

test('EURUSD\'s and Boom\'s tick charts are their own ticks, and a closed candle stays as it is (25)', () => {
  const E = market(6), S = E.S, per = E.ev('perData'); S.simClock = Math.ceil(S.simClock / 60000) * 60000 - 1; for (let i = 0; i < 30; i++) tick(E, 2600);
  for (const sym of ['EURUSD', 'BOOM1000']) {
    let changed = 0, prev = null, n = 0;
    for (let i = 0; i < 120; i++) { tick(E, 2600); const a = per('T1', sym).slice(-60, -1).map(b => [b.k, b.o, b.c].join()); if (prev) { const now = new Map(a.map(x => [x.split(',')[0], x])); for (const x of prev) if (now.has(x.split(',')[0])) { n++; if (now.get(x.split(',')[0]) !== x) changed++; } } prev = a; }
    assert.ok(n > 1000); assert.ok(changed <= 2, `${sym}: ${changed} closed candles of ${n} were drawn again`);
  }
});

test('big bricks and ranges are made of the whole kept history, and what cannot be shown is not asked for (26, 55)', () => {
  const E = market(7), S = E.S, per = E.ev('perData'), more = E.ev('barsMore'); let asked = 0;
  // the history of a month, as the chart has it in memory once it is read
  const t0 = Math.floor(S.simClock / 60000) * 60 - 60 * 24 * 60 * 20, M = []; let p = 4300, z = 1; const r = () => { z = (z * 48271) % 2147483647; return z / 2147483647 - .5; };
  for (let i = 0; i < 60 * 24 * 20; i++) { const o = p; p += r() * 1.6; const h = Math.max(o, p) + .2, l = Math.min(o, p) - .2; M.push({ t: t0 + i * 60, o, h, l, c: p, v: 9 }); }
  S.candles.M1 = M.slice(-700); let have = 700;
  E.ev('globalThis').histAsk = () => { asked++; if (have < M.length) { have = Math.min(M.length, have + 400); S.candles.M1 = M.slice(-have); } };
  E.ev('histMore = () => globalThis.histAsk(); globalThis.chartDraw = () => {};');
  // (all of it, minute after minute)
  const run = E.ev('perByTicks'), whole = id => { const out = []; let st = null; for (const b of M) st = run(E.ev('perOf')(id), out, st, b, 'XAUUSD'); return out.length + 1; };
  for (const id of ['RE500', 'RE2000', 'RA2000', 'T1000']) {
    const min = whole(id) - 2;
    asked = 0; have = 700; S.candles.M1 = M.slice(-have); E.ev('_perC = new Map()'); let a = per(id, 'XAUUSD'), i = 0;
    for (; i < 400; i++) { const n = asked, all = have === M.length; more(id, 'XAUUSD'); a = per(id, 'XAUUSD'); if (all && asked > n) break; if (a.length >= 9000) break; }
    assert.ok(a.length >= min && min > 2, `${id}: ${a.length} candles of ${min}`); assert.ok(a[0].t <= M[0].t + 86400, `${id}: from the first day on`);
  }
  // a chart that holds all it may asks for nothing more
  E.ev('_perC = new Map()'); have = M.length; S.candles.M1 = M; let a = per('T1', 'XAUUSD'); for (let i = 0; i < 20 && a.length < 9000; i++) { more('T1', 'XAUUSD'); a = per('T1', 'XAUUSD'); } asked = 0; more('T1', 'XAUUSD'); assert.ok(a.length >= 9000); assert.equal(asked, 0);
  // a minute that stays inside a big bar is taken whole: the same candles as tick by tick
  E.ev(`globalThis.slowRun = (() => { const perByTicks0 = ${section('function perByTicks(P, a, st, b, sym){', '\n}\n').replace('const w = st.cur;', 'const w = null, w0 = st.cur;').replace('T.length - (w ? 1 : 0)', 'T.length - (w0 ? 1 : 0)')}\n}; return perByTicks0; })()`);
  const slow = E.ev('globalThis').slowRun; for (const id of ['RE50', 'RE500', 'RA100', 'RA1000', 'T300', 'T1000']) { const P = E.ev('perOf')(id), A = [], B = []; let x = null, y = null; for (const b of M.slice(0, 3000)) { x = run(P, A, x, b, 'XAUUSD'); y = slow(P, B, y, b, 'XAUUSD'); }
    assert.equal(A.length, B.length, id); assert.ok(A.length > 1, id); for (let i = 0; i < A.length; i++) for (const k of ['o', 'h', 'l', 'c', 't']) assert.ok(Math.abs(A[i][k] - B[i][k]) < 1e-6, `${id} ${i} ${k}: ${A[i][k]} ${B[i][k]}`); }
});

test('a chart of ten or a hundred ticks a candle keeps its candles when older ones are added (116)', () => {
  const E = market(8), S = E.S, per = E.ev('perData'), more = E.ev('barsMore'); E.ev('histMore = () => {}; globalThis.chartDraw = () => {};');
  for (const id of ['T10', 'T100']) {
    const a = per(id, 'XAUUSD').slice(-60, -1).map(b => [b.t, b.o, b.c].join()); more(id, 'XAUUSD'); const all = per(id, 'XAUUSD'), b = new Set(all.map(x => [x.t, x.o, x.c].join()));
    assert.ok(all.length > a.length); assert.equal(a.filter(x => !b.has(x)).length, 0, id);
  }
});

test('scrolled back, the chart stays: bars that come do not move it, a period changed keeps the moment (23, 114)', () => {
  const c = vm.createContext({ Math, Date, clamp: (x, a, b) => Math.max(a, Math.min(b, x)), S: { hist: { gen: 'g' }, ui: {} }, chart: { offset: 40.25 }, curSym: () => 'XAUUSD', chartClampOffset: o => Math.max(0, Math.min(o, c.max)), max: 1e6 });
  vm.runInContext(section('const chartOffAt =', 'function drawChart(){') + '; this.hold = chartHold; this.at = chartOffAt;', c);
  const bars = n => Array.from({ length: n }, (_, i) => ({ t: i * 60 })), C = c.chart;
  c.hold(bars(300), 'M1'); c.hold(bars(303), 'M1'); assert.equal(C.offset, 43.25); C.drag = { off: 43.25 }; c.hold(bars(304), 'M1'); assert.equal(C.drag.off, 44.25); C.drag = null;
  C.offset = .4; c.hold(bars(310), 'M1'); assert.equal(C.offset, .4, 'at the newest bar it goes with it'); C.offset = -6; c.hold(bars(311), 'M1'); assert.equal(C.offset, -6);
  // bricks: by their number, the same array grown
  const a = bars(50).map((b, i) => ({ ...b, t: 7, k: i + 1 })); C.offset = 12; c.hold(a, 'RE1'); a.push({ t: 7, k: 51 }, { t: 7, k: 52 }); c.hold(a, 'RE1'); assert.equal(C.offset, 14);
  // the moment at the edge, whatever the bars' length - and with the history still to come
  const h1 = Array.from({ length: 40 }, (_, i) => ({ t: i * 3600 })); assert.equal(c.at(h1, 20 * 3600 + 480), 19);
  C.offset = 5; C._seek = { t: 3600, key: 'XAUUSD|M1|g', n: 13 }; let d = Array.from({ length: 200 }, (_, i) => ({ t: 72000 + i * 60 })); c.max = 150; c.hold(d, 'M1'); assert.equal(C.offset, 150, 'as far as there is'); assert.ok(C._seek);
  d = Array.from({ length: 1400 }, (_, i) => ({ t: i * 60 })); c.max = 1350; c.hold(d, 'M1'); assert.equal(C.offset, 1340); assert.equal(C._seek, null, 'there');
  assert.match(section('function setChartTF(tf, dir){', '\n}\n'), /chart\._seek = at && !far \? \{ t: at\.t/);
});

test('«|‹» glides from its first frame on, whatever the frame\'s time says (f18-6)', () => {
  const q = [], c = vm.createContext({ Math, clamp: (x, a, b) => Math.max(a, Math.min(b, x)), performance: { now: () => 1000 }, chart: { offset: -20 }, chartStopFling() {}, chartClampOffset: o => Math.max(-20, Math.min(o, 100)), requestAnimationFrame: f => q.push(f), cancelAnimationFrame() {}, drawChart() {}, _chartRaf: 0 });
  vm.runInContext(section('function chartGlide(', '\n}\n') + '\n}; this.go = chartGlide;', c);
  c.go(-20, 20, 300, u => 1 - Math.pow(1 - u, 3)); let t = 988; while (q.length) { q.shift()(t); t += 16; } assert.ok(Math.abs(c.chart.offset) < 1e-6, String(c.chart.offset));
});

test('a swipe on the period\'s pill goes to its neighbour by length, Heikin-Ashi to its own kind, ticks and bricks nowhere (29, 80)', () => {
  const E = market(9); E.ev('globalThis').next = null; E.ev(section('function tfNext(id, up){', '\n}\n') + '\n}\nglobalThis.next = tfNext;'); const f = E.ev('globalThis').next;
  for (const [id, up, to] of [['H1', 1, 'H4'], ['H1', 0, 'M30'], ['M10', 1, 'M15'], ['M10', 0, 'M5'], ['H12', 1, 'D1'], ['H12', 0, 'H4'], ['H2', 1, 'H4'], ['W1', 0, 'D1'], ['W1', 1, 'W1'], ['D1', 1, 'D1'], ['M1', 0, 'M1'], ['HA_H1', 1, 'HA_H4'], ['HA_M7', 0, 'HA_M5'], ['T100', 1, 'T100'], ['RE10', 0, 'RE10']])
    assert.equal(f(id, !!up), to, id + (up ? ' up' : ' down'));
});

test('a short trade opened a day later still has its chart, on the next period that covers it (65)', () => {
  const E = market(10), S = E.S, t = S.simClock - 30 * H; const m5 = [], m1 = []; for (let i = 0; i < 700; i++) m5.push({ t: Math.floor((S.simClock / 1000 - (700 - i) * 300) / 300) * 300, o: 1.1, h: 1.101, l: 1.099, c: 1.1005, v: 3 }); for (let i = 0; i < 400; i++) m1.push({ t: Math.floor(S.simClock / 60000) * 60 - (400 - i) * 60, o: 1.1, h: 1.101, l: 1.099, c: 1.1, v: 1 });
  S.ins.EURUSD.candles.M5 = m5; S.ins.EURUSD.candles.M1 = m1;
  E.ev(`globalThis.lotsTxt = v => v; globalThis.symPip = () => .0001; ${section('function dealChart(t){', '\n}\n')}\n}\nglobalThis.dc = dealChart;`);
  const deal = { id: 1, symbol: 'EURUSD', side: 'buy', volume: .1, entry: 1.1, exit: 1.1005, openTime: t, closeTime: t + 12 * 60000, net: 5 }; const h = E.ev('globalThis').dc(deal); assert.match(h, /dl-chart/);
});

test('the axes and the readout: a step of the price\'s own, a label the axis\' height, months on their first, the day first (102, 112, 113, 117, 118, 119, 141)', () => {
  const d = section('function drawChart(){', '/* mini chart on overview */');
  assert.match(d, /sc\.step = Math\.max\(sc\.step, Math\.pow\(10, -VS\(\)\.digits\)\);/); assert.match(d, /ctx\.fillRect\(cx - 26, H - padB, 52, AXIS_B\);/); assert.doesNotMatch(d, /getMonth\(\)\+1\)\}\/\$\{pad2\(d\.getDate/);
  // the time axis' step: m7, m9 and the rest at every zoom - a label every 60 to 180 px, on whole bars
  const pick = new Function('unit', 'tfSec', 'return ' + /const stepSec = (.*?);   \/\//.exec(d)[1]);
  for (const sec of [60, 120, 420, 540, 600, 900, 3600, 7200, 14400, 86400, 604800]) for (const unit of [2, 5, 7, 12, 20, 40]) { const s = pick(unit, sec), px = s / sec * unit; assert.equal(s % sec, 0); assert.ok(px >= 59.9 && px <= 181, `${sec} s at ${unit} px: a label every ${px} px`); }
  // the months ahead of a month chart
  const at = new Function('vis', 'i', `const even = true, tfSec = 2592000, lastT = vis[vis.length - 1].t; ${/(const month = even.*?;)   \/\//.exec(d)[1]} ${/const tAt = .*?;/.exec(d)[0]} ${/const nAt = .*?\};/.exec(d)[0]} return [new Date(tAt(i) * 1000).toISOString().slice(0, 10), nAt(i)];`);
  const vis = [{ t: Date.UTC(2026, 10, 1) / 1000 }, { t: Date.UTC(2026, 11, 1) / 1000 }]; assert.deepEqual([1, 2, 3, 9].map(i => at(vis, i)[0]), ['2026-12-01', '2027-01-01', '2027-02-01', '2027-08-01']); assert.equal(at(vis, 3)[1] - at(vis, 0)[1], 3);
});

test('the chart\'s touches are the fingers on it, its price axis is as wide as it is drawn, a hidden button holds no finger (120, 126, 219)', () => {
  const s = section('function setupChartCanvas(){', 'const CHART_OWN_BMP'); assert.doesNotMatch(s.replace(/const chTouches = .*\n/, ''), /e\.touches(\[|\.length)/);
  assert.match(s, /const onAxis = x => x >= \(c\._w - \(chart\._padR \|\|/); assert.match(source, /\.chlast-wrap\{[^}]*pointer-events:none\}/); assert.match(source, /\.chlast\.on\{[^}]*pointer-events:auto/);
  assert.match(s, /chart\._pressT = setTimeout\(\(\) => \{/); assert.ok(!/held > 380/.test(s), 'the crosshair does not wait for a move (27)');
});

test('no function of the page takes another one\'s name', () => {
  for (const m of source.matchAll(/<script(?![^>]*(?:src=|module|json))[^>]*>([\s\S]*?)<\/script>/g)) {
    const seen = new Set(), twice = []; for (const f of m[1].matchAll(/^(?:async )?function\s+([\w$]+)|^(?:const|let|var)\s+([\w$]+)/gm)) { const n = f[1] || f[2]; if (seen.has(n)) twice.push(n); seen.add(n); }
    assert.deepEqual(twice, []);
  }
});
