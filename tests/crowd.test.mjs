// THE CROWD (2026-12-16, CROWD-SPEC P1): XAUCORE's other clients. The real engine core with the crowd kernel and its adapter
// runs in a vm on a fresh market (fewer clients than in the app, so the tests stay quick; the kernel itself is checked bit for
// bit against the calibrated prototype in .devtools). What is asserted: the gold engine's random stream is untouched, the
// crowd's money reaches the capital exactly (the capital's result form = its cash form, crowd included), its population
// survives a snapshot, a shut market gets no crowd trades, a hand move fires the crowd's stops in the same tap, a mirror
// never runs it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const CORE = section('const LANGS =', '/* =========================================================================\n   UI')
  + section('function accountFunds(action, amount){', 'function acctFundsModal(kind){')
  + section('function walletLog(type, amount, note){', 'function walletAmountModal(kind){')
  + section('function xcApplyLive(L){', '\n}\n') + '\n}\n';
const NOW = Date.UTC(2026, 11, 2, 14, 37, 0), DAY = 86400000;

// the app's Worker, run here: its source is what crowdWorkerSrc builds (a missing piece of the kernel would fail here)
function fakeWorkerEnv() {
  const env = { src: null };
  env.Blob = class { constructor(parts) { this.src = parts.join(''); } };
  env.URL = { createObjectURL: b => { env.src = b.src; return 'blob:crowd'; }, revokeObjectURL() {} };
  env.Worker = class {
    constructor() {
      const self = { postMessage: m => { if (this.onmessage) this.onmessage({ data: m }); } };
      this._ctx = vm.createContext({ self, Math, console });
      vm.runInContext(env.src, this._ctx);
      this._self = self;
    }
    postMessage(m) { this._self.onmessage({ data: m }); }
    terminate() {}
  };
  return env;
}
function engine({ seed = 11, n0 = 1500, crowd = true, worker = false, extra = {}, ramp = 0 } = {}) {
  let x = (seed * 2654435761) >>> 0, draws = 0;
  const math = Object.create(Math); math.random = () => { draws++; x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const clock = { now: NOW }, RealDate = Date;
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const toasts = [];
  const ctx = vm.createContext({
    Math: math, Date: FD, console, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: k => k === 'xc_lang' ? 'ru' : null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {} }, toast: (k, m) => toasts.push([k, m]), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet() {}, xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false,
    performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: () => 0, clearInterval() {}, fetch() { throw new Error('no network'); },
    crypto: { getRandomValues: a => { a[0] = 0x5eed5eed + seed; return a; } },
    ...(worker ? fakeWorkerEnv() : {}), ...extra
  });
  // fewer clients for speed (the base stays at n0 unless a test asks for its growth: ramp); with crowd:false there is none
  let code = CORE.replace('function calWanted(){ return true; }', 'function calWanted(){ return false; }').replace('const CROWD_N0 = 200,', `const CROWD_N0 = ${n0},`).replace('ramp: { n: 10000, days: 50 }', `ramp: { n: ${ramp || n0}, days: ${ramp ? 10 : 50} }`);
  assert.ok(code.includes(`const CROWD_N0 = ${n0},`), 'the first day\'s clients are set');
  if (!crowd) code = code.replace('function crowdNew(t){', 'function crowdNew(t){ return null;');
  vm.runInContext(code + `
    var _loopRunning = true; save = () => {}; saveNow = () => {}; histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, DEFAULTS, seedMarket, simOpen, simClose, simAdvance, simEnter, simLeave,
      manualSetPrice, manualNudge, openPosition, closePosition, acctTick, accountFunds, walletDeposit, capC, capFloatC, capFrame, quoteOf,
      crowdCur, crowdLaunch, crowdSnap, crowdKernel, crowdMake, crowdSent, crowdFrame, crowdBoardsNow, crowdIdent, crowdProfile, xcApplyLive,
      instrumentClosed, crowdSimBegin, crowdSimFlush, crowdSimEnd, crowdAttach, crowdShift, crowdStep, crowdPersist, rolloverDay, crowdUploadSettled,
      CROWD_OPT, crowdHs, crowdNew, crowdRestart, crowdRankList, freshState, get _crowd(){ return _crowd; }, set _crowd(v){ _crowd = v; } };`, ctx);
  const E = ctx.E;
  Object.assign(E, { toasts, clock, ctx, XC: ctx.XC, draws: () => draws });
  E.S = E.DEFAULTS(); E.S.trading.slippageOn = false; E.seedMarket();
  E.run = until => { const sm = E.simOpen(); E.simEnter(sm); try { E.simAdvance(until, Infinity); } finally { E.simLeave(); } E.simClose(sm); };
  E.gold = () => E.quoteOf('XAUUSD').mid;
  return E;
}
// play the new market's month (no crowd: it has no history), then open it as the app does at «delete S.genTo»: the first
// clients sign up now (owner 2026-12-17)
function launch(E) {
  E.run(E.S.genTo);
  delete E.S.genTo;
  if (E.S.cap) { E.S.cap.day.c0 = E.capC(); E.S.cap.log = []; E.S.cap.ep = null; }
  return E.S.crowd ? E.crowdCur() : E.crowdNew(E.S.simClock);
}
let _shared = null;
const shared = () => _shared || (_shared = (() => { const E = engine({ n0: 1500 }); launch(E); E.run(E.S.simClock + 2 * DAY); return E; })());

test('the crowd never draws from the gold engine\'s random stream: the same days with and without it', () => {
  const A = engine({ seed: 5, crowd: true, n0: 800 }), B = engine({ seed: 5, crowd: false });
  launch(A); launch(B);
  assert.ok(A.S.crowd && !B.S.crowd);
  A.run(A.S.simClock + 5 * DAY); B.run(B.S.simClock + 5 * DAY);
  assert.equal(A.gold(), B.gold(), 'the same gold close');
  assert.equal(A.quoteOf('EURUSD').mid, B.quoteOf('EURUSD').mid);
  assert.equal(A.draws(), B.draws(), 'the same number of Math.random draws');
  assert.ok(A.crowdCur().K.LED.opens > 300, 'the crowd traded: ' + A.crowdCur().K.LED.opens);
});

test('a new market: its first clients sign up at the open, with no history; their money is booked exactly', () => {
  const E = engine({ n0: 1500 }), rt = launch(E), K = rt.K;
  assert.ok(E.S.crowd.launched && E.S.crowd.v === 2);
  assert.equal(E.capC(), 300000000000, 'the capital opens at 3,000,000,000 USD');
  assert.equal(E.S.cap.crowd.n, 1500, 'the first day\'s clients');
  assert.equal(K.LED.opens, 0, 'no deal before the open');
  assert.ok(E.S.cap.cr.dep > 0 && E.S.cap.cr.dep === K.LED.dep, 'their first deposits are the broker\'s first: ' + E.S.cap.cr.dep);
  const bal0 = K.launchBase.bal;                                    // (nothing before the open: 0)
  assert.equal(bal0, 0);
  // two weeks of the market: the crowd trades, blows up, quits, signs up
  E.run(E.S.simClock + 14 * DAY);
  const C = E.S.cap, cr = C.cr;
  assert.ok(cr && cr.comm > 0, 'the crowd paid commission: ' + (cr && cr.comm));
  for (const k of ['comm', 'swap', 'pl', 'nbp', 'dep', 'wd', 'paid', 'kept']) assert.ok(Number.isSafeInteger(cr[k]), k + ' whole cents');
  // the result form (what the wallet stores) = base − Σ clients' net
  const net = cr.pl + cr.swap - cr.comm + cr.nbp;
  const ownNet = C.pl + C.swap - C.comm + C.nbp + C.fx;
  assert.equal(E.capC(), C.base + C.in - C.out - ownNet - net);
  // the cash form: base + what the clients brought − what they took − what they hold now (the crowd since the launch)
  const balNow = K.clientBalance() + K.dormant.bal;
  let sU = 0; for (const id of Object.keys(C.own)) sU += C.own[id].u;
  assert.equal(E.capC(), C.base + C.in - C.out + C.dep - C.wd - sU + cr.dep - cr.wd - (balNow - bal0), 'cash form = result form, to the cent');
  // the kernel's own identity (the dormant pool's money is client money too)
  assert.equal(K.identityError(), K.dormant.bal);
  // the days of the capital carry the crowd: commission and new / gone clients
  assert.ok(C.days.length >= 8, 'trading days closed: ' + C.days.length);
  assert.ok(C.days.some(d => d.nj > 0) && C.days.some(d => d.nl > 0), 'sign-ups and departures in the days');
  assert.ok(C.days.reduce((a, d) => a + d.cm, 0) > 0);
  // the wallet's figures
  const f = E.capFrame();
  assert.equal(f.n, E.S.cap.crowd.n + 1, 'clients = the crowd + the owner\'s account');
  assert.ok(Array.isArray(f.oi.XAUUSD));
});

test('the population survives a snapshot: restored, it goes on exactly as the original', () => {
  const E = shared(), rt = E.crowdCur();
  const p = E.crowdSnap(rt), K2 = E.crowdMake(E.S.crowd.seed);
  assert.ok(K2.restore({ meta: p.meta, buf: p.buf }));
  // every kernel field comes back (review 2026-12-16: a comment once swallowed the growth controller's: NSTAR, OUTEMA, DENT…)
  const js = m => typeof m === 'string' ? JSON.parse(m) : JSON.parse(JSON.stringify(m));
  const a = js(p.meta), b = js(K2.snapshot().meta);
  for (const k of Object.keys(a)) if (k !== 'nReg') assert.deepEqual(b[k], a[k], 'restored: ' + k);
  for (const k of ['nstar', 'outEma', 'dent']) assert.equal(K2[k], rt.K[k], k);
  const fp = K => { const a = K.arrays; let h = 0; for (let i = 0; i < K.top; i++) { h = (Math.imul(h, 31) + (a.bal[i] | 0)) | 0; h = (Math.imul(h, 31) + a.nTr[i]) | 0; } return h; };
  assert.equal(fp(K2), fp(rt.K));
  assert.equal(JSON.stringify(K2.LED), JSON.stringify(rt.K.LED));
  // both go on over the same observations
  for (let k = 0; k < 2000; k++) {
    const t = E.S.simClock + k * 20000, g = 4300 + 30 * Math.sin(k / 50);
    for (const K of [rt.K, K2]) { K.observe(t, 0, -1e9, 0, 0, 0, g - .1, g + .1, 0); K.evaluate(t, 0, { to: Infinity, id: 0 }); }
  }
  assert.equal(fp(K2), fp(rt.K));
  assert.equal(JSON.stringify(K2.LED), JSON.stringify(rt.K.LED));
});

test('a shut market: the crowd opens nothing on gold or EURUSD and pays no commission there; Boom trades on', () => {
  const E = shared(), K = E.crowdCur().K;
  E.S.market.forceOpen = false;
  // run until the weekend shuts gold, then count what the crowd does while it is shut (outside a run the market looks at
  // the wall clock: it is put on the game clock here)
  let guard = 0;
  const shut = () => { E.clock.now = E.S.simClock; return E.instrumentClosed('XAUUSD'); };
  while (!shut() && guard++ < 40) E.run(E.S.simClock + 6 * 3600000);
  assert.ok(E.instrumentClosed('XAUUSD'), 'the weekend came');
  const o0 = K.stats.opens.slice(), c0 = K.LED.comm;
  E.run(E.S.simClock + 12 * 3600000);
  assert.ok(shut(), 'still shut');
  assert.equal(K.stats.opens[0] - o0[0], 0, 'no gold opens');
  assert.equal(K.stats.opens[1] - o0[1], 0, 'no EURUSD opens');
  assert.ok(K.stats.opens[2] >= o0[2], 'Boom may trade');
  assert.ok(K.LED.comm - c0 >= 0);
  E.S.market.forceOpen = true;
  while (shut() && guard++ < 80) E.run(E.S.simClock + 6 * 3600000);
  E.clock.now = NOW;
});

test('a hand move: the crowd\'s stops and stop-outs fire inside the tap, the capital moves in the same call', () => {
  const E = shared(), K = E.crowdCur().K;
  E.S.manual.enabled = true;
  const so0 = K.LED.stopouts, cl0 = K.LED.closes, c0 = E.capC();
  E.manualSetPrice(E.gold() - 150);
  assert.ok(K.LED.closes > cl0, 'closes in the tap: ' + (K.LED.closes - cl0));
  assert.ok(K.LED.stopouts >= so0);
  assert.notEqual(E.capC(), c0, 'the capital moved at once');
  assert.ok(E.S.cap.ep && E.S.cap.ep.k === 'set', 'the episode runs');
  E.S.manual.enabled = false;
});

test('the sentiment, the ranking and a profile come from the crowd; a mirror never runs it', () => {
  const E = shared(), rt = E.crowdCur();
  E.run(E.S.simClock + 2 * DAY);
  const s = E.crowdSent('XAUUSD');
  assert.ok(s && s.n > 0 && s.traders > 0 && s.traders < 100, JSON.stringify(s));
  E.crowdBoardsNow(rt);
  const B = E.S.crowd.boards;
  assert.equal(B.length, 12);
  assert.ok(B[8].n > 100 && B[8].top.length === 30, 'all-time list: ' + B[8].n);
  for (let k = 1; k < B[8].top.length; k++) assert.ok(B[8].top[k - 1][1] >= B[8].top[k][1], 'sorted by return');
  const tid = B[8].top[0][0], p = E.crowdProfile(tid);
  assert.ok(p && p.tid === tid && p.n > 0 && Array.isArray(p.ring));
  assert.ok(E.S.crowd.vis[tid], 'the best are kept for the mirrors');
  const id = E.crowdIdent(E.S.crowd.seed, tid);
  assert.ok(id.name.length > 1 && id.ini.length === 2, id.name);     // (what names there are: crowd-names.test.mjs)
  assert.match(id.cc, /^[A-Z]{2}$/);
  // the owner's place once its account has closed a deal
  const pos = E.openPosition('buy', .1, { quiet: true }); E.manualNudge(+2); E.closePosition(pos.id, 'manual');
  E.crowdBoardsNow(rt);
  const me = E.S.crowd.boards[8].me[0];
  assert.ok(me && me.place >= 1 && me.place <= E.S.crowd.boards[8].n + 1, JSON.stringify(me));
  // a mirror: no kernel, the driving device's frame is its sentiment
  const fr = E.crowdFrame();
  assert.ok(fr && fr.sent.length === 3 && fr.n > 0);
  E.XC.follower = true;
  assert.equal(E.crowdCur(), null);
  E.xcApplyLive({ cr: fr });
  assert.deepEqual(E.crowdSent('XAUUSD').n, fr.sent[0][2]);
  E.XC.follower = false;
});

test('every country can appear; no word «виртуальный» anywhere', () => {
  const E = engine({ n0: 200 });
  const seen = new Set();
  for (let t = 1; t <= 20000; t++) seen.add(E.crowdIdent(9, t).cc);
  assert.ok(seen.size > 200, 'countries seen: ' + seen.size);
  assert.ok(seen.has('RU') && seen.has('UA') && seen.has('TR') && seen.has('US'));
  assert.doesNotMatch(section('/* ======== THE CROWD', 'END THE CROWD'), /"[^"\n]*(виртуальн|virtual)[^"\n]*"/i);
});

test('the fast market\'s Worker plays the same crowd as this thread: bit for bit, the capital and its days too', async () => {
  // a crowd that has lived through its month (its day-level state is not the starting one)
  const mk = worker => { const E = engine({ seed: 21, n0: 600, worker }); launch(E); E.run(E.S.simClock + 3 * DAY); return E; };
  const A = mk(true), B = mk(false);
  assert.ok(A.crowdCur().K.nstar > 0, 'the growth controller has run');
  const R = A.crowdSimBegin();
  assert.ok(R, 'the run went to the Worker');
  assert.equal(B.crowdSimBegin(), null, 'no Worker: this thread');
  const until = A.S.simClock + 3 * DAY;
  // the engine in slices, the records posted after each (as simRun does)
  const sm = A.simOpen(); A.simEnter(sm);
  try { while (!A.simAdvance(until, 5)) { A.simLeave(); A.crowdSimFlush(R); A.simEnter(sm); } } finally { A.simLeave(); }
  A.simClose(sm);
  await A.crowdSimEnd(R, true);
  B.run(until);
  assert.equal(A.gold(), B.gold(), 'the same market');
  const fp = K => { const a = K.arrays; let h = 0; for (let i = 0; i < K.top; i++) { h = (Math.imul(h, 31) + (a.bal[i] | 0)) | 0; h = (Math.imul(h, 31) + a.nTr[i]) | 0; } return h; };
  const KA = A.crowdCur().K, KB = B.crowdCur().K;
  assert.ok(KA.LED.opens > 100, 'the crowd traded');
  assert.equal(fp(KA), fp(KB), 'the same population');
  assert.equal(JSON.stringify(KA.LED), JSON.stringify(KB.LED), 'the same ledger');
  assert.equal(A.capC(), B.capC(), 'the same capital');
  const rows = E => JSON.stringify(E.S.cap.days.map(d => [d.i, d.c, d.d, d.cm, d.sw, d.pl, d.nj, d.nl, d.so, d.n]));
  assert.equal(rows(A), rows(B), 'the same closed days');
  // the open day too (its intraday extremes are this thread's own: the Worker's capital is booked at the end)
  const day = E => JSON.stringify(Object.assign({}, E.S.cap.day, { lo: 0, hi: 0 }));
  assert.equal(day(A), day(B), 'the same open day');
  for (const k of ['nstar', 'outEma', 'dent']) assert.equal(KA[k], KB[k], 'the same ' + k);
  // and the days after it: both on this thread now
  A.run(until + DAY); B.run(until + DAY);
  assert.equal(fp(A.crowdCur().K), fp(B.crowdCur().K), 'the same population a day later');
  assert.equal(JSON.stringify(A.crowdCur().K.LED), JSON.stringify(B.crowdCur().K.LED), 'the same ledger a day later');
  assert.equal(A.capC(), B.capC(), 'the same capital a day later');
});

// final review 2026-12-16: the takeover's read of the server copy
test('a failed read of the server\'s copy never makes a new population; the crowd waits and asks again', async () => {
  const E = engine({ n0: 300, extra: { DecompressionStream: globalThis.DecompressionStream, CompressionStream: globalThis.CompressionStream } });
  launch(E); E.run(E.S.simClock + DAY / 4);
  const state = JSON.stringify(E.S);
  let answer = 'fail', calls = 0;
  E.ctx.fetch = async () => { calls++; if (answer === 'fail') throw new TypeError('Failed to fetch'); return { ok: false, status: 404, headers: { get: () => null } }; };
  const warn = console.warn; console.warn = () => {};
  try {
    E.XC.token = 'tok'; E._crowd = null; E.S = JSON.parse(state);
    const rows = E.S.cap.log.length;
    await E.crowdAttach();
    assert.ok(calls >= 1, 'it asked the server');
    assert.ok(E._crowd && !E._crowd.K && E._crowd.failed, 'no population: it waits');
    assert.equal(E.S.cap.log.length, rows, 'no «made anew» row');
    assert.equal(E.crowdCur(), null, 'nothing runs while it waits');
    E.crowdShift(-DAY);                                            // (a roll-over while it waits is kept for the population)
    assert.equal(E._crowd.shift, -DAY);
    answer = '404'; E._crowd.retry = 0;                            // the server says there is none: then a new one
    await E.crowdAttach();
    assert.ok(E._crowd && E._crowd.K, 'a population now');
    assert.equal(E.S.cap.log[0].k, 'crrestore');
    assert.ok(E.S.crowd.lin && E._crowd.lin === E.S.crowd.lin, 'the state names the population it now has');
  } finally { console.warn = warn; E.XC.token = null; }
});

test('switched off, the crowd trades nothing and its open result follows the live price (the withdraw cap stays right)', () => {
  const E = engine({ n0: 300 });
  launch(E); E.run(E.S.simClock + DAY / 2);
  const K = E.crowdCur().K;
  E.S.crowd.on = false;
  const led = JSON.stringify(K.LED), fl0 = E.S.cap.crowd.fl;
  E.S.manual.enabled = true;
  E.clock.now += 5000;
  E.manualSetPrice(E.gold() + 60);
  E.clock.now += 5000; E.crowdStep();
  assert.equal(JSON.stringify(K.LED), led, 'no trade, no stop while off');
  const q = ['XAUUSD', 'EURUSD', 'BOOM1000'].map(E.quoteOf);
  assert.equal(E.S.cap.crowd.fl, Math.round(K.floatAt(q) * 100), 'priced at the live quotes');
  assert.notEqual(E.S.cap.crowd.fl, fl0, 'it moved with the price');
  E.S.manual.enabled = false;
});

test('the owner\'s week and month anchors move with the clock (a live roll-over)', () => {
  const E = engine({ n0: 300 });
  launch(E);
  E.S.crowd.own = { a: [{ t: 5000, e: 1 }, { t: 9000, e: 1 }] };
  E.crowdShift(-1000);
  assert.deepEqual(E.S.crowd.own.a.map(x => x.t), [4000, 8000]);
});

test('the Worker plays the same crowd when one slice brings more records than its buffer holds (a fast device)', async () => {
  const mk = worker => { const E = engine({ seed: 23, n0: 600, worker }); launch(E); return E; };
  const A = mk(true), B = mk(false);
  const R = A.crowdSimBegin(), until = A.S.simClock + DAY / 2;
  A.run(until);                                                  // one slice: ~2,160 cells, the record buffer grows
  await A.crowdSimEnd(R, true);
  B.run(until);
  assert.equal(R.err, null, 'the Worker read every record');
  const KA = A.crowdCur().K, KB = B.crowdCur().K;
  assert.equal(JSON.stringify(KA.LED), JSON.stringify(KB.LED), 'the same ledger');
  assert.equal(A.capC(), B.capC(), 'the same capital');
});

test('days forced during PAUSE: each one runs at the unpause and its sign-ups go to its own closed day', () => {
  const E = engine({ n0: 300 });
  launch(E); E.run(E.S.simClock + DAY / 3);
  const K = E.crowdCur().K;
  E.S.manual.enabled = true; E.S.manual.frozen = true;
  E.clock.now += 2000; E.crowdStep();
  const s0 = K.LED.signups, i0 = E.S.cap.days.length;
  E.rolloverDay(); E.clock.now += 2000; E.crowdStep();
  E.rolloverDay(); E.clock.now += 2000; E.crowdStep();
  assert.equal(K.pendingDay.length, 2, 'both wait');
  E.S.manual.frozen = false;
  for (let k = 0; k < 3; k++) { E.clock.now += 2000; E.crowdStep(); }
  assert.equal(K.pendingDay, null, 'both ran');
  const d = E.S.cap.days;
  assert.equal(d.length, i0 + 2);
  assert.equal(d[0].nj + d[1].nj, K.LED.signups - s0, 'every sign-up is in a day row');
  const lg = E.S.cap.log.filter(l => l.k === 'day').slice(0, 2);
  assert.deepEqual(lg.map(l => [l.i, l.nj, l.nl]), [[d[0].i, d[0].nj, d[0].nl], [d[1].i, d[1].nj, d[1].nl]], 'and in their log rows');
  E.S.manual.enabled = false;
});

test('a runtime is reused only while the state names its own last copy (another device\'s copy: read again)', () => {
  const E = engine({ n0: 300 });
  launch(E);
  const rt = E.crowdCur();
  E.crowdPersist(rt, false);
  assert.equal(E.S.crowd.snap.id, rt.sid);
  assert.equal(E.crowdCur(), rt, 'its own copy: the same runtime');
  E.S = JSON.parse(JSON.stringify(E.S)); E.S.crowd.snap = { id: 'another-device', t: 0, ct: 0 };
  assert.equal(E.crowdCur(), null, 'another copy named: not reused');
  assert.ok(E._crowd && E._crowd.loading, 'it reads that copy');
});

test('the dormant pool\'s last client keeps the deposit cap; the rest leaves as its clients\' withdrawal (the identity holds)', () => {
  // the kernel alone on a small market whose slots fill (N0 200, 206 slots): the pool fills, drains, fills again
  const E = engine({ n0: 50, crowd: false });
  const K = E.crowdKernel(Object.assign({}, E.CROWD_OPT, { seed: 777, N0: 200, cap: 201, hsOf: E.crowdHs }));
  let t = Date.UTC(2026, 10, 2), x = 12345, g = 4000, e = 1.1, b = 9000, seq = 0, e0 = null, pool = 0, drained = 0;
  const r = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  K.init(t); K.seedBase(t);
  for (let d = 0; d < 60; d++) {
    const g0 = g;
    for (let k = 0; k < 4320; k++) {
      t += 20000; g += (r() - 0.5) * 1.6 + (d % 17 === 5 && k < 200 ? -0.9 : 0); e += (r() - 0.5) * 0.00012; b += r() < 0.002 ? 40 : -0.05;
      K.observe(t, 0, g + .3, g - .3, g + .5, g - .1, g - .1, g + .1, 0);
      K.observe(t, 1, e + 2e-5, e - 2e-5, e + 3e-5, e - 1e-5, e - 1e-5, e + 1e-5, 0);
      K.observe(t, 2, b, b, b + 1, b + 1, b, b + 1, 0);
      K.evaluate(t, 0, { to: Infinity, id: 0 });
    }
    K.night({ dc: 1, wd: d % 7, mult: 1 });
    const n0 = K.dormant.n;
    K.endOfDay(t, g / g0 - 1); K.dayMark(++seq);
    if (n0 > 0 && K.dormant.n === 0) drained++;
    pool = Math.max(pool, K.dormant.n);
    if (d === 21) { K.launch(); e0 = K.identityError() - K.dormant.bal; }
    if (d > 21) assert.equal(K.identityError() - K.dormant.bal, e0, 'day ' + d + ': no cent appears or goes (the pool counted)');
  }
  assert.ok(pool > 0 && drained > 0, 'the pool filled and drained: ' + pool + ' / ' + drained);
  const a = K.arrays; let big = 0; for (let i = 0; i < K.top; i++) if (a.st[i] === 1 && a.dep0[i] > big) big = a.dep0[i];
  assert.ok(big <= 7000000, 'no deposit above the $70,000 cap: ' + big);
});

// a fake IndexedDB: one store, every request answered on the next turn; `hold` keeps puts from landing (a page going away)
function fakeIdb() {
  const store = new Map(), held = [], later = f => setTimeout(f, 0), F = { store, held, hold: false };
  const db = { close() {}, transaction() { const tx = { objectStore() { return {
    put(v, k) { const go = () => { store.set(k, v); later(() => tx.oncomplete && tx.oncomplete()); }; if (F.hold) held.push(go); else go(); },
    get(k) { const q = {}; later(() => { q.result = store.get(k); if (q.onsuccess) q.onsuccess(); }); return q; },
    openKeyCursor() { const q = {}; later(() => { q.result = null; if (q.onsuccess) q.onsuccess(); later(() => tx.oncomplete && tx.oncomplete()); }); return q; },
    delete(k) { store.delete(k); } }; } }; return tx; } };
  F.indexedDB = { open() { const q = { result: db }; later(() => q.onsuccess && q.onsuccess()); return q; } };
  return F;
}

test('a reload takes the copy this device kept last, without the server (the copy made as the page went away never landed)', async () => {
  const idb = fakeIdb();
  const E = engine({ n0: 300, extra: { indexedDB: idb.indexedDB, DecompressionStream: globalThis.DecompressionStream } });
  launch(E);
  const rt = E.crowdCur(), tick = () => new Promise(r => setTimeout(r, 30));
  E.run(E.S.simClock + 3600000); E.crowdPersist(rt, false);
  for (let i = 0; i < 200 && !(E.S.crowd.snap && E.S.crowd.snap.kept); i++) await tick();   // (a busy computer takes longer than one beat)
  const kept = E.S.crowd.snap.id;
  assert.equal(E.S.crowd.snap.kept, kept, 'it landed: the state knows it is kept');
  // the page goes away: one more copy, whose put never lands
  E.run(E.S.simClock + 600000); idb.hold = true; E.crowdPersist(rt, false); for (let i = 0; i < 200 && E.S.crowd.snap.id === kept; i++) await tick();
  assert.notEqual(E.S.crowd.snap.id, kept, 'the state names the new copy (a push carries it to another device)');
  assert.equal(E.S.crowd.snap.kept, kept, 'and knows which one is here');
  const saved = JSON.stringify(E.S);
  // the next start on this device
  let reads = 0;
  E.ctx.fetch = async () => { reads++; return { ok: false, status: 404, headers: { get: () => null } }; };
  try {
    E.XC.token = 'tok'; E._crowd = null; E.S = JSON.parse(saved);
    await E.crowdAttach();
    assert.equal(reads, 0, 'no server read');
    assert.ok(E._crowd && E._crowd.K, 'the kept copy is restored');
    assert.equal(E.crowdCur(), E._crowd, 'and used');
    // another device's state names a copy this one does not hold and knows nothing kept here: the server is asked
    const other = JSON.parse(saved); other.crowd.snap = { id: 'b-copy', t: 0, ct: 0, kept: null };
    E._crowd = null; E.S = other;
    await E.crowdAttach();
    assert.ok(reads >= 1, 'the server is asked for the copy the state names');
  } finally { E.XC.token = null; }
});

test('IndexedDB that stops keeping copies while the server gets newer ones: the next start asks the server', async () => {
  const idb = fakeIdb();
  const E = engine({ n0: 300, extra: { indexedDB: idb.indexedDB, DecompressionStream: globalThis.DecompressionStream,
    CompressionStream: globalThis.CompressionStream, Blob, Response, TextEncoder, TextDecoder } });
  launch(E);
  const rt = E.crowdCur(), tick = () => new Promise(r => setTimeout(r, 30)), warn = console.warn; console.warn = () => {};
  try {
    E.run(E.S.simClock + 3600000); E.crowdPersist(rt, false);
    for (let i = 0; i < 100 && !E.S.crowd.snap.kept; i++) await tick();   // (compressing it takes longer when the whole suite runs at once)
    assert.ok(E.S.crowd.snap.kept, 'one copy kept');
    // from here puts never land (a full disk), and a newer copy reaches the server
    idb.hold = true;
    E.ctx.fetch = async (url, o) => ({ ok: true, status: 200, headers: { get: () => null } });
    E.XC.token = 'tok'; E.XC.sid = 's1';
    E.run(E.S.simClock + 600000); E.crowdPersist(rt, true); await E.crowdUploadSettled(60000);
    assert.equal(E.S.crowd.snap.kept, null, 'the kept mark goes: the server has newer');
    const saved = JSON.stringify(E.S);
    let reads = 0;
    E.ctx.fetch = async () => { reads++; return { ok: false, status: 404, headers: { get: () => null } }; };
    E._crowd = null; E.S = JSON.parse(saved);
    await E.crowdAttach();
    assert.ok(reads >= 1, 'the next start asks the server');
  } finally { console.warn = warn; E.XC.token = null; }
});

// 2026-12-17 (owner): a young broker - few clients who grow in number, people with their own lots, top-ups, a ranking of everyone
test('a new broker starts with few clients and grows along its ramp', () => {
  const E = engine({ n0: 100, ramp: 600 }); launch(E);
  assert.equal(E.S.cap.crowd.n, 100);
  E.run(E.S.simClock + 15 * DAY);
  const n = E.crowdCur().K.activeN();
  assert.ok(n >= 400 && n <= 800, 'clients after the ramp: ' + n);
});

test('people trade their own lots: most vary them', () => {
  const E = shared(), K = E.crowdCur().K, A = K.arrays;
  let withDeals = 0, varied = 0;
  for (let i = 0; i < K.top; i++) {
    if (A.st[i] !== 1) continue;
    const d = K.profile(i).deals; if (d.length < 3) continue;
    withDeals++; if (new Set(d.map(x => x.lots)).size > 1) varied++;
  }
  assert.ok(withDeals > 100, 'traders with deals: ' + withDeals);
  assert.ok(varied / withDeals > 0.5, 'varied lots: ' + varied + ' / ' + withDeals);
});

test('a martingale adds bigger lots to a losing position: its deals show the entries and the grown size', () => {
  // the kernel alone, every client a martingale (mix), on a choppy market
  const E = engine({ n0: 50, crowd: false });
  const K = E.crowdKernel(Object.assign({}, E.CROWD_OPT, { seed: 31, N0: 300, cap: 400, mix: [0, 0, 0, 0, 0, 0, 1, 0, 0], hsOf: E.crowdHs, ramp: null }));
  let t = Date.UTC(2026, 10, 2), x = 99, g = 4000, e = 1.1, b = 9000;
  const r = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  K.init(t); K.startFresh(t);
  for (let d = 0; d < 6; d++) {
    const g0 = g;
    for (let k = 0; k < 4320; k++) {
      t += 20000; g += (r() - 0.5) * 2.4; e += (r() - 0.5) * 0.00015; b += r() < 0.002 ? 40 : -0.05;
      K.observe(t, 0, g + .3, g - .3, g + .5, g - .1, g - .1, g + .1, 0);
      K.observe(t, 1, e + 2e-5, e - 2e-5, e + 3e-5, e - 1e-5, e - 1e-5, e + 1e-5, 0);
      K.observe(t, 2, b, b, b + 1, b + 1, b, b + 1, 0);
      K.evaluate(t, 0, { to: Infinity, id: 0 });
    }
    K.night({ dc: 1, wd: d % 7, mult: 1 }); K.endOfDay(t, g / g0 - 1); K.dayMark(d + 1);
  }
  let one = 0, many = 0, lotsOne = 0, lotsMany = 0, deep = 0;
  for (let i = 0; i < K.top; i++) {
    const p = K.profile(i); if (!p || p.arch !== 6) continue;
    for (const d of p.deals) { if (d.lv > 1) { many++; lotsMany += d.lots; if (d.lv >= 3) deep++; } else { one++; lotsOne += d.lots; } }
  }
  assert.ok(many > 20 && deep > 5, 'deals with adds: ' + many + ', with 3+ entries: ' + deep);
  assert.ok(lotsMany / many > 1.5 * lotsOne / Math.max(1, one), 'more entries, more lots: ' + (lotsMany / many).toFixed(3) + ' vs ' + (lotsOne / Math.max(1, one)).toFixed(3));
});

test('every client\'s money is on record: the first deposit, and top-ups and withdrawals as they come', () => {
  const E = shared(), K = E.crowdCur().K, A = K.arrays;
  let firsts = 0, tops = 0, outs = 0, n = 0;
  for (let i = 0; i < K.top; i++) { if (A.st[i] !== 1) continue; n++; const m = K.profile(i).money;
    if (m.some(x => x.k === 1)) firsts++; tops += m.filter(x => x.k === 2).length; outs += m.filter(x => x.k === 3).length; }
  assert.ok(firsts / n > 0.9, 'a first deposit on record: ' + firsts + ' / ' + n);
  assert.ok(tops + outs > 0, 'top-ups ' + tops + ', withdrawals ' + outs);
  let i0 = 0; while (A.st[i0] !== 1) i0++;
  assert.ok(K.profile(i0).money.every(x => x.t > 0 && x.a > 0));
});

test('the ranking holds everyone, the losers too, best first or worst first', () => {
  const E = shared();
  E.crowdBoardsNow(E.crowdCur());
  const best = E.crowdRankList(2, 0, false, 100000), worst = E.crowdRankList(2, 0, true, 100000), b = E.S.crowd.boards[2 * 4];
  assert.equal(best.n, b.n, 'the same clients as the stored board'); assert.equal(best.m, b.m);
  assert.equal(best.rows.length, best.m, 'everyone');
  // (since 2026-12-23 a place takes closed deals: the ranked ones first, n of them, then the ones without a place)
  const ranked = L => L.rows.filter(r => r[4]), rest = L => L.rows.filter(r => !r[4]);
  assert.equal(ranked(best).length, best.n); assert.deepEqual(best.rows.slice(0, best.n), ranked(best)); assert.ok(best.n > 100);
  for (const g of [ranked(best), rest(best)]) for (let k = 1; k < g.length; k++) assert.ok(g[k - 1][1] >= g[k][1]);
  assert.ok(ranked(best).some(r => r[1] < 0), 'losers are in it');
  assert.equal(worst.rows[0][1], best.rows[best.n - 1][1], 'worst first starts where best first ends');
  for (const g of [ranked(worst), rest(worst)]) for (let k = 1; k < g.length; k++) assert.ok(g[k - 1][1] <= g[k][1]);
  assert.deepEqual(b.top[0], best.rows[0]);
  assert.ok(b.bot && b.bot.length && b.bot[0][1] <= b.top[b.top.length - 1][1], 'a mirror gets the 30 worst too');
});

test('a population of the old model is started anew: its part of the capital goes in one row', () => {
  const E = engine({ n0: 300 }); launch(E); E.run(E.S.simClock + 2 * DAY);
  const gen0 = E.S.crowd.gen, cr = E.S.cap.cr, eff = -(cr.pl + cr.swap - cr.comm + cr.nbp), c0 = E.capC();
  assert.ok(eff !== 0, 'the old crowd moved the capital');
  E.S.crowd.v = 1;                                                // (a state from before 2026-12-17)
  E.clock.now += 5000; E.crowdStep();
  assert.ok(E.S.crowd.v === 2 && E.S.crowd.gen !== gen0, 'a new population');
  assert.equal(E.S.cap.crowd.n, 300, 'its first clients');
  const row = E.S.cap.log.find(l => l.k === 'crreset');
  assert.ok(row, 'one row');
  assert.equal(row.d, -eff);
  assert.equal(E.capC(), c0 - eff, 'the capital without the old crowd\'s part');
});

// owner 2026-12-17: «люди, которых боятся брокеры» - in profit over time, unmarked, beaten when the owner turns the market
test('the readers of the market: about 3 %, unmarked (trend, swing or scalper), the big-betting ones bring more', () => {
  const E = shared(), K = E.crowdCur().K, A = K.arrays;
  let n = 0, rd = 0, big = 0, depBig = 0, depAll = 0;
  for (let i = 0; i < K.top; i++) {
    if (A.st[i] !== 1) continue; n++; depAll += A.dep0[i];
    if (!A.edge[i]) continue; rd++;
    assert.ok([1, 2, 5].includes(A.arch[i]), 'an archetype of its own kind: ' + A.arch[i]);
    if (A.edge[i] === 1) { big++; depBig += A.dep0[i]; }
  }
  assert.ok(rd / n > 0.015 && rd / n < 0.05, 'readers: ' + rd + ' / ' + n);
  assert.ok(big > 0 && depBig / big > 1.5 * depAll / n, 'the big ones bring more');
  // the screens show them as anyone else: the profile has no field of its own for it
  const i = [...Array(K.top).keys()].find(j => A.st[j] === 1 && A.edge[j]);
  assert.ok(!('edge' in E.crowdProfile(A.id[i])));
});

test('a reader wins while the market goes its read\'s way, and loses when the price is driven against it', () => {
  const run = against => {
    const E = engine({ n0: 50, crowd: false });
    const K = E.crowdKernel(Object.assign({}, E.CROWD_OPT, { seed: 41, N0: 400, cap: 500, pEdge: 1, hsOf: E.crowdHs, ramp: null }));
    let t = Date.UTC(2026, 10, 2), x = 7, g = 4000;
    const r = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
    K.init(t); K.startFresh(t);
    const L0 = JSON.parse(JSON.stringify(K.LED));
    for (let d = 0; d < 8; d++) {
      const g0 = g;
      for (let k = 0; k < 4320; k++) {
        t += 20000; g += (r() - 0.5) * 1.2 + 0.012;                // a market that rises ($50 a day) under its noise
        K.setEdge(0, against ? -1 : 1); K.setEdge(1, 0);            // the read: up (or, the owner turning it, down)
        K.observe(t, 0, g + .3, g - .3, g + .5, g - .1, g - .1, g + .1, 0);
        K.observe(t, 1, 1.1, 1.1, 1.1001, 1.1001, 1.1, 1.1001, 0);
        K.observe(t, 2, 9000, 9000, 9001, 9001, 9000, 9001, 0);
        K.evaluate(t, 0, { to: Infinity, id: 0 });
      }
      K.night({ dc: 1, wd: d % 7, mult: 1 }); K.endOfDay(t, g / g0 - 1); K.dayMark(d + 1);
    }
    return { gross: -(K.LED.gross - L0.gross), opens: K.LED.opens };   // (the clients' own result: LED.gross is the house's side)
  };
  const withIt = run(false), against = run(true);
  assert.ok(withIt.opens > 200 && against.opens > 200, 'they traded: ' + withIt.opens + ', ' + against.opens);
  assert.ok(withIt.gross > 0, 'with the market: in profit (' + (withIt.gross / 100).toFixed(0) + ' USD)');
  assert.ok(against.gross < 0, 'against it: at a loss (' + (against.gross / 100).toFixed(0) + ' USD)');
});

test('a new account and a reset open with an empty account; the owner\'s first deposit is a client deposit of the capital', () => {
  // owner 2026-12-17: «0$ должно быть, человек сам пополнять должен в настройках»
  const F = engine({ n0: 50, crowd: false }), S0 = F.freshState();
  assert.equal(S0.account.balance, 0); assert.equal(S0.account.initialBalance, 0);
  assert.ok(source.includes('S = typeof freshState === "function" ? freshState() : DEFAULTS();   // (an empty account: tests slice resetAll alone)\n  seedMarket();\n  saveNow();'), 'the reset starts from it');
  assert.equal((source.match(/freshState\(\) : DEFAULTS\(\); seedMarket\(\);/g) || []).length, 2, 'and a new account with nothing on the server');
  F.S = S0; F.S.trading.slippageOn = false; F.seedMarket(); launch(F);
  const dep0 = F.S.cap.dep, c0 = F.capC();
  F.accountFunds('deposit', 500);
  assert.equal(F.S.account.balance, 500);
  assert.equal(F.S.cap.dep - dep0, 50000, 'a client deposit, in cents');
  assert.equal(F.capC(), c0, 'the capital does not change with a client\'s own money');
});

test('a young broker\'s ranking shows the clients trading now, before their first deal closes', () => {
  // owner 2026-12-17: «если трейдеров 200, почему их не видно»
  const E = engine({ n0: 300 }); launch(E);
  E.run(E.S.simClock + 3 * 3600000);
  const K = E.crowdCur().K, A = K.arrays;
  let open = 0, openNoDeal = 0;
  for (let i = 0; i < K.top; i++) if (A.st[i] === 1 && A.psym[i] >= 0) { open++; if (!A.nTr[i]) openNoDeal++; }
  assert.ok(openNoDeal > 0, 'clients with an open position and no closed deal yet: ' + openNoDeal);
  for (const per of [0, 1, 2]) {
    const L = E.crowdRankList(per, 0, false, 100000);
    assert.ok(L.m >= open && L.rows.length === L.m, 'period ' + per + ': everyone trading is listed (' + L.m + ' of ' + open + ' with positions)');
    assert.ok(L.need >= 1 && L.need <= 2, 'on the first day one closed deal gives a place, past its midnight two: ' + L.need); assert.ok(L.rows.filter(r => !r[4]).length >= openNoDeal, 'the others stand after them, without one yet');
  }
  E.crowdBoardsNow(E.crowdCur());
  assert.ok(E.S.crowd.boards[0].top.length > 0, 'the stored board has them too');
});
