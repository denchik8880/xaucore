// FIX PASS 2026-12-14 (the chart's history, the fast market, the chart): regression tests for the audit's history ids.
// The real code is taken from public/index.html and run with its screen, network and storage stubbed, as in
// fast-market.test.mjs / frontend-sync.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function slice(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const CORE = slice('const LS_LEGACY =', '/* =========================================================================\n   UI');
const TJ = slice('let _tj = null;', 'function tjSummary(');
const HISTORY = slice('const HIST_CH =', '/* ---------------- candles');
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 2, 14, 37, 0);                       // a Wednesday afternoon
const turn = () => new Promise(r => setImmediate(r));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- history-2 + the guardLock contract: the time-jump sheet, the trades tapped during a jump ---------- */
function engine(seed = 5) {
  let x = (seed * 2654435761) >>> 0;
  const math = Object.create(Math);
  math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const toasts = [], summaries = [], modal = { _closed: null }, hooks = { progress: null };
  // the sheet's clock line: every slice of a jump writes it, which is where a test acts «mid-run», between two slices
  const tjAt = { set textContent(v) { const f = hooks.progress; hooks.progress = null; if (f) f(); } };
  const els = { tjBox: { innerHTML: '', closest: s => s === '.modal' ? modal : null }, tjStop: { onclick: null }, tjBar: { style: {} }, tjAt };
  const env = {
    Math: math, window: { requestIdleCallback: f => setTimeout(() => f({ timeRemaining: () => 40 }), 0) }, location: { hostname: 'localhost' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, getElementById: id => els[id] || null },
    L: m => m, toast: (c, m) => toasts.push(m), ordTypeName: v => v, closeModal() {}, render() {},
    xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false, indexedDB: undefined, setTimeout, performance,
    fetch() { throw new Error('no network in these tests'); },
    fmtYMD: t => new Date(t).toISOString().slice(0, 10), fmtHM: () => '00:00', _loopRunning: false, stopLoop() {}, startLoop() {},
    loopShouldRun: () => false, xcPollLive() {}, tjSummary: (r, stopped) => summaries.push({ r, stopped }),
  };
  const names = Object.keys(env);
  const E = new Function(...names, CORE + TJ + `
    save = () => {}; saveNow = () => {};
    histStoreMany = () => {}; histStore = () => {};
    return { S: () => S, seedMarket, DEFAULTS, simOpen, simClose, simAdvance, simEnter, simLeave, openPosition, addPending, cancelPending,
      modifyPosition, guardLock, tjRun, busy: () => _simBusy,
      pick(t){ _tj = {}; tjPick(t); },
      fresh(now){ const real = Date.now; Date.now = () => now; try{ S = DEFAULTS(); S.trading.slippageOn = false; seedMarket(); } finally { Date.now = real; } return S; },
      run(until){ const sm = simOpen(); simEnter(sm); try{ simAdvance(until, Infinity); } finally { simLeave(); } simClose(sm); return S; } };`)(...names.map(k => env[k]));
  Object.assign(E, { toasts, summaries, modal, hooks });
  return E;
}

test('closing the time-jump sheet mid-run stops the jump as «Остановить» does, and no trade goes in while it plays', async () => {
  const E = engine(5), S = E.fresh(NOW);
  E.run(S.simClock + DAY); delete S.genTo;
  S.account.balance = 10000;
  const open = E.openPosition('buy', 0.01, {});
  assert.ok(open, 'a position before the jump');
  const from = S.simClock, target = from + 7 * DAY;
  E.pick(target);
  assert.equal(E.modal._closed, null);
  // between two slices of the jump: a trade tapped there, then the sheet closed (its ✕, the backdrop, Back)
  const seen = {};
  E.hooks.progress = () => {
    seen.busy = E.busy() && E.busy().kind;
    seen.hook = typeof E.modal._closed;
    seen.n = S.positions.length; seen.np = S.pendings.length;
    seen.open = E.openPosition('buy', 0.01, {});
    seen.pending = E.addPending({ type: 'buy_limit', volume: 0.01, price: 1 });
    E.modifyPosition(open.id, null, 99999);
    seen.tp = (S.positions.find(p => p.id === open.id) || {}).tp;
    seen.n2 = S.positions.length; seen.np2 = S.pendings.length;
    seen.lock = E.guardLock();
    seen.toast = E.toasts.includes('Подождите — рынок ещё строится');
    // closeModal: «whatever the sheet turned on while it was open»
    const f = E.modal._closed; E.modal._closed = null; f();
  };
  const running = E.tjRun();
  await running;
  assert.equal(seen.busy, 'jump', 'it was playing');
  assert.equal(seen.hook, 'function', 'the running sheet stops the jump when it closes');
  // the screen's quotes are not the market's then: everything that trades is refused, with a word why
  assert.equal(seen.open, null);
  assert.equal(seen.pending, null);
  assert.notEqual(seen.tp, 99999, 'the position is not changed');
  assert.equal(seen.n2, seen.n); assert.equal(seen.np2, seen.np);
  assert.equal(seen.lock, true);
  assert.ok(seen.toast);
  assert.equal(E.busy(), null, 'the job is over');
  assert.ok(S.simClock < target - DAY, 'stopped well short of the chosen time');
  assert.equal(E.summaries.length, 1, 'the summary of what was played');
  assert.equal(E.summaries[0].stopped, true, 'as a stopped jump');
  E.toasts.length = 0;
  assert.equal(E.guardLock(), false, 'trading goes again once it has stopped');
  assert.equal(E.toasts.length, 0);
});

test('a jump played to its end leaves no stop hook behind (the summary replacing the sheet is no stop)', async () => {
  const E = engine(9), S = E.fresh(NOW);
  E.run(S.simClock + DAY); delete S.genTo;
  const target = S.simClock + 3 * 3600000;
  E.pick(target);
  await E.tjRun();
  assert.equal(E.modal._closed, null);
  assert.ok(S.simClock >= Math.floor(target / 60000) * 60000);
  assert.equal(E.summaries.length, 1);
  assert.equal(E.summaries[0].stopped, false);
});

/* ---------- history-3: the symbol switch ---------- */
test('another instrument opens with an auto-fitted price scale; the same one keeps the manual scale', () => {
  const seen = [];
  const ctx = {
    S: { ui: { sym: 'XAUUSD', lot: 1 } }, GOLD: 'XAUUSD', INS: { EURUSD: {}, BOOM1000: {} }, clamp, Math, isFinite, Number,
    roundTo: (v, d) => Math.round(v * 10 ** d) / 10 ** d,
    specOf: s => s === 'BOOM1000' ? { minLot: 0.2, maxLot: 30 } : { minLot: 0.01, maxLot: 30 },
    chart: { vZoom: 3, vCenter: 4500, vBase: 10, _easeRange: { hi: 4510, lo: 4490 }, _lastRange: { hi: 4510, lo: 4490 }, offset: 900 },
    chartClampOffset: o => { seen.push(ctx.S.ui.sym); return Math.min(o, 120); },
  };
  vm.createContext(ctx);
  vm.runInContext(slice('function curSym(){', '\n') + '\n' + slice('function setSym(sym){', 'const xcLogoSVG'), ctx);
  ctx.setSym('XAUUSD');                                             // the same instrument: nothing of the chart changes
  assert.equal(ctx.chart.vCenter, 4500);
  assert.equal(ctx.chart.vZoom, 3);
  assert.equal(ctx.chart.offset, 900);
  ctx.setSym('EURUSD');
  const c = ctx.chart;
  assert.equal(c.vZoom, 1); assert.equal(c.vCenter, null); assert.equal(c.vBase, 0);
  assert.equal(c._easeRange, null, 'no glide from gold\'s range');
  assert.equal(c._lastRange, null, 'a pinch anchors on the new instrument, not on gold\'s range');
  assert.equal(c.offset, 120, 'the offset kept inside the new instrument\'s bars');
  assert.deepEqual(seen, ['EURUSD'], 'clamped against the new instrument');
  c.vCenter = 1.08; c.vZoom = 2; c.vBase = 0.001;
  ctx.setSym('EURUSD');
  assert.equal(c.vCenter, 1.08, 'the same instrument keeps its manual scale');
  ctx.setSym('BOOM1000');
  assert.equal(c.vCenter, null);
  assert.equal(ctx.S.ui.lot, 1);
});

/* ---------- history-5: touchcancel on the chart canvas ---------- */
test('a cancelled touch ends the chart drag: no frame loop puts the chart back under the lost finger', () => {
  const frames = new Map(); let id = 0;
  const c = { _w: 400, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const chart = { barW: 6, gap: 2, offset: 0, cross: null, drag: null, pinch: null, holdT: 0, vZoom: 1, vCenter: null, vBase: 0 };
  const ctx = {
    chart, document: { getElementById: k => k === 'chartCanvas' ? c : null }, Date, Math,
    pmSetup() {}, chartTabHeight() {}, fitCanvas(cv) { cv._w = 400; }, chartZones() { return () => {}; }, drawChart() {}, chartStopFling() {}, chartDraw() {}, _chartRaf: 0,
    chartEnterManual() { if (chart.vCenter == null) { chart.vCenter = 4500; chart.vBase = 10; } }, chartFling() { throw new Error('no glide'); },
    chartClampOffset: o => o, clamp, V_MIN: 0.18, V_MAX: 14, setTimeout: () => 0, clearTimeout() {},
    requestAnimationFrame: f => { frames.set(++id, f); return id; }, cancelAnimationFrame: n => frames.delete(n),
  };
  vm.createContext(ctx);
  vm.runInContext(slice('function chartDragFrame(now){', 'function chartGoLatest(){') + slice('function setupChartCanvas(){', 'function tdist('), ctx);
  const frame = t => { const list = [...frames.values()]; frames.clear(); for (const f of list) f(t); };
  ctx.setupChartCanvas();
  assert.equal(typeof c.ontouchcancel, 'function', 'the canvas answers touchcancel');
  c.ontouchstart({ touches: [{ clientX: 100, clientY: 100 }] });
  c.ontouchmove({ touches: [{ clientX: 140, clientY: 102 }], timeStamp: 10, cancelable: true, preventDefault() {} });
  assert.ok(chart.drag && chart.drag.active, 'a drag');
  frame(12);
  assert.ok(chart.offset > 0, 'the drag moved the chart');
  assert.ok(chart._dragRaf, 'its frame loop runs');
  c.ontouchcancel({ touches: [] });
  assert.equal(chart.drag, null); assert.equal(chart.pinch, null); assert.equal(chart.axis, null);
  assert.equal(chart._dragRaf, 0);
  assert.equal(frames.size, 0, 'no frame left queued');
  chart.offset = 0;                                                 // ⤢ / ›|
  frame(30); frame(46);
  assert.equal(chart.offset, 0, 'nothing undoes the button');
});

/* ---------- history-6: IndexedDB pruning ---------- */
function fakeIDB() {
  const rows = new Map(), deleted = [];
  const later = f => setImmediate(f);
  const sorted = () => [...rows.keys()].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const db = {
    transaction() {
      const tx = { oncomplete: null, onerror: null, onabort: null, error: null, n: 0 };
      const op = run => { tx.n++; later(() => { try { run(); } finally { if (--tx.n === 0) later(() => { if (tx.n === 0 && tx.oncomplete) tx.oncomplete(); }); } }); };
      const req = fn => { const q = { onsuccess: null, onerror: null }; op(() => { q.result = fn(); q.onsuccess && q.onsuccess(); }); return q; };
      tx.objectStore = () => ({
        get: k => req(() => rows.get(k)),
        put: (v, k) => req(() => { rows.set(k, v); }),
        openCursor(range) {
          const q = { onsuccess: null, onerror: null };
          const step = (from, incl) => op(() => {
            const k = sorted().find(k => k >= range.lower && k <= range.upper && (from == null || (incl ? k >= from : k > from)));
            q.result = k === undefined ? null : {
              key: k, value: rows.get(k),
              continue(to) { if (to != null && !(to > k)) throw new Error('DataError'); step(to != null ? to : k, to != null); },
              delete() { rows.delete(k); deleted.push(k); },
            };
            q.onsuccess && q.onsuccess();
          });
          step(null);
          return q;
        },
      });
      return tx;
    },
  };
  return { rows, deleted, indexedDB: { open() { const q = {}; later(() => { q.result = db; q.onsuccess(); }); return q; } }, IDBKeyRange: { bound: (lower, upper) => ({ lower, upper }) } };
}
const gen = (t, tail) => t.toString(36) + tail;
const G_OLD = gen(Date.UTC(2026, 10, 1), 'a1b2c3'), G_CUR = gen(Date.UTC(2026, 11, 1), 'd4e5f6'), G_NEW = gen(Date.UTC(2026, 11, 10), 'g7h8i9');
function historyCtx({ token = 'A', host = 'xaucore.test', idb = fakeIDB(), extra = {} } = {}) {
  const timers = [];
  const ctx = {
    S: { hist: { gen: G_CUR, k: {}, lo: {}, shift: 0 }, symbol: { digits: 2 }, ui: {} }, LS_KEY: token ? 'xc_state_' + token : 'xc_state_local',
    XC: { token, follower: false, sid: 'device' }, location: { hostname: host }, GOLD: 'XAUUSD', INS: {}, Math, JSON, String, Number, Promise, parseInt, isFinite, NaN,
    xcSession: () => ({}), xcSessionCurrent: () => true, xcApi: async () => ({}), chartDraw() {}, curSym: () => 'XAUUSD',
    roundTo: (v, d) => Math.round(v * 10 ** d) / 10 ** d, TF: { M1: 60, D1: 86400 },
    setTimeout: (f, ms) => { timers.push(ms); return timers.length; }, console,
    indexedDB: idb && idb.indexedDB, IDBKeyRange: idb && idb.IDBKeyRange, ...extra,
  };
  if (!idb) delete ctx.indexedDB;
  vm.createContext(ctx);
  vm.runInContext(HISTORY, ctx);
  return { ctx, idb, timers };
}
function fill(rows, list) { for (const [k, up] of list) rows.set(k, { data: '{"v":1,"s":60,"t":0,"p":0,"b":[]}', up }); }

test('a new market drops this account\'s chunks of the markets before it, and only those', async () => {
  const { ctx, idb } = historyCtx();
  const A = 'xc_state_A|';
  fill(idb.rows, [
    [A + G_CUR + '|M1|0', 1], [A + G_CUR + '|EURUSD.D1|-1', 0], [A + G_CUR + '|BOOM1000.H4|3', 1],    // the market in use: all of it
    [A + G_OLD + '|M1|0', 1], [A + G_OLD + '|M1|1', 1], [A + G_OLD + '|EURUSD.M5|-2', 1],            // an earlier market, sent
    [A + G_OLD + '|M1|2', 0],                                                                          // … one chunk never sent
    [A + G_NEW + '|M1|0', 0], [A + G_NEW + '|M1|1', 1],                                                // a newer one (another tab)
    ['xc_state_B|' + G_OLD + '|M1|0', 1], ['xc_state_AB|' + G_OLD + '|M1|0', 1],                       // other accounts
  ]);
  const n = await ctx.histPrune();
  assert.equal(n, 3);
  assert.deepEqual(idb.deleted.sort(), [A + G_OLD + '|EURUSD.M5|-2', A + G_OLD + '|M1|0', A + G_OLD + '|M1|1'].sort());
  for (const k of [A + G_CUR + '|M1|0', A + G_CUR + '|EURUSD.D1|-1', A + G_CUR + '|BOOM1000.H4|3', A + G_NEW + '|M1|0', A + G_NEW + '|M1|1',
    'xc_state_B|' + G_OLD + '|M1|0', 'xc_state_AB|' + G_OLD + '|M1|0'])
    assert.ok(idb.rows.has(k), `${k} kept`);
  assert.ok(idb.rows.has(A + G_OLD + '|M1|2'), 'a chunk the server never got stays on an account that sends its history');
  assert.equal(await ctx.histPrune(), 0, 'once a market');
});

test('a market played on this device only (no server) drops its earlier markets whole', async () => {
  const { ctx, idb } = historyCtx({ token: null, host: 'localhost' });
  const P = 'xc_state_local|';
  fill(idb.rows, [[P + G_OLD + '|M1|0', 0], [P + G_OLD + '|D1|-1', 0], [P + G_CUR + '|M1|0', 0], [P + G_NEW + '|M1|0', 0]]);
  assert.equal(await ctx.histPrune(), 2);
  assert.deepEqual([...idb.rows.keys()].sort(), [P + G_CUR + '|M1|0', P + G_NEW + '|M1|0'].sort());
});

test('pruning waits for a running job, and is asked for once a market is in use (never without IndexedDB)', async () => {
  const busy = historyCtx({ extra: { _simBusy: { kind: 'jump' } } });
  fill(busy.idb.rows, [['xc_state_A|' + G_OLD + '|M1|0', 1]]);
  assert.equal(await busy.ctx.histPrune(), 0);
  assert.equal(busy.idb.rows.size, 1, 'nothing goes while the fast market writes');
  assert.deepEqual(busy.timers, [15000], 'it comes back later');
  const fresh = historyCtx();
  assert.equal(fresh.ctx.histFresh(), true);
  assert.deepEqual(fresh.timers, [15000], 'a market taken into use schedules it');
  fresh.ctx.histFresh();
  assert.equal(fresh.timers.length, 1, 'once');
  const none = historyCtx({ idb: null });
  none.ctx.histFresh();
  assert.equal(none.timers.length, 0);
});

/* ---------- history-7: the overview's long periods read the kept history ---------- */
test('the overview\'s 1Г preset reads the kept history chunk by chunk until the year is full', async () => {
  const frames = [];
  let rects = 0;
  const g2d = new Proxy({}, { get: (o, k) => k === 'measureText' ? () => ({ width: 40 }) : k === 'rect' ? () => { rects++; } : (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const canvas = { _w: 360, _h: 220, width: 720, height: 440, getContext: () => g2d };
  const extra = {
    document: { getElementById: k => k === 'miniCanvas' ? canvas : null }, requestAnimationFrame: f => { frames.push(f); return frames.length; },
    themeColors: () => ({}), VQ: () => ({ ask: 4700.2, bid: 4700 }), vcx: v => String(v), niceStep: (r, n) => r / n, clamp,
    DAYS_L: { en: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] }, MON_L: { en: ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'] }, LANG: 'en',
    pad2: n => String(n).padStart(2, '0'), axisTag() {}, fitCanvas() {}, bidCandles: v => v, tradeMarks: () => [], insPip: () => .01, L: s => s,
  };
  const { ctx } = historyCtx({ idb: null, extra });
  vm.runInContext(slice('function candlesOf(sym, tf){', '// the instruments\' bars past INS_CAP') + '\n' + slice('function drawMini(){', '\n/* ====='), ctx);
  // 420 days: 200 kept in chunks 0-3, the state's 220 after them
  const t0 = Date.UTC(2025, 0, 1) / 1000, bars = Array.from({ length: 420 }, (_, i) => ({ t: t0 + i * 86400, o: 4000 + i, h: 4003 + i, l: 3998 + i, c: 4001 + i, v: 10 }));
  for (let i = 1; i < bars.length; i++) bars[i].o = bars[i - 1].c;
  const chunks = [0, 1, 2, 3].map(k => ctx.histEncode(bars.slice(k * 50, k * 50 + 50), 86400, 0, 2));
  const fetched = [];
  ctx.histFetch = async (g, key, k) => { fetched.push(key + ':' + k); return chunks[k] || null; };
  ctx.S.candles = { D1: bars.slice(200) };
  ctx.S.hist = { gen: G_CUR, k: { D1: 4 }, lo: {}, shift: 0 };
  ctx.S.ui = { miniTF: 'D1', miniBars: 365, chartTF: 'M1' };
  // the chunks land (a promise each) and the next frame draws them: until nothing more is asked for
  const settle = async () => { for (let i = 0; i < 40; i++) { await turn(); await turn(); if (!frames.length) return; const list = frames.splice(0); rects = 0; for (const f of list) f(); } };
  ctx.drawMini();
  assert.equal(rects, 2 * 220, 'first the state\'s 220 days');
  await settle();
  assert.deepEqual(fetched, ['D1:3', 'D1:2', 'D1:1'], 'the chunks back to the start of the year, newest first');
  assert.equal(ctx.candlesOf('XAUUSD', 'D1').length, 370);
  assert.equal(rects, 2 * 365, 'a whole year drawn');
  rects = 0; ctx.S.ui.miniBars = 1825; ctx.drawMini();                  // 5Л: on to the market's first bar, no further
  await settle();
  assert.deepEqual(fetched, ['D1:3', 'D1:2', 'D1:1', 'D1:0']);
  assert.equal(rects, 2 * 420);
});
