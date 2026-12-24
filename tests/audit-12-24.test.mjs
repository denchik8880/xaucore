// THE AUDIT OF 2026-12-24, its most important findings (numbers as in .devtools/audit-2026-12-24): each test fails on e07289c.
//   1, 2   a trade that reached the next device in the last frame alone kept its number free: the next trade got it too, and
//          closing the one closed the other
//   3, 59  a jump whose traders' Worker is slower than the engine: everything the traders did was dropped after 60 s, the bar
//          stood at 100 %, a stop did nothing and nobody kept the lease
//   4, 61  the tap that opens a window out of a menu closed it again
//   5      the instrument changed in the order ticket left the page under it with the old name over the new one's prices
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
  + section('function xcLiveFrame(){', '/* Turn this tab')
  + section('function xcFold(r){', '// force: now. calm:')
  + section('function tjSummary(r, stopped){', '/* SIMULATION ACCELERATOR');
const NOW = Date.UTC(2026, 11, 2, 14, 37, 0), DAY = 86400000;
const plain = v => JSON.parse(JSON.stringify(v));

// ONE CLOCK FOR THE PAGE AND ITS WORKER: a slice of the engine takes 6 ms of it, a record costs the Worker `cost` ms
function world() {
  let now = 0, id = 0; const q = new Map();
  const at = (ms, f) => { q.set(++id, { at: now + Math.max(0, ms || 0), f, n: id }); return id; };
  return { get now() { return now; }, at, off: k => q.delete(k),
    async run(done, limit = 36e5) { while (!done()) { let n = null; for (const x of q.values()) if (!n || x.at < n.at || (x.at === n.at && x.n < n.n)) n = x; assert.ok(n, 'something is still to come'); assert.ok(n.at < limit, 'it ends'); q.delete(n.n); now = Math.max(now, n.at); n.f(); await null; await null; await null; } } };
}
function engine({ seed = 11, n0 = 300, crowd = true, cost = 0, mute = Infinity, token = null } = {}) {
  let x = (seed * 2654435761) >>> 0, perf = 0;
  const math = Object.create(Math); math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const W = world(), RealDate = Date, log = { push: [], toasts: [], sheets: [], records: 0, warned: [] };
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(NOW + W.now); else super(...v); } static now() { return NOW + W.now; } }
  const env = {
    Math: math, Date: FD, console: { log() {}, error: console.error, warn: (...a) => log.warned.push(a.join(' ')) }, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: k => k === 'xc_lang' ? 'ru' : null, setItem() {}, removeItem() {} }, XC: { token, follower: false, sid: 'one' }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {}, hidden: false }, toast: (k, m) => log.toasts.push([k, m]), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet: h => log.sheets.push(h), xcPushState: () => log.push.push(W.now), xcSession: () => ({}), xcSessionCurrent: () => false,
    performance: { now: () => ++perf }, setTimeout: (f, ms) => W.at(ms, f), clearTimeout: k => W.off(k), requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: () => 0, clearInterval() {}, fetch() { throw new Error('no network'); }, escHtml: v => v, dayStart: v => v,
    crypto: { getRandomValues: a => { a[0] = 0x5eed5eed + seed; return a; } },
    MessageChannel: class { constructor() { const c = this; this.port1 = { onmessage: null, close() {} }; this.port2 = { close() {}, postMessage() { W.at(6, () => c.port1.onmessage && c.port1.onmessage()); } }; } },
  };
  // the app's own Worker source, one message after another, `cost` ms a record; after `mute` records it says nothing more
  const wk = { src: '' };
  if (cost) Object.assign(env, {
    Blob: class { constructor(p) { wk.src = p.join(''); } }, URL: { createObjectURL: () => 'blob:crowd', revokeObjectURL() {} },
    Worker: class {
      constructor() { const self = { postMessage: m => { if (!this.dead && log.records <= mute) this.onmessage({ data: m }); } }; this.free = 0; this.ctx = vm.createContext({ self, Math, console }); vm.runInContext(wk.src, this.ctx); this.self = self; }
      postMessage(m) { const n = m.recs ? m.n / 40 : 0; this.free = Math.max(this.free, W.now) + n * cost; W.at(this.free - W.now, () => { if (this.dead) return; log.records += n; if (log.records <= mute) this.self.onmessage({ data: m }); }); }
      terminate() { this.dead = true; }
    } });
  const ctx = vm.createContext(env);
  let code = CORE.replace('function calWanted(){ return true; }', 'function calWanted(){ return false; }').replace('const CROWD_N0 = 200,', `const CROWD_N0 = ${n0},`).replace('ramp: { n: 10000, days: 50 }', `ramp: { n: ${n0}, days: 50 }`);
  if (!crowd) code = code.replace('function crowdNew(t){', 'function crowdNew(t){ return null;');
  vm.runInContext(code + `
    var _loopRunning = true; save = () => {}; saveNow = () => {}; histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, get W(){ return _crowd; }, DEFAULTS, seedMarket, simOpen, simClose, simAdvance, simEnter, simLeave, simJump, migrateState, acctMigrate, stateJSON,
      openPosition, closePosition, addPending, cancelPending, xcLiveFrame, xcApplyLive, xcFold, acctCreate, setAcctView, allBooks, crowdNew, crowdCur, capC, tjSummary,
      wrap(){ const f = crowdSimBegin; crowdSimBegin = () => { const R = f(); if(R) E.R = R; return R; }; } };`, ctx);
  const E = ctx.E;
  Object.assign(E, { world: W, log, XC: ctx.XC });
  E.S = E.DEFAULTS(); E.S.trading.slippageOn = false; E.seedMarket();
  return E;
}
// a market that opens where its history would begin (the month is not played: nothing here needs it), its first clients come
function launched(o) {
  const E = engine(o);
  delete E.S.genTo;
  if (o.crowd !== false) E.crowdNew(E.S.simClock);
  E.wrap(); return E;
}
// a state as the server keeps it, on another device
const device = state => { const E = engine({ crowd: false, seed: 77 }); E.S = plain(state); E.migrateState(); return E; };

/* ---------------- 1, 2: numbers ---------------- */
const trader = () => { const E = launched({ crowd: false, seed: 5 }); E.S.market.forceOpen = true; E.S.account.balance = E.S.account.initialBalance = 100000; E.id2 = E.acctCreate({ cur: 'USD', balance: 50000 }).id; E.setAcctView('1', true); return E; };
const ids = (E, k) => plain(E.allBooks().flatMap(b => b[k].map(x => x.id))), once = a => assert.equal(new Set(a).size, a.length, 'each number once: ' + a.join());

test('1, 2: the driving device is killed a second after a trade: whoever goes on from its last frame never gives that number out again', () => {
  const A = trader();
  A.openPosition('buy', .1, {}); A.S.sync = { uid: 'u', rev: 3, at: Date.UTC(2026, 11, 2) };
  const copy = plain(A.S);                                             // what the server holds: position #1
  const p = A.openPosition('buy', .21, {}), o = A.addPending({ type: 'buy_limit', volume: .1, price: A.S.price.mid - 40 });
  A.S.simClock += 3000; const frame = plain(A.xcLiveFrame());          // the frame went up, the state did not; then the app is killed
  const B = device(copy);
  assert.equal(B.xcFold({ live: frame }), true);
  assert.ok(ids(B, 'positions').includes(p.id) && ids(B, 'pendings').includes(o.id), 'the trades of the last second are there');
  const mine = B.openPosition('sell', .33, { acct: A.id2 }), more = B.openPosition('sell', .05, {}), ord = B.addPending({ type: 'sell_limit', volume: .1, price: B.S.price.mid + 40 });
  once(ids(B, 'positions')); once(ids(B, 'pendings'));
  assert.ok(![1, p.id].includes(mine.id) && more.id !== mine.id);
  // …so what is tapped is what is closed
  B.closePosition(mine.id, 'manual');
  assert.deepEqual(plain(B.S.books[A.id2].history.map(h => [h.id, h.side, h.volume])), [[mine.id, 'sell', .33]]);
  assert.ok(B.S.positions.some(x => x.id === p.id), 'the other account\'s trade is still open');
  B.cancelPending(ord.id);
  assert.deepEqual(plain(B.S.pendings.map(x => [x.id, x.type])), [[o.id, 'buy_limit']], 'the order cancelled is the one tapped');
});

test('1, 2: a trade opened AND closed in those seconds is in no list of open ones - its number is taken all the same', () => {
  const A = trader(); A.S.sync = { uid: 'u', rev: 3, at: 1 }; const copy = plain(A.S);
  const p = A.openPosition('buy', .1, {}), o = A.addPending({ type: 'buy_limit', volume: .1, price: A.S.price.mid - 40 });
  A.closePosition(p.id, 'manual'); A.cancelPending(o.id); A.S.simClock += 3000;
  const B = device(copy); B.xcFold({ live: plain(A.xcLiveFrame()) });
  assert.ok(B.openPosition('sell', .1, {}).id > p.id, 'the history has it: the deal screen finds a deal by its number');
  assert.ok(B.addPending({ type: 'buy_limit', volume: .1, price: B.S.price.mid - 41 }).id > o.id, 'an order asked to be cancelled by its number a moment ago is not the new one');
  // a frame of a phone that has not been updated yet carries no counter: its trades are counted
  const old = plain(A.xcLiveFrame()); delete old.seq; const C = device(copy); C.xcFold({ live: old });
  assert.ok(C.openPosition('sell', .1, {}).id > p.id);
});

test('1, 2: two trades saved under one number before this are told apart when the state is read, the same on every device', () => {
  const A = trader(); A.openPosition('buy', .1, {}); A.openPosition('buy', .2, {}); A.openPosition('sell', .3, { acct: A.id2 });
  A.addPending({ type: 'buy_limit', volume: .1, price: A.S.price.mid - 40 }); A.addPending({ type: 'sell_limit', volume: .2, price: A.S.price.mid + 40 });
  const s = plain(A.S); s.positions[1].id = 60; s.books[A.id2].positions[0].id = 60; s.positions[0].id = 7; for (const o of s.pendings) o.id = 4; s.seq = { pos: 60, ord: 4, evt: s.seq.evt };
  const B = device(s), C = device(s);
  once(ids(B, 'positions')); once(ids(B, 'pendings'));
  assert.equal(B.S.positions[1].id, 60, 'the first keeps it'); assert.equal(B.S.books[A.id2].positions[0].id, 61); assert.deepEqual(plain(B.S.pendings.map(o => o.id)), [4, 5]);
  assert.deepEqual(ids(B, 'positions'), ids(C, 'positions'));
  const was = JSON.stringify(ids(B, 'positions')); B.acctMigrate(); B.migrateState(); assert.equal(JSON.stringify(ids(B, 'positions')), was, 'read again: nothing changes');
  assert.ok(B.openPosition('buy', .1, {}).id === 62 && B.addPending({ type: 'buy_limit', volume: .1, price: B.S.price.mid - 41 }).id === 6);
  // a healthy state is left as it is
  const h = trader(); h.openPosition('buy', .1, {}); const seq = JSON.stringify(h.S.seq); h.acctMigrate(); assert.equal(JSON.stringify(h.S.seq), seq);
});

test('1, 2: a mirror shows the driving device\'s numbers as they are, whatever they are', () => {
  const A = trader(); A.openPosition('buy', .1, {}); const M = device(A.S); M.XC.follower = true;
  const f = plain(A.xcLiveFrame()); f.positions.push({ ...f.positions[0], volume: .2 });
  M.xcApplyLive(f);
  assert.deepEqual(plain(M.S.positions.map(p => p.id)), [1, 1], 'a close asked for here must mean the same trade there');
});

test('a trade made while the market is paused (its clock stands) is not lost with a killed device either; an older frame never undoes a newer copy', () => {
  const A = trader(); A.openPosition('buy', .1, {}); A.S.sync = { uid: 'u', rev: 3, at: NOW + 1000 }; const copy = plain(A.S);
  A.closePosition(1, 'manual');
  const f = plain(A.xcLiveFrame()); assert.equal(f.simClock, copy.simClock, 'PAUSE');
  f.at = NOW + 2000; const B = device(copy); assert.equal(B.xcFold({ live: f }), true); assert.equal(B.S.positions.length, 0, 'closed there, closed here');
  f.at = NOW + 500; const C = device(copy); assert.equal(C.xcFold({ live: f }), false); assert.equal(C.S.positions.length, 1);
  delete f.at; assert.equal(device(copy).xcFold({ live: f }), false, 'a phone that has not been updated: as before');
});

/* ---------------- 3, 59: the jump and its traders ---------------- */
const JUMP = 2 * DAY + DAY / 2;

test('3: however slow the traders\' Worker is, the jump waits for it and keeps all they did; the engine is never far ahead', async () => {
  // one record costs the Worker 60 ms: the jump takes it 11 minutes, the engine alone some seconds
  const E = launched({ cost: 60, token: 't' }), S = E.S, K = () => E.crowdCur().K, t0 = S.simClock, from = E.world.now, opens = K().LED.opens;
  let done = null, ahead = 0; const bar = [];
  E.simJump(t0 + JUMP, p => { bar.push([E.world.now - from, p]); ahead = Math.max(ahead, (E.R.sent - E.R.ack) / 40); }, { cancel: false }).then(r => { done = r; });
  await E.world.run(() => done);
  const took = E.world.now - from;
  assert.ok(took > 300000, 'minutes, not one: ' + Math.round(took / 1000) + ' s');
  assert.equal(done.crowdErr, null); assert.equal(E.R.err, null);
  assert.ok(K().LED.opens - opens > 100, 'the traders traded through it: ' + (K().LED.opens - opens));
  assert.ok(Math.abs(K().ct - S.simClock) < 60000, 'they are at the end of it with the market');
  const rows = S.cap.days.filter(d => d.t > t0); assert.ok(rows.length >= 1 && rows.every(d => d.cm > 0), 'their commission is in the closed days');
  assert.ok(ahead <= 2160 + 900, 'half a day ahead at most (and the slice that got there): ' + ahead);
  // the bar goes with the slower one: at half of the time it is about half way, not at 100 %
  const half = bar.filter(b => b[0] <= took / 2).at(-1)[1]; assert.ok(half > .25 && half < .85, 'half way: ' + half.toFixed(2));
  // 59: the saves on the way go on, and with them the lease (20 s): never a longer silence
  const push = E.log.push.filter(t => t >= from); let gap = 0; for (let i = 1; i < push.length; i++) gap = Math.max(gap, push[i] - push[i - 1]);
  assert.ok(push.length > 20 && gap < 15000, `${push.length} saves, ${gap} ms at most between two`);
  E.tjSummary(done, false); assert.doesNotMatch(E.log.sheets.at(-1), /расчёт прервался/);
});

test('3: «Остановить» works while the traders are behind: the jump ends where it is, as soon as they have caught up', async () => {
  const E = launched({ cost: 20 }), t0 = E.S.simClock, from = E.world.now, job = { cancel: false };
  let done = null, stop = 0;
  E.simJump(t0 + JUMP, () => { if (!stop && E.world.now - from > 60000) { stop = E.world.now; job.cancel = true; } }, job).then(r => { done = r; });
  await E.world.run(() => done);
  assert.ok(stop && E.S.simClock < t0 + JUMP - DAY / 4, 'stopped on the way');
  assert.ok(E.world.now - stop < 3060 * 20 + 3000, 'it ends when they have caught up: ' + (E.world.now - stop) + ' ms');
  assert.equal(done.crowdErr, null); assert.ok(Math.abs(E.crowdCur().K.ct - E.S.simClock) < 60000);
});

test('3: a Worker that says nothing any more is given up after some seconds: the market gets there, and the summary says what is missing', async () => {
  const E = launched({ cost: 5, mute: 2000 }), t0 = E.S.simClock, from = E.world.now, opens = E.crowdCur().K.LED.opens;
  let done = null; E.simJump(t0 + JUMP, null, { cancel: false }).then(r => { done = r; });
  await E.world.run(() => done);
  assert.ok(E.S.simClock >= t0 + JUMP && !done.failed); assert.ok(E.world.now - from < 90000, 'no minute of nothing: ' + (E.world.now - from));
  assert.equal(done.crowdErr, 'silent'); assert.equal(E.crowdCur().K.LED.opens, opens, 'nothing half done is kept');
  E.tjSummary(done, false); assert.match(E.log.sheets.at(-1), /Трейдеры в эти дни не торговали: расчёт прервался/);
});

/* ---------------- 4, 61: a window out of a menu ---------------- */
test('4, 61: the browser\'s own click of the tap that picked a row goes nowhere - the window it opened stays; the next tap is free', () => {
  const on = {}, win = { addEventListener: (t, f) => (on[t] ||= []).push(f) };
  const row = { click() { picked.push('row'); fire({ detail: 0, target: 'row' }); } }, picked = [];
  const s = { drag: { id: 7 }, tf: 1, host: {} };
  const ctx = vm.createContext({ window: win, document: { addEventListener() {} }, performance: { now: () => clock }, setTimeout: () => 0, Map, pkRow: () => row, pkAim() {}, pkOn() {}, pkKick() {}, glassTarget: () => null });
  let clock = 1000;
  vm.runInContext(section('const glassSkipped = new Map();', 'document.addEventListener("pointerdown", e => {\n  if(e.button > 0) return;\n  if(e.isPrimary) glassSkipped.clear();') + section('function pkUp(s, e, go){', '\n}\n') + '\n}\nthis.pkUp = pkUp; this.skipped = glassSkipped;', ctx);
  const fire = e => { let through = true; Object.assign(e, { preventDefault() {}, stopImmediatePropagation() { through = false; }, stopPropagation() { through = false; } }); for (const f of on.click) f(e); if (through) picked.push('click on ' + e.target); return through; };
  const realClick = row.click; row.click = () => { realClick(); clock += 900; };   // (a slow phone: the window takes its time)
  ctx.pkUp(s, { pointerId: 7, clientX: 1, clientY: 1 }, true);
  assert.deepEqual(picked, ['row', 'click on row'], 'the pick itself');
  clock += 40; assert.equal(fire({ detail: 1, pointerId: 7, target: 'the new window\'s shade' }), false, 'the tap is spent');
  ctx.skipped.clear();                                              // (the next touch goes down: the document's own pointerdown)
  assert.equal(fire({ detail: 1, pointerId: 8, target: 'a button of the window' }), true, 'the next tap works at once');
  // a browser whose click names no pointer (iPhone's before 18): the same
  Object.assign(s, { drag: { id: 9 }, tf: 1 }); ctx.pkUp(s, { pointerId: 9 }, true);
  assert.equal(fire({ detail: 1, target: 'shade' }), false);
  // nothing picked (let go off the menu): nothing is swallowed
  ctx.skipped.clear(); Object.assign(s, { drag: { id: 10 }, tf: 0 }); ctx.pkUp(s, { pointerId: 10 }, true);
  assert.equal(fire({ detail: 1, pointerId: 10, target: 'page' }), true);
});

test('4, 61: every menu with a drop and the drawer pick through that one place', () => {
  assert.match(section('document.addEventListener("pointerdown", e => {\n  if(e.button > 0) return;\n  if(e.isPrimary) glassSkipped.clear();', '\n}, {'), /glassSkipped\.clear\(\)/, 'a new touch frees the page');
  assert.equal(source.split('row.click()').length - 1, 1, 'one place picks a row');
  assert.match(section('function pkUp(s, e, go){', '\n}\n'), /row\.click\(\); \} finally \{ glassSkip\(\{ id: e\.pointerId \}\); \}/);
});

/* ---------------- 5: the ticket's instrument ---------------- */
test('5: the instrument changed in the ticket is the page\'s too: drawn again once the ticket is gone, glass on and off', () => {
  for (const G of [true, false]) {
    const did = []; let pick;
    const ctx = vm.createContext({ SYMS: ['XAUUSD', 'EURUSD'], S: { ui: { sym: 'XAUUSD' } }, OT: { G }, _dropMem: {}, otMenu: (a, items, cur, f) => { pick = f; }, curSym: () => ctx.S.ui.sym, setSym: v => { ctx.S.ui.sym = v; did.push('sym'); }, save: () => did.push('save'),
      closeModal: () => did.push('close'), openTicket: () => did.push('open'), otNew: () => ({ G }), otRefreshBody: () => did.push('body') });
    vm.runInContext(section('const otMenuSym = a =>', 'const otMenuTrig = a =>') + 'this.go = otMenuSym;', ctx);
    ctx.go('field'); pick('XAUUSD'); assert.deepEqual(did, [], 'the same one: nothing');
    pick('EURUSD');
    assert.equal(ctx.S._needRender, true, 'glass ' + G); assert.ok(did.includes('save'), 'and it is kept');
    assert.deepEqual(did.filter(x => x !== 'save'), G ? ['sym', 'body'] : ['sym', 'close', 'open']);
  }
  // (the page's frame draws it as soon as no window is open)
  assert.match(section('function uiFrame(){', '\n}\n'), /if\(S\._needRender && !modalEl && !typing && !held\)\{ S\._needRender = false; render\(\); return; \}/);
});
