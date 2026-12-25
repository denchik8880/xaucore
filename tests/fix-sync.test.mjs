// THE SYNC FIXES (2026-12-14): boot with the API down, the unload save and the boot's reconcile, the hand-off on hide,
// hidden mirrors, a revoked session, the logout, the mirror's poll and screen, the server's caps, the server's words,
// blocked site storage, the status bar after the opening, and a reset on a mirror. The real functions are taken from
// public/index.html and run with mocked I/O; the API routes run on a temporary SQLite file (no network, no project DB).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Source section exists: ${start}`);
  return source.slice(a, b);
}
const HELPERS = section('function xcSession(){', 'async function xcApi(');
const API = section('async function xcApi(', 'function xcSetSession(res){');
const SESSION = section('function xcSetSession(res){', '/* ---- lease:');
const PUSH = section('function xcPushState(force, calm){', '/* Reliable save');
const BEACON = section('function xcPushBeacon(){', 'function syncBadge(){');
const POLL = section('async function xcPollLive(){', '/* Driver side: publish');
const SAFE = section('const _xcPtrs = new Map();', '/* Mirror heartbeat');
const TAKE = section('async function xcTakeOver(force){', 'function xcPushState(force, calm){');
const LIFE = section('let _lifecycleWired = false;', '/* start without a server');
const BOOT = section('function startOffline(){', '/* Coming back to a tab');
const INIT = section('// site data blocked', '// Async work belongs');
const OPEN = section('(function bootOpen(){', 'walletProbePhoto();');
const RESET = section('function resetAll(){', '/* ---------------- utils');

const turn = () => new Promise(resolve => setImmediate(resolve));
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await turn(); };
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
// a context with the given globals; `code` is run in it (top-level const/let are read back with get())
function run(code, globals = {}) {
  const timers = new Map();
  let id = 0;
  const ctx = {
    console, JSON, Math, Date, Promise, Set, Map, encodeURIComponent,
    setTimeout(fn, ms) { timers.set(++id, { fn, ms }); return id; }, clearTimeout(n) { timers.delete(n); },
    setInterval() { return ++id; }, clearInterval() {},
    L: (s, ...a) => String(s).replace(/\{(\d)\}/g, (_, i) => a[i]),
    ...globals,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, timers, get: name => vm.runInContext(name, ctx) };
}
const XC0 = over => ({ token: 'T', email: 'a@example.test', uid: 'U1', sid: 'tab-1', _session: 0, follower: false, rev: 0,
  lease: { mine: true }, online: false, booted: false, ...over });
const httpErr = (status, data) => Object.assign(new Error((data && data.error) || 'HTTP ' + status), { status, data });

/* ---------------- backend-1 / history-1: the boot with the API down ---------------- */
function bootCtx({ storage, api, xc, extra = {} }) {
  const calls = { pushed: 0, finished: 0, fresh: 0, offline: [], followed: 0, live: 0 };
  const r = run(HELPERS + BOOT, {
    XC: XC0(xc), S: null, LS_KEY: 'xc_state_local', localStorage: storage,
    xcClaimLease: () => api('claim'), xcApi: (method, p) => api(p),
    migrateState() {}, normalizeState() {}, saveNow() {}, wireLifecycle() {}, startLoop() {}, authPlain() {},
    finishBoot() { calls.finished++; }, xcStartLivePublish() { calls.live++; }, xcPushState() { calls.pushed++; },
    xcBecomeFollower() { calls.followed++; }, xcSafeRender() {},
    DEFAULTS() { calls.fresh++; return { version: 5, fresh: true }; }, seedMarket() {},
    app: () => ({ set innerHTML(v) { calls.offline.push(v); } }), document: { getElementById: () => ({}) },
    ...extra,
  });
  return { ...r, calls };
}
const down = () => Promise.reject(httpErr(500, { error: 'Turso hiccup' }));

test('a boot with the API down plays this account\'s own copy - never the shared key - and its push says which rev it came from', async () => {
  const storage = memStorage({
    xc_token: 'T', xc_uid: 'U1',
    xc_state_U1: JSON.stringify({ version: 5, who: 'mine', sync: { uid: 'U1', rev: 7 } }),
    xc_state_local: JSON.stringify({ version: 5, who: 'the account that logged out last' }),
  });
  // the initialiser knows the account before any request
  const init = run('var LS_KEY = "xc_state_local";\n' + INIT.replace('const XC = {', 'var XC = {'), {
    localStorage: storage, sessionStorage: { getItem: () => null, setItem() {} }, navigator: {}, globalThis: {},
  });
  assert.equal(init.ctx.LS_KEY, 'xc_state_U1');
  assert.equal(init.ctx.XC.uid, 'U1');
  const { ctx, calls } = bootCtx({ storage, api: down, extra: { LS_KEY: init.ctx.LS_KEY } });
  await ctx.bootAfterAuth();
  assert.equal(ctx.S.who, 'mine');
  assert.equal(calls.fresh, 0, 'no fresh market');
  assert.equal(ctx.XC._base, 7);
  assert.equal(ctx.XC.rev, 7);
  // the PUT body carries the base
  ctx.statePutBody = () => '{"state":{},"sid":"tab-1"}';
  assert.equal(ctx.xcPutBody(), '{"state":{},"sid":"tab-1","base":7}');
});

test('with no copy of the account and the API down, the boot waits for the server: nothing made up, nothing pushed', async () => {
  const storage = memStorage({ xc_token: 'T', xc_state_local: JSON.stringify({ version: 5, who: 'another account' }) });
  let up = false;
  const api = p => !up ? down() : p === '/api/me' ? Promise.resolve({ id: 'U1', email: 'a@example.test' })
    : p === 'claim' ? Promise.resolve({}) : Promise.resolve({ state: { version: 5, who: 'server' }, rev: 4, updatedAt: 1 });
  const { ctx, calls, timers } = bootCtx({ storage, api, xc: { uid: null } });
  await ctx.bootAfterAuth();
  assert.equal(ctx.S, null, 'the shared key is not read');
  assert.equal(calls.fresh, 0);
  assert.equal(calls.pushed, 0);
  assert.equal(calls.finished, 0);
  assert.equal(calls.offline.length, 1);
  assert.match(calls.offline[0], /Нет связи с сервером/);
  // the server answers: the retry opens the account's own market
  up = true;
  [...timers.values()].at(-1).fn();
  await flush();
  assert.equal(ctx.S.who, 'server');
  assert.equal(ctx.LS_KEY, 'xc_state_U1');
  assert.equal(storage.getItem('xc_uid'), 'U1');
  assert.equal(calls.finished, 1);
  assert.equal(calls.pushed, 1);
});

test('a cut-off answer is not «nothing on the server», and a mirror with no copy waits too', async () => {
  const storage = memStorage({ xc_token: 'T', xc_uid: 'U1' });
  const api = p => p === '/api/me' ? Promise.resolve({ id: 'U1' }) : p === 'claim' ? Promise.resolve({}) : Promise.resolve(null);
  const one = bootCtx({ storage, api, extra: { LS_KEY: 'xc_state_U1' } });
  await one.ctx.bootAfterAuth();
  assert.equal(one.calls.fresh, 0);
  assert.equal(one.calls.offline.length, 1);
  // another device drives a market that is not on the server yet: no made-up market for the mirror either
  const api2 = p => p === 'claim' ? Promise.reject(httpErr(409, { lease: { holder: 'x' } })) : p === '/api/me' ? Promise.resolve({ id: 'U1' }) : Promise.resolve({ state: null, rev: 0 });
  const two = bootCtx({ storage, api: api2, extra: { LS_KEY: 'xc_state_U1' } });
  await two.ctx.bootAfterAuth();
  assert.equal(two.calls.followed, 0);
  assert.match(two.calls.offline[0], /Рынок ведёт другое устройство/);
});

test('a copy that names another account is never taken, and a stray save of it is never pushed', async () => {
  const storage = memStorage({ xc_state_U2: JSON.stringify({ version: 5, who: 'U1 state', sync: { uid: 'U1', rev: 3 } }) });
  const { ctx, calls } = bootCtx({ storage, api: down, xc: { uid: 'U2' }, extra: { LS_KEY: 'xc_state_U2' } });
  await ctx.bootAfterAuth();
  assert.equal(ctx.S, null);
  assert.equal(calls.offline.length, 1);
  // xcPushState refuses a state of another account
  const requests = [];
  const push = run(HELPERS + PUSH, { XC: XC0({ uid: 'U2' }), S: { sync: { uid: 'U1', rev: 3 } }, LS_KEY: 'xc_state_U2',
    xcApi: (...a) => { requests.push(a); return Promise.resolve({}); }, statePutBody: () => '{}', syncBadge() {} });
  push.ctx.xcPushState(true);
  assert.equal(requests.length, 0);
});

test('signing in to another account does not keep the previous one in hand; the same account keeps its screen', () => {
  const storage = memStorage();
  const r = run(HELPERS + SESSION, { XC: XC0({ uid: 'U1' }), S: { who: 'U1', sync: { uid: 'U1', rev: 4 } }, LS_KEY: 'xc_state_U1', localStorage: storage,
    stopLoop() {}, screenAuth() {}, modalEl: null, _authMode: 'login' });
  r.ctx.xcClearSession();
  assert.equal(r.ctx.LS_KEY, 'xc_state_U1', 'the logout\'s last save stays under the account\'s own key');
  r.ctx.xcSetSession({ token: 'T1', email: 'a@example.test', id: 'U1' });
  assert.equal(r.ctx.S.who, 'U1');
  r.ctx.xcClearSession();
  r.ctx.xcSetSession({ token: 'T2', email: 'b@example.test', id: 'U2' });
  assert.equal(r.ctx.S, null);
  assert.equal(r.ctx.LS_KEY, 'xc_state_U2');
  assert.equal(storage.getItem('xc_uid'), 'U2');
});

/* ---------------- backend-5: the boot keeps a newer local copy ---------------- */
test('the local copy saved after the server\'s last answer wins while the server is still on that rev', async () => {
  const cache = JSON.stringify({ version: 5, who: 'local, with the last trade', sync: { uid: 'U1', rev: 7 } });
  for (const [rev, want, base] of [[7, 'local, with the last trade', 7], [8, 'server', null]]) {
    const storage = memStorage({ xc_state_U1: cache });
    const api = p => p === '/api/me' ? Promise.resolve({ id: 'U1' }) : p === 'claim' ? Promise.resolve({})
      : Promise.resolve({ state: { version: 5, who: 'server' }, rev, updatedAt: 1 });
    const { ctx } = bootCtx({ storage, api, extra: { LS_KEY: 'xc_state_U1' } });
    await ctx.bootAfterAuth();
    assert.equal(ctx.S.who, want, `server rev ${rev}`);
    assert.equal(ctx.XC._base ?? null, base);
    assert.deepEqual({ ...ctx.S.sync }, { uid: 'U1', rev });
  }
});

test('a mirror\'s copy is never taken as newer than the account\'s', () => {
  const applyLive = section('function xcApplyLive(L){', '/* Turn this tab');
  const { ctx } = run(applyLive, { S: { sync: { uid: 'U1', rev: 7 }, history: [], candles: {}, ins: {}, news: {} }, recalcAccount() {} });
  ctx.xcApplyLive({ price: { mid: 1 } });
  assert.equal(ctx.S.sync.rev, -1);
});

test('the unload save never uses sendBeacon and marks the state clean only on a 2xx', () => {
  for (const [status, dirty] of [[400, true], [409, true], [200, false]]) {
    let beacons = 0;
    class XHR { open() {} setRequestHeader() {} send() { this.status = status; } }
    const { ctx } = run(HELPERS + BEACON, {
      XC: XC0({ _dirty: true }), S: {}, saveNow() {}, statePutBody: () => '{"state":{}}', XMLHttpRequest: XHR,
      navigator: { sendBeacon() { beacons++; return true; } }, fetch() { throw new Error('no keepalive needed'); },
    });
    ctx.xcPushBeacon();
    assert.equal(beacons, 0);
    assert.equal(ctx.XC._dirty, dirty, `status ${status}`);
  }
});

/* ---------------- backend-3: the hand-off on hide ---------------- */
test('hiding the driver hands the lease back only after the final PUT has landed', async () => {
  const put = deferred(), sent = [];
  const handlers = {};
  const doc = { hidden: true, addEventListener: (k, f) => { handlers[k] = f; } };
  const { ctx } = run(HELPERS + PUSH + LIFE, {
    XC: XC0(), S: {}, LS_KEY: 'xc_state_U1', document: doc, window: { addEventListener() {} },
    _simBusy: null, _loopRunning: true, stopLoop() { ctx._loopRunning = false; }, resumeLoop() {}, saveNow() {},
    xcPushBeacon() {}, statePutBody: () => '{}', syncBadge() {}, xcBecomeFollower() {},
    xcApi: (method, p, body) => { sent.push(body && body.op ? body.op : method); return method === 'PUT' ? put.promise : Promise.resolve({ ok: true }); },
  });
  ctx.wireLifecycle();
  handlers.visibilitychange();
  await flush();
  assert.deepEqual(sent, ['PUT'], 'the release waits for the final snapshot');
  put.resolve({ rev: 5, updatedAt: 1, lease: { mine: true } });
  await flush();
  assert.deepEqual(sent, ['PUT', 'release']);
});

/* ---------------- backend-6 / history-4: hidden mirrors ---------------- */
test('a hidden mirror keeps mirroring, and a takeover in a hidden tab does not run the market', async () => {
  let takeovers = 0;
  const { ctx } = run(HELPERS + POLL, {
    XC: XC0({ follower: true }), S: {}, LS_KEY: 'xc_state_U1', document: { hidden: true },
    xcApi: () => Promise.resolve({ lease: { free: true }, rev: 0 }), xcTakeOver() { takeovers++; }, xcApplyLive() {}, xcSafeRender() {},
  });
  await ctx.xcPollLive();
  assert.equal(takeovers, 0);
  ctx.document.hidden = false;
  await ctx.xcPollLive();
  assert.equal(takeovers, 1, 'taken over once the tab is back');
  // the takeover itself starts the loop only where it should run
  let loops = 0;
  const take = run(HELPERS + TAKE, {
    XC: XC0({ follower: true, booted: true }), S: { ui: {} }, LS_KEY: 'xc_state_U1',
    xcClaimLease: async () => true, xcApi: async () => ({ state: { version: 5 }, rev: 3 }),
    migrateState() {}, normalizeState() {}, saveNow() {}, anchorClockToReal() {}, xcStartLivePublish() {}, xcPushState() {},
    bootMarket: go => go(), loopShouldRun: () => false, startLoop() { loops++; }, document: { hidden: false }, xcReleaseAfterPush() {},
  });
  await take.ctx.xcTakeOver(false);
  assert.equal(take.ctx.XC.follower, false);
  assert.equal(loops, 0);
});

test('a takeover that lands in a hidden tab hands the lease back after its snapshot; one without the state mirrors again', async () => {
  const seen = { released: 0, followed: [], loops: 0 };
  const env = (api, hidden) => {
    const XC = XC0({ follower: true, booted: true });
    return run(HELPERS + TAKE, {
      XC, S: { ui: {}, mirror: true }, LS_KEY: 'xc_state_U1',
      xcClaimLease: async () => { XC.follower = false; XC.lease = { mine: true }; return true; }, xcApi: api,   // (as the real claim does)
      migrateState() {}, normalizeState() {}, saveNow() {}, anchorClockToReal() {}, xcStartLivePublish() {}, xcPushState() {},
      bootMarket: go => go(), loopShouldRun: () => !hidden, startLoop() { seen.loops++; }, document: { hidden },
      xcReleaseAfterPush() { seen.released++; }, xcBecomeFollower(l) { seen.followed.push(l); }, toast() {},
    });
  };
  const hid = env(async () => ({ state: { version: 5 }, rev: 3 }), true);
  await hid.ctx.xcTakeOver(false);
  assert.equal(seen.released, 1);
  assert.equal(seen.loops, 0);
  const lost = env(() => Promise.reject(httpErr(500, { error: 'Ошибка сервера — попробуйте позже' })), false);
  await lost.ctx.xcTakeOver(false);
  assert.equal(seen.followed.length, 1, 'the mirror\'s own copy is never driven');
  assert.equal(lost.ctx.S.mirror, true);
  assert.equal(seen.loops, 0);
  const cut = env(async () => null, false);              // a cut-off answer is no answer either
  await cut.ctx.xcTakeOver(false);
  assert.equal(seen.followed.length, 2);
  assert.equal(seen.loops, 0);
  // a tab the account is opened in while hidden does not keep the lease either
  const storage = memStorage();
  const api = p => p === '/api/me' ? Promise.resolve({ id: 'U1' }) : p === 'claim' ? Promise.resolve({})
    : Promise.resolve({ state: { version: 5, who: 'server' }, rev: 2, updatedAt: 1 });
  let bg = 0;
  const boot = bootCtx({ storage, api, extra: { LS_KEY: 'xc_state_U1', window: {}, document: { hidden: true, getElementById: () => ({}) }, xcReleaseAfterPush() { bg++; } } });
  await boot.ctx.bootAfterAuth();
  assert.equal(boot.ctx.S.who, 'server');
  assert.equal(bg, 1);
});

/* ---------------- backend-10 / interaction-2: the mirror's poll and screen ---------------- */
test('the mirror poll never overlaps itself, and only one takeover runs at a time', async () => {
  const live = deferred();
  let requests = 0;
  const { ctx } = run(HELPERS + POLL, {
    XC: XC0({ follower: true }), S: {}, LS_KEY: 'xc_state_U1', document: { hidden: false },
    xcApi: () => { requests++; return live.promise; }, xcTakeOver() {}, xcApplyLive() {}, xcSafeRender() {},
  });
  const first = ctx.xcPollLive();
  ctx.xcPollLive(); ctx.xcPollLive();
  assert.equal(requests, 1);
  live.resolve({ lease: { free: false }, rev: 0 });
  await first;
  ctx.xcPollLive();
  assert.equal(requests, 2, 'the next beat polls again');
  const claim = deferred();
  let claims = 0;
  const take = run(HELPERS + TAKE, {
    XC: XC0({ follower: true, booted: true }), S: { ui: {} }, LS_KEY: 'xc_state_U1',
    xcClaimLease: () => { claims++; return claim.promise; }, xcApi: async () => ({ state: { version: 5 }, rev: 3 }),
    migrateState() {}, normalizeState() {}, saveNow() {}, anchorClockToReal() {}, xcStartLivePublish() {}, xcPushState() {},
    bootMarket() {}, loopShouldRun: () => true, startLoop() {}, document: { hidden: false }, xcReleaseAfterPush() {},
  });
  const a = take.ctx.xcTakeOver(false), b = take.ctx.xcTakeOver(false);
  claim.resolve(true);
  await Promise.all([a, b]);
  assert.equal(claims, 1);
});

test('a mirror\'s beat does not rebuild the screen under a finger or a field being typed in', () => {
  const listeners = {};
  let renders = 0;
  const input = { tagName: 'INPUT', closest: sel => (sel === '#app' ? {} : null) };
  const doc = { activeElement: input, addEventListener: (k, f) => { listeners[k] = f; } };
  const r = run('var XC = { _renderDue: false };\n' + SAFE, {
    document: doc, window: { addEventListener() {} }, modalEl: null, S: {}, render() { renders++; },
  });
  r.ctx.xcSafeRender();
  assert.equal(renders, 0, 'typing');
  assert.equal(r.ctx.S._needRender, true, 'uiFrame renders once the field is left');
  r.ctx.S._needRender = false;
  doc.activeElement = { tagName: 'DIV', closest: () => null };
  listeners.pointerdown({ pointerId: 1 });
  r.ctx.xcSafeRender();
  assert.equal(renders, 0, 'a finger is down');
  assert.equal(r.ctx.S._needRender, false);
  listeners.pointerup({ pointerId: 1 });
  assert.equal(r.ctx.S._needRender, true, 'rendered once the finger lifts');
  r.ctx.xcSafeRender();
  assert.equal(renders, 1);
  // a lift the page never heard of does not hold the screen for good
  let now = 1000;
  const r2 = run('var XC = { _renderDue: false };\n' + SAFE, {
    document: { activeElement: null, addEventListener: (k, f) => { listeners[k] = f; } }, window: { addEventListener() {} },
    modalEl: null, S: {}, render() { renders++; }, Date: { now: () => now },
  });
  listeners.pointerdown({ pointerId: 7 });
  r2.ctx.xcSafeRender();
  assert.equal(renders, 1);
  now += 16000;
  r2.ctx.xcSafeRender();
  assert.equal(renders, 2);
});

/* ---------------- backend-2: a revoked session ---------------- */
function apiCtx(respond, extra = {}) {
  const calls = { stopped: 0, screens: [] };
  const storage = memStorage({ xc_token: 'T', xc_uid: 'U1', xc_state_U1: '{"version":5}' });
  const r = run(HELPERS + API + SESSION, {
    XC: XC0(), S: {}, LS_KEY: 'xc_state_U1', localStorage: storage, modalEl: null,
    fetch: async (p, opt) => respond(p, opt), stopLoop() { calls.stopped++; },
    screenAuth(msg, kind) { calls.screens.push([msg, kind]); }, _authMode: 'login', ...extra,
  });
  return { ...r, calls, storage };
}
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (body === undefined) throw new SyntaxError('not JSON'); return body; } });

test('a 401 on an account request ends the session once, keeps this account\'s cache and shows the sign-in', async () => {
  const { ctx, calls, storage } = apiCtx(() => reply(401, { error: 'Не авторизован' }));
  await assert.rejects(ctx.xcApi('PUT', '/api/state', '{}'), e => e.status === 401);
  await assert.rejects(ctx.xcApi('GET', '/api/state?live=1'), e => e.status === 401);
  assert.equal(calls.stopped, 1);
  assert.equal(ctx.XC.token, null);
  assert.deepEqual(calls.screens, [['Сессия истекла — войдите снова', 'err']]);
  assert.equal(storage.getItem('xc_state_U1'), '{"version":5}', 'the cache is kept for the next sign-in');
  assert.equal(storage.getItem('xc_token'), null);
  assert.equal(ctx.LS_KEY, 'xc_state_U1', 'nothing is written into the shared key');
  // a wrong owner key is a 401 too, but not of the session
  const owner = apiCtx(() => reply(401, { error: 'Неверный ключ' }));
  await assert.rejects(owner.ctx.xcApi('POST', '/api/owner', { key: 'x' }));
  assert.equal(owner.ctx.XC.token, 'T');
  assert.equal(owner.calls.stopped, 0);
});

test('a dead network and a server error reach the screen in the app\'s own words', async () => {
  const net = apiCtx(() => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(net.ctx.xcApi('POST', '/api/auth/login', {}), e => e.message === 'Нет связи с сервером' && e.status === 0);
  const gw = apiCtx(() => reply(504));
  await assert.rejects(gw.ctx.xcApi('POST', '/api/auth/forgot', {}), e => e.message === 'Ошибка сервера — попробуйте позже');
});

/* ---------------- backend-4: the logout ---------------- */
test('signing out lets the last snapshot land and hands the lease back before the token is deleted', async () => {
  const put = deferred(), order = [];
  const { ctx } = apiCtx(async (p, opt) => {
    const body = opt.body ? JSON.parse(opt.body) : {};
    order.push(p === '/api/state' ? (body.op || opt.method) : p);
    if (opt.method === 'PUT') return put.promise;
    return reply(200, { ok: true });
  }, { _loopRunning: true, statePutBody: () => '{"state":{}}', syncBadge() {}, xcBecomeFollower() {} });
  ctx.stopLoop = () => { ctx._loopRunning = false; };
  vm.runInContext(PUSH + section('async function xcFinalPush(){', '\n/* start without a server'), ctx);
  // doLogout: a forced push, then the logout request
  ctx.xcPushState(true);
  const out = ctx.xcApi('POST', '/api/auth/logout');
  await flush();
  assert.deepEqual(order, ['PUT'], 'the logout waits for the final PUT');
  assert.equal(ctx._loopRunning, false, 'the market stopped for it');
  put.resolve(reply(200, { rev: 9, updatedAt: 1, lease: { mine: true } }));
  await out;
  assert.deepEqual(order, ['PUT', 'release', '/api/auth/logout']);
});

/* ---------------- backend-8 (c): a reset on a mirror ---------------- */
test('a reset on a mirror is refused, and a refused reset neither reloads nor keeps the wiped market', async () => {
  const toasts = [], reloads = [], requests = [];
  const env = over => run(RESET, {
    XC: XC0(over.xc), S: { who: 'the account' }, LS_KEY: 'xc_state_U1', localStorage: memStorage(),
    DEFAULTS: () => ({ who: 'fresh' }), seedMarket() {}, saveNow() {}, render() {}, toast: (k, m) => toasts.push(m),
    location: { reload: () => reloads.push(1) }, xcBecomeFollower: () => toasts.push('follower'),
    xcApi: (...a) => { requests.push(a); return over.put(); }, xcPushSettled: over.settled || (async () => {}),
  });
  const mirror = env({ xc: { follower: true }, put: async () => ({}) });
  mirror.ctx.resetAll();
  assert.equal(mirror.ctx.S.who, 'the account');
  assert.equal(requests.length, 0);
  assert.deepEqual(toasts, ['Рынок ведёт другое устройство']);
  toasts.length = 0;
  const lost = env({ xc: {}, put: () => Promise.reject(httpErr(409, { lease: { holder: 'other' } })) });
  lost.ctx.resetAll();
  await flush();
  assert.equal(lost.ctx.S.who, 'the account');
  assert.equal(reloads.length, 0);
  assert.deepEqual(toasts, ['Рынок ведёт другое устройство', 'follower']);
  // a push already on its way lands first: landing after the reset, it brought the old market back
  const inflight = deferred();
  requests.length = 0;
  const later = env({ xc: {}, put: async () => ({}), settled: () => inflight.promise });
  later.ctx.resetAll();
  await flush();
  assert.equal(requests.length, 0, 'the reset waits');
  inflight.resolve();
  await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0][2].state.who, 'fresh');
  assert.equal(reloads.length, 1);
});

/* ---------------- static-7: blocked site storage ---------------- */
test('blocked site storage: the initialiser, the sign-in mode and the session writes do not throw', () => {
  const blocked = { getItem() { throw new DOMException('blocked', 'SecurityError'); }, setItem() { throw new DOMException('blocked', 'SecurityError'); }, removeItem() { throw new DOMException('blocked', 'SecurityError'); } };
  const authMode = source.match(/let _authMode = [^\n]*\n/)[0];
  const r = run('var LS_KEY = "xc_state_local";\n' + INIT.replace('const XC = {', 'var XC = {') + HELPERS + SESSION + authMode, {
    localStorage: blocked, sessionStorage: blocked, navigator: {}, globalThis: {}, S: null,
    stopLoop() {}, screenAuth() {}, modalEl: null,
  });
  assert.equal(r.ctx.XC.token, null);
  assert.equal(r.get('_authMode'), 'register');
  r.ctx.xcSetSession({ token: 'T', email: 'a@example.test', id: 'U1' });
  assert.equal(r.ctx.LS_KEY, 'xc_state_U1');
  r.ctx.xcClearSession();
  assert.equal(r.ctx.XC.token, null);
});

/* ---------------- static-6: the status bar after the opening ---------------- */
test('signed out, the opening hands the status bar back to the theme\'s colour', () => {
  for (const [dataset, colour] of [[{}, '#eff1f4'], [{ theme: 'dark' }, '#000000'], [{ theme: 'dark', tone: 'aurora' }, '#142141']]) {
    const meta = { content: '#0b0d12', setAttribute(k, v) { this.content = v; } };
    let observer = null;
    const host = { firstElementChild: null };
    run(OPEN, {
      XC: {}, _themeTC: null, requestAnimationFrame: f => f(),
      MutationObserver: class { constructor(f) { observer = f; } observe() {} disconnect() {} },
      document: { getElementById: id => (id === 'boot' ? { classList: { add() {} }, remove() {} } : host),
        documentElement: { dataset, classList: { remove() {} } }, querySelector: () => meta },
    });
    host.firstElementChild = {};
    observer();
    assert.equal(meta.content, colour);
  }
});

/* ---------------- backend-11 / static-1: the server's words ---------------- */
test('every error the auth, reset and forgot routes can send is translated, and so is the client\'s own', () => {
  const i18n = section('const I18N = {', 'function L(s, ...a){');
  const lfn = section('function L(s, ...a){', '\n// "позицию');
  const r = run('var LANG = "en"; const LANG_COL = { en: 0, uk: 1, fr: 2, tr: 3 }; const _l10n = new Map();\n' + i18n + lfn + '\nthis.I18N = I18N; this.L = L;', {});
  const texts = new Set(['Нет связи с сервером', 'Ошибка сервера — попробуйте позже', 'Сессия истекла — войдите снова', 'Счёт откроется, как только сервер ответит', 'Повторить']);
  for (const f of ['login', 'register', 'forgot', 'reset']) {
    const js = fs.readFileSync(new URL(`../api/auth/${f}.js`, import.meta.url), 'utf8');
    for (const m of js.matchAll(/error: "([^"]+)"/g)) texts.add(m[1]);
  }
  texts.add(fs.readFileSync(new URL('../middleware.js', import.meta.url), 'utf8').match(/error: "([^"]+)"/)[1]);
  for (const t of texts) {
    assert.ok(r.ctx.I18N[t], `I18N has «${t}»`);
    assert.equal(r.ctx.I18N[t].length, 4);
    assert.notEqual(r.ctx.L(t), t, `«${t}» shows in English`);
  }
  assert.equal(r.ctx.L('Неверный код'), 'Wrong code');
});

/* ---------------- the API routes: base guard, order size, history caps ---------------- */
const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'xaucore-fix-sync-'));
process.env.TURSO_DATABASE_URL = 'file:' + path.join(temp, 'test.db').replaceAll('\\', '/').replaceAll('#', '%23');
delete process.env.TURSO_AUTH_TOKEN;
const { db, ensureSchema } = await import('../api/_lib/db.js');
const { hashPw, newSalt } = await import('../api/_lib/auth.js');
const { default: state } = await import('../api/state.js');
const { default: hist } = await import('../api/hist.js');
await ensureSchema();
after(async () => { db.close(); await fsp.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });
async function fixture() {
  await db.batch(['DELETE FROM hist', 'DELETE FROM states', 'DELETE FROM sessions', 'DELETE FROM users'], 'write');
  const salt = newSalt();
  await db.execute({ sql: 'INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)', args: ['user', 'fix@example.invalid', hashPw('pw-123456', salt), salt, Date.now()] });
  await db.execute({ sql: 'INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)', args: ['fix-token', 'user', Date.now(), Date.now() + 600000] });
}
async function call(handler, method, body, query = {}) {
  const result = { status: 0, body: null };
  const res = { setHeader() {}, status(code) { result.status = code; return this; }, json(b) { result.body = b; return this; } };
  await handler({ method, body, query, headers: { authorization: 'Bearer fix-token' } }, res);
  return result;
}

test('a copy from a device\'s cache is refused once another device wrote after its rev', async () => {
  await fixture();
  // an account that only has its claim row (no market yet) takes any copy
  assert.equal((await call(state, 'POST', { op: 'claim', sid: 'a' })).status, 200);
  assert.equal((await call(state, 'PUT', { sid: 'a', base: -1, state: { v: 'first' } })).status, 200);
  for (const v of ['b', 'c']) assert.equal((await call(state, 'PUT', { sid: 'a', state: { v } })).status, 200);
  await call(state, 'POST', { op: 'release', sid: 'a' });
  // rev is 3 now: a copy made at rev 2 is stale
  const stale = await call(state, 'PUT', { sid: 'phone', base: 2, state: { v: 'old offline copy' } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.stale, true);
  assert.equal(stale.body.rev, 3);
  assert.equal((await call(state, 'GET', undefined, { sid: 'phone' })).body.state.v, 'c');
  // a copy made at the current rev goes in, and so does a push without a base (as before)
  assert.equal((await call(state, 'PUT', { sid: 'phone', base: 3, state: { v: 'newer local' } })).status, 200);
  assert.equal((await call(state, 'PUT', { sid: 'phone', state: { v: 'live' } })).status, 200);
  // a held lease is still a lease conflict, not a stale copy
  const held = await call(state, 'PUT', { sid: 'tablet', base: 0, state: { v: 'x' } });
  assert.equal(held.status, 409);
  assert.equal(held.body.stale, false);
});

test('an order entry larger than a few KB is refused', async () => {
  await fixture();
  assert.equal((await call(state, 'POST', { op: 'order', sid: 'f', order: { kind: 'pending', order: { note: 'x'.repeat(300) } } })).status, 200);
  assert.equal((await call(state, 'POST', { op: 'order', sid: 'f', order: { kind: 'open', pad: 'x'.repeat(5000) } })).status, 413);
});

test('the chart history takes only the app\'s own keys, chunk numbers and sizes, and an account has a quota', async () => {
  await fixture();
  await call(state, 'PUT', { sid: 'driver', state: { hist: { gen: 'capgen' } } });
  const put = (c) => call(hist, 'PUT', { sid: 'driver', chunks: [{ gen: 'capgen', data: 'd', ...c }] });
  for (const tf of ['M1', 'EURUSD.M5', 'BOOM1000.D1']) assert.equal((await put({ tf, k: 1 })).status, 200, tf);
  for (const tf of ['JUNK1.M1', 'CRASH1000.M1', 'XAUUSD.M1']) assert.equal((await put({ tf, k: 1 })).status, 400, tf);
  assert.equal((await put({ tf: 'M1', k: -108 })).status, 200);
  for (const k of [9000000, -20000]) assert.equal((await put({ tf: 'M1', k })).status, 400, String(k));
  assert.equal((await put({ tf: 'M1', k: 2, data: 'x'.repeat(8 * 1024) })).status, 200, 'a real chunk is under 8 KB');
  assert.equal((await put({ tf: 'M1', k: 3, data: 'x'.repeat(40 * 1024) })).status, 413);
  // fill the account up to one row short of its quota (5 rows above + 49 994): one more goes in, the next is refused
  await db.execute(`WITH RECURSIVE c(x) AS (SELECT 1000 UNION ALL SELECT x + 1 FROM c WHERE x < 50993)
                    INSERT INTO hist(user_id, gen, tf, k, data, at) SELECT 'user', 'capgen', 'M5', x, 'd', 0 FROM c`);
  assert.equal((await put({ tf: 'H1', k: 5 })).status, 200, 'the last row of the quota');
  assert.equal((await put({ tf: 'H1', k: 6 })).status, 507);
  assert.equal((await call(hist, 'GET', undefined, { gen: 'capgen', tf: 'H1', k: '6' })).body.data, null);
  // review 2026-12-14: a reset at the cap - the new market's first chunk prunes the old one, so the old rows do not count
  await call(state, 'PUT', { sid: 'driver', state: { hist: { gen: 'newgen' } } });
  const fresh = await call(hist, 'PUT', { sid: 'driver', chunks: [{ gen: 'newgen', tf: 'M1', k: 0, data: 'd' }, { gen: 'newgen', tf: 'M1', k: 1, data: 'd' }] });
  assert.equal(fresh.status, 200, 'the new market\'s history is taken');
  assert.equal(Number((await db.execute("SELECT COUNT(*) AS n FROM hist WHERE user_id = 'user' AND gen = 'capgen'")).rows[0].n), 0, 'the old market went');
  assert.equal((await call(hist, 'PUT', { sid: 'driver', chunks: [{ gen: 'newgen', tf: 'M1', k: 2, data: 'd' }] })).status, 200);
});

/* ---------------- review fixes (2026-12-14) ---------------- */
test('a cut-off answer while adopting the account\'s copy keeps the base and pushes nothing', async () => {
  const api = p => p.startsWith('/api/state') ? Promise.resolve(null) : Promise.resolve({});
  const { ctx, calls, timers } = bootCtx({ storage: memStorage(), api, xc: { _base: 4 } });
  ctx.S = { who: 'local', sync: { uid: 'U1', rev: 4 } };
  await ctx.xcAdoptServer(ctx.xcSession());
  assert.equal(calls.pushed, 0, 'no push without the base');
  assert.equal(ctx.XC._base, 4, 'the base is kept for the retry');
  assert.equal(ctx.S.who, 'local');
  assert.equal(ctx.XC._dirty, true);
  assert.ok([...timers.values()].some(t => t.ms === 5000), 'it asks again');
});

test('a retry refused as stale whose «newer» server copy is this device\'s own lost-answer PUT keeps the trades since', async () => {
  const api = p => p.startsWith('/api/state') ? Promise.resolve({ state: { who: 'my earlier snapshot', sync: { uid: 'U1', rev: 4, push: 'm1' } }, rev: 5, updatedAt: 1 }) : Promise.resolve({});
  const { ctx, calls } = bootCtx({ storage: memStorage(), api, xc: { _base: 4, _basePush: 'm1' } });
  ctx.S = { who: 'local, with the trades since', sync: { uid: 'U1', rev: 4, push: 'm1' } };
  await ctx.xcAdoptServer(ctx.xcSession());
  assert.equal(ctx.S.who, 'local, with the trades since', 'not replaced by its own older snapshot');
  assert.equal(ctx.XC._base, null);
  assert.equal(ctx.XC._basePush, null);
  assert.equal(ctx.XC.rev, 5);
  assert.equal(calls.pushed, 1, 'pushed on without a base');
  // another device's newer copy (no mark of ours) is still adopted
  const api2 = p => p.startsWith('/api/state') ? Promise.resolve({ state: { who: 'other device', sync: { uid: 'U1', rev: 4 } }, rev: 6, updatedAt: 1 }) : Promise.resolve({});
  const b = bootCtx({ storage: memStorage(), api: api2, xc: { _base: 4, _basePush: 'm1' } });
  b.ctx.S = { who: 'local', sync: { uid: 'U1', rev: 4 } };
  await b.ctx.xcAdoptServer(b.ctx.xcSession());
  assert.equal(b.ctx.S.who, 'other device');
});

test('a PUT that carries a base carries the mark of this device, kept across retries and dropped once it lands', async () => {
  const bodies = [];
  let fail = true;
  const { ctx } = apiCtx(async (p, opt) => {
    bodies.push(JSON.parse(opt.body));
    if (fail) { fail = false; throw new TypeError('Failed to fetch'); }
    return reply(200, { rev: 5, updatedAt: 1, lease: { mine: true } });
  }, { _loopRunning: false, syncBadge() {}, xcBecomeFollower() {}, xcAdoptServer() {} });
  vm.runInContext('function statePutBody(){ return \'{"state":\' + JSON.stringify(S) + "}"; }' + PUSH, ctx);
  ctx.S = { sync: { uid: 'U1', rev: 4 } };
  ctx.XC._base = 4;
  ctx.xcPushState(true);
  await flush();
  const mark = bodies[0].state.sync.push;
  assert.equal(typeof mark, 'string');
  assert.equal(bodies[0].base, 4);
  ctx.XC._dirty = true; ctx.XC._inflight = false;
  ctx.xcPushState(true);                                               // the retry
  await flush();
  assert.equal(bodies[1].state.sync.push, mark, 'the same mark on the retry');
  assert.equal(ctx.XC._basePush, null);
  assert.equal(ctx.S.sync.push, undefined, 'xcSynced drops it once the PUT landed');
});

test('the final push before a logout waits for a slow upload, and never releases under it', async () => {
  const put = deferred(), order = [];
  const { ctx } = apiCtx(async (p, opt) => {
    const body = opt.body ? JSON.parse(opt.body) : {};
    order.push(p === '/api/state' ? (body.op || opt.method) : p);
    if (opt.method === 'PUT') return put.promise;
    return reply(200, { ok: true });
  }, { _loopRunning: false, statePutBody: () => '{"state":{}}', syncBadge() {}, xcBecomeFollower() {} });
  ctx.stopLoop = () => {};
  vm.runInContext(PUSH + section('async function xcFinalPush(){', '\n/* start without a server'), ctx);
  const src = section('async function xcFinalPush(){', '\n/* start without a server');
  assert.match(src, /if\(!over\(\) && XC\._inflight\) await xcPushSettled\(25000\)/);
  assert.match(src, /if\(XC\._dirty \|\| XC\._inflight \|\| XC\.follower \|\| !XC\.token\) return;/);
  assert.match(section('async function xcReleaseAfterPush(){', 'async function xcFinalPush(){'), /XC\._inflight \|\| !document\.hidden\) return;/);
  ctx.xcPushState(true);
  const out = ctx.xcFinalPush();
  await flush();
  assert.deepEqual(order, ['PUT'], 'still uploading: no release');
  put.resolve(reply(200, { rev: 9, updatedAt: 1, lease: { mine: true } }));
  await out;
  assert.deepEqual(order, ['PUT', 'release']);
});

test('a chunk is written once: a lost market\'s chunk under the same number never replaces the archived one (review 2026-12-15)', async () => {
  await fixture();
  await call(state, 'PUT', { sid: 'driver', state: { hist: { gen: 'oncegen' } } });
  const put = data => call(hist, 'PUT', { sid: 'driver', chunks: [{ gen: 'oncegen', tf: 'M1', k: 7, data }] });
  assert.equal((await put('the account\'s')).status, 200);
  assert.equal((await put('a lost market\'s')).status, 200, 'a resend is no error (a lost answer retried)');
  assert.equal((await call(hist, 'GET', undefined, { gen: 'oncegen', tf: 'M1', k: '7' })).body.data, 'the account\'s');
});
