// THE REAL ENGINE IN A vm, for tests: everything of the page's script from the languages to the UI, with a few of the account's sheets'
// functions, a seeded Math.random and ONE CLOCK for the page and its Worker (world). No screen, no network.
//   const E = engine({ seed, n0, crowd, cost, mute, token, real })     E.S  E.log.toasts / sheets / push / warned   E.world.run(() => done)
//   launched(o): a market open now, its first clients in      device(state): another device that has read this state
//   E.ev('code') runs in the page's own scope                 E.play(ms): the fast market for ms of the game
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const CORE = section('const LANGS =', '/* =========================================================================\n   UI')
  + section('function accountFunds(action, amount){', 'function acctFundsModal(kind){')
  + section('function walletLog(type, amount, note){', 'function walletAmountModal(kind){')
  + section('function closeAllNet(){', '/* ---------- ORDERS')
  + section('function modifyPending(id, price, sl, tp){', 'function openOrderModify(id){')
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
function engine({ seed = 11, n0 = 300, crowd = true, cost = 0, mute = Infinity, token = null, real = false, now = NOW } = {}) {
  let x = (seed * 2654435761) >>> 0, perf = 0;
  const math = Object.create(Math); math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const W = world(), RealDate = Date, log = { push: [], toasts: [], sheets: [], records: 0, warned: [] };
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(now + W.now); else super(...v); } static now() { return now + W.now; } }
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
  // (real: on the game's own calendar, weekends skipped at once)
  let code = (real ? CORE : CORE.replace('function calWanted(){ return true; }', 'function calWanted(){ return false; }')).replace('const CROWD_N0 = 200,', `const CROWD_N0 = ${n0},`).replace('ramp: { n: 10000, days: 50 }', `ramp: { n: ${n0}, days: 50 }`);
  if (!crowd) code = code.replace('function crowdNew(t){', 'function crowdNew(t){ return null;');
  vm.runInContext(code + `
    // (the real toast tells the phone that asked as well)
    { const say = toast; toast = (k, m, done) => { if (done && typeof remoteSaid === 'function') remoteSaid(k, m); else remoteRefused(k, m); say(k, m); }; }
    var _loopRunning = true; save = () => {}; saveNow = () => {}; histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, get W(){ return _crowd; }, DEFAULTS, seedMarket, simOpen, simClose, simAdvance, simEnter, simLeave, simJump, migrateState, acctMigrate, stateJSON,
      openPosition, closePosition, addPending, cancelPending, xcLiveFrame, xcApplyLive, xcFold, acctCreate, setAcctView, allBooks, crowdNew, crowdCur, capC, tjSummary,
      ev: s => eval(s), wrap(){ const f = crowdSimBegin; crowdSimBegin = () => { const R = f(); if(R) E.R = R; return R; }; } };`, ctx);
  const E = ctx.E;
  Object.assign(E, { world: W, log, XC: ctx.XC });
  E.S = E.DEFAULTS(); E.S.trading.slippageOn = false; E.seedMarket();
  E.play = ms => { const sm = E.simOpen(); E.simEnter(sm); try { E.simAdvance(E.S.simClock + ms, Infinity); } finally { E.simLeave(); } E.simClose(sm); };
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
export { source, section, CORE, NOW, DAY, plain, world, engine, launched, device };
