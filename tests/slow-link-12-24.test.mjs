// A LINK THAT HANGS OR IS SLOW, a copy on the device that cannot be read, an order refused for its margin (the audit of 2026-12-24, second
// round: f16-4, f16-9, f16-12, r13-6): what is said is what happened, and there is always a way on.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { source, section, engine } from './lib/engine.mjs';

const L = (m, ...v) => String(m).replace(/\{(\d+)\}/g, (_, n) => v[n]);
// one clock for timers, promises between them
function clock() {
  let now = 0, id = 0; const q = new Map();
  const set = (f, ms) => { q.set(++id, { at: now + Math.max(0, ms || 0), f, n: id }); return id; };
  return { set, off: k => q.delete(k), get now() { return now; },
    async go(ms) { const end = now + ms; for (;;) { for (let i = 0; i < 12; i++) await null; let n = null; for (const [k, x] of q) if (x.at <= end && (!n || x.at < n.at || (x.at === n.at && x.n < n.n))) n = { ...x, k }; if (!n) break; q.delete(n.k); now = n.at; n.f(); } now = end; for (let i = 0; i < 12; i++) await null; } };
}
function env(extra = {}) {
  const C = clock(), said = [];
  const c = vm.createContext({ L, console, Date: { now: () => C.now }, setTimeout: C.set, clearTimeout: C.off, performance: { now: () => C.now }, Promise, AbortController, JSON,
    XC: { token: 'tok', rev: 7, online: true, booted: true, follower: false, sid: 'a' }, S: {}, toast: (k, m) => said.push([k, m]), syncBadge() {}, xcResync() {}, xcSession: () => c.XC.token, xcSessionCurrent: s => c.XC.token === s, ...extra });
  return { c, C, said };
}

test('«Синхронизация» says «Сохранено» when the server has answered, not 0.9 s after the tap; a failed one says so (r13-6)', async () => {
  const code = section('async function xcPushSettled(ms){', 'async function xcApi(') + 'const _a = {}, act = (k, f) => { _a[k] = f; };' + section('  act("syncnow", async () => {', '  // 2026-12-15 (interaction-1): the logout is') + '; this.tap = _a.syncnow;';
  for (const [ms, ok] of [[6000, true], [3000, false]]) {
    const { c, C, said } = env();
    c.xcPushState = () => { c.XC._inflight = true; const p = c.XC._pushP = new Promise(r => C.set(r, ms)).then(() => { if (c.XC._pushP === p) c.XC._pushP = null; c.XC._inflight = false; c.XC.online = ok; if (ok) c.XC.rev++; }); };
    vm.runInContext(code, c);
    c.tap(); c.tap();
    await C.go(ms - 500); assert.deepEqual(said, [['', 'Синхронизация…']], 'nothing yet, and one tap at a time');
    await C.go(1500); assert.deepEqual(said.at(-1), ok ? ['g', 'Сохранено в облако'] : ['o', 'Нет связи с сервером']); assert.equal(said.length, 2);
    assert.equal(c.XC._syncing, false);
  }
});

test('the sign-in\'s requests have a limit: a link that hangs ends in «Нет связи с сервером» (f16-4)', async () => {
  const { c, C } = env({ fetch: (p, o) => new Promise((_, no) => { if (o.signal) o.signal.addEventListener('abort', () => no(new Error('aborted'))); }) });
  vm.runInContext('async function xcFinalPush(){} function xcSessionLost(){}' + section('async function xcApi(method, path, body, keep){', 'function xcSetSession(res){') + '; this.api = xcApi;', c);
  c.XC.token = null; c.XC.booted = false; let e = null;
  c.api('POST', '/api/auth/login', { email: 'a@example.test', password: 'x' }).catch(x => { e = x; });
  await C.go(19000); assert.equal(e, null); await C.go(2000); assert.ok(e); assert.equal(e.message, 'Нет связи с сервером'); assert.equal(e.status, 0);
  // the market's own requests, once it plays, are as they were
  c.XC.booted = true; let f = null; c.api('PUT', '/api/state', {}).catch(x => { f = x; }); await C.go(60000); assert.equal(f, null);
});

test('signing out on a link that hangs: after three seconds it can be left, at the latest it goes by itself; the next account\'s lease is not touched (f16-4)', async () => {
  const sec = section('  const doLogout = async ()=>{', '  act("logout", ()=>{') + '; this.out = doLogout;';
  for (const how of ['tap', 'wait', 'quick']) {
    const did = [], btn = {}, { c, C } = env({ _simBusy: null, xcPushState() {}, stopLoop: () => did.push('stop'), screenAuth: m => did.push(m), document: { getElementById: () => btn }, modalEl: null });
    c.openSheet = h => { did.push('sheet'); assert.match(h, /Выйти сейчас/); c.modalEl = {}; }; c.closeModal = () => { did.push('close'); c.modalEl = null; }; c.xcClearSession = () => { c.XC.token = null; c.XC._leaving = false; did.push('clear'); };
    c.xcApi = () => new Promise(r => { if (how === 'quick') C.set(r, 900); });
    vm.runInContext('let _authMode = "";' + sec, c); c.out();
    if (how === 'quick') { await C.go(1000); assert.deepEqual(did, ['clear', 'stop', 'Вы вышли из аккаунта']); await C.go(60000); assert.equal(did.length, 3, 'no window after it'); continue; }
    await C.go(2900); assert.deepEqual(did, []); await C.go(300); assert.deepEqual(did, ['sheet']);
    if (how === 'tap') btn.onclick(); await C.go(how === 'tap' ? 10 : 50000);
    assert.deepEqual(did, ['sheet', 'close', 'clear', 'stop', 'Вы вышли из аккаунта'], how);
  }
  // the last save still waiting when another account has signed in: it sends nothing more
  const sent = [], { c, C } = env({ _loopRunning: false, crowdUploadSettled: async () => {}, stopLoop() {} });
  c.XC._inflight = true; c.XC._pushP = new Promise(r => C.set(r, 9000)); c.xcApi = (...a) => { sent.push(a[2].op); return Promise.resolve(); }; c.xcPushState = () => sent.push('push');
  vm.runInContext(section('async function xcPushSettled(ms){', 'async function xcApi(') + section('async function xcFinalPush(){', '\n}\n') + '\n}; this.f = xcFinalPush;', c);
  const p = c.f(); await C.go(2000); c.XC.token = 'another'; c.XC._inflight = false; await C.go(30000); await p; assert.deepEqual(sent, []);
});

test('a copy on the device with a part of it missing is put aside: the older one, else the server\'s (f16-12)', () => {
  const mk = (disk, raw) => {
    const warned = [], c = vm.createContext({ console: { warn: m => warned.push(m) }, S: null, LS_KEY: 'xc_state_u', XC: { uid: 'u' }, XD: { rec: disk ? { key: 'xc_state_u', at: 9, js: JSON.stringify(disk) } : null },
      localStorage: { getItem: k => k.endsWith('_at') ? '5' : raw ? JSON.stringify(raw) : null }, migrateState() { if (!c.S.market) throw new TypeError("Cannot read properties of undefined (reading 'initialBid')"); } });
    vm.runInContext('let _xcCacheSync = null, _xcCacheLost = false;' + section('function xcLoadOwnCache(rev){', '\n}\n') + '\n}; this.load = xcLoadOwnCache;', c);
    return { c, warned };
  };
  const good = { version: 3, market: {}, sync: { uid: 'u', rev: 4 } }, bad = { version: 3, sync: { uid: 'u', rev: 4 } };
  let r = mk(bad, null); assert.equal(r.c.load(), false); assert.equal(r.c.S, null); assert.equal(r.warned.length, 1);
  r = mk(bad, good); assert.equal(r.c.load(), true); assert.ok(r.c.S.market);
  r = mk(good, bad); assert.equal(r.c.load(4), true); assert.equal(mk(good, null).c.load(5), false); assert.equal(mk({ ...good, sync: { uid: 'x' } }, good).c.load(), false, 'another account\'s copy is no reason to look further');
});

test('an order with no margin for it leaves the ticket open with all that was typed (f16-9)', () => {
  const E = engine({ crowd: false }), S = E.S; delete S.genTo; S.market.forceOpen = true; S.account.balance = 10; S.ui.lot = 5;
  E.ev(`globalThis._did = []; closeModal = () => _did.push('close'); setTimeout = () => _did.push('later'); globalThis.glassOn = () => false; globalThis.execPill = () => _did.push('pill'); globalThis.lotsTxt = v => fmt(v, 2);
    globalThis.EXEC_MS = 260; globalThis.OT = null; globalThis.OT_PEND = { limit: 'limit' };
    globalThis._api = (() => { ${section('const otUnit =', 'function sheetWarm(){')} ${section('const pipSz =', 'function openTicket(){')} ${section('function otDefEntry(){', '/* writes what changed')} ${section('function otPlace(){', '/* ---------- position detail')} return { otNew, otPlace }; })()`);
  const G = E.ev('globalThis'), T = G.OT = G._api.otNew(); T.sl.on = true; T.sl.pips = 250;
  G._api.otPlace(); assert.deepEqual([...G._did], []); assert.match(E.log.toasts.at(-1)[1], /Недостаточно свободной маржи/); assert.equal(G.OT, T); assert.equal(T.sl.pips, 250); assert.ok(!T.busy);
  S.account.balance = 100000; G._api.otPlace(); assert.deepEqual([...G._did], ['close', 'pill', 'later'], 'with the margin it goes as before');
});
