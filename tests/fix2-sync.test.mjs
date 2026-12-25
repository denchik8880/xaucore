// THE SYNC FIXES, ROUND 2 (2026-12-15): offline play after a kill (sync-1), a stale tab's 401 (sync-3), a session lost
// during a month or a jump (sync-4), the logout's watchdog (interaction-1), a boot that hangs (interaction-4), the mirror's
// beat (ui-4), and the sync side of the history contract (sync-2 / history-1). The real functions are taken from
// public/index.html and run with mocked I/O; the end-to-end case runs api/state.js on a temporary SQLite file.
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
  assert.equal(source.indexOf(start, a + 1), -1, `Source section is unique: ${start}`);
  return source.slice(a, b);
}
const HELPERS = section('function xcSession(){', 'async function xcApi(');
const API = section('async function xcApi(', 'function xcSetSession(res){');
const SESSION = section('function xcSetSession(res){', '/* ---- lease:');
const APPLY = section('function xcApplyLive(L){', '/* Turn this tab');
const POLL = section('async function xcPollLive(){', '/* Driver side: publish');
const LIVE = section('function xcStartLivePublish(){', '/* Become the driver:');
const TAKE = section('async function xcTakeOver(force){', 'function xcPushState(force, calm){');
const PUSH = section('function xcPushState(force, calm){', '/* Reliable save');
const BEACON = section('function xcPushBeacon(){', 'function syncBadge(){');
const LOOP = section('function loopShouldRun(){', '/* a phone fires resize');
const MARKET = section('function bootMarket(go){', '/* one-time — finishBoot()');
const FINAL = section('async function xcFinalPush(){', '\n/* start without a server');
const BOOT = section('function startOffline(){', '/* Coming back to a tab');
const RESYNC = section('async function xcResync(){', '/* ---------------- boot ---------------- */');
const OPEN = section('(function bootOpen(){', 'walletProbePhoto();');
const LOGOUT = section('  const doLogout = async ()=>{', '  act("logout"');
// what the page has around them: the state as JSON, a save into this account's key
const PAGE = `function statePutBody(){ return '{"state":' + JSON.stringify(S) + ',"sid":' + JSON.stringify(XC.sid) + '}'; }
function saveNow(){ localStorage.setItem(LS_KEY, JSON.stringify(S)); }\n`;

const turn = () => new Promise(resolve => setImmediate(resolve));
const flush = async (n = 8) => { for (let i = 0; i < n; i++) await turn(); };
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
// a context with the given globals; `code` is run in it. Timers and intervals are kept to be fired by hand
function run(code, globals = {}) {
  const timers = new Map(), intervals = new Map();
  let id = 0;
  const ctx = {
    console, JSON, Math, Date, Promise, Set, Map, encodeURIComponent,
    setTimeout(fn, ms) { timers.set(++id, { fn, ms }); return id; }, clearTimeout(n) { timers.delete(n); },
    setInterval(fn, ms) { intervals.set(++id, { fn, ms }); return id; }, clearInterval(n) { intervals.delete(n); },
    L: (s, ...a) => String(s).replace(/\{(\d)\}/g, (_, i) => a[i]),
    ...globals,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, timers, intervals };
}
const XC0 = over => ({ token: 'T', email: 'a@example.test', uid: 'U1', sid: 'tab-1', _session: 0, follower: false, rev: 0,
  lease: { mine: true }, online: false, booted: false, ...over });
const httpErr = (status, data) => Object.assign(new Error((data && data.error) || 'HTTP ' + status), { status, data });
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

function bootCtx({ storage, api, xc = {}, extra = {} }) {
  const calls = { pushed: 0, finished: 0, offline: [], dropped: 0, followed: 0 };
  const r = run(HELPERS + BOOT, {
    XC: XC0(xc), S: null, LS_KEY: 'xc_state_U1', localStorage: storage,
    xcClaimLease: () => api('claim'), xcApi: (method, p) => api(p),
    migrateState() {}, normalizeState() {}, saveNow() {}, wireLifecycle() {}, startLoop() {}, authPlain() {},
    finishBoot() { calls.finished++; }, xcStartLivePublish() {}, xcPushState() { calls.pushed++; }, xcReleaseAfterPush() {},
    xcBecomeFollower() { calls.followed++; }, xcSafeRender() {}, histDropUnsent() { calls.dropped++; return Promise.resolve(); },
    DEFAULTS: () => ({ version: 5, fresh: true }), seedMarket() {},
    app: () => ({ set innerHTML(v) { calls.offline.push(v); } }), document: { hidden: false, getElementById: () => ({}) },
    ...extra,
  });
  return { ...r, calls };
}

/* ---------------- the API route on a temporary SQLite file ---------------- */
const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'xaucore-fix2-sync-'));
process.env.TURSO_DATABASE_URL = 'file:' + path.join(temp, 'test.db').replaceAll('\\', '/').replaceAll('#', '%23');
delete process.env.TURSO_AUTH_TOKEN;
const { db, ensureSchema } = await import('../api/_lib/db.js');
const { hashPw, newSalt } = await import('../api/_lib/auth.js');
const { default: stateRoute } = await import('../api/state.js');
await ensureSchema();
after(async () => { db.close(); await fsp.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });
async function fixture() {
  await db.batch(['DELETE FROM hist', 'DELETE FROM states', 'DELETE FROM sessions', 'DELETE FROM users'], 'write');
  const salt = newSalt();
  await db.execute({ sql: 'INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)', args: ['user', 'fix2@example.invalid', hashPw('pw-123456', salt), salt, Date.now()] });
  await db.execute({ sql: 'INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)', args: ['fix2-token', 'user', Date.now(), Date.now() + 600000] });
}
// the page's fetch, answered by the real route. net.up false: no network; net.loseAnswer: the server takes the request
// and the answer never comes back (the app was killed while it was on its way)
function routeFetch(net) {
  return async (url, opt) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    const u = new URL(url, 'http://xaucore.test');
    assert.equal(u.pathname, '/api/state');
    const out = { status: 0, body: null };
    const res = { setHeader() {}, status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
    await stateRoute({ method: opt.method, body: opt.body ? JSON.parse(opt.body) : undefined, query: Object.fromEntries(u.searchParams),
      headers: { authorization: opt.headers.Authorization } }, res);
    if (net.loseAnswer) { net.loseAnswer = false; return new Promise(() => {}); }
    return reply(out.status, out.body);
  };
}
async function serverState() {
  const row = (await db.execute("SELECT data, rev FROM states WHERE user_id = 'user'")).rows[0];
  return { rev: Number(row.rev), state: JSON.parse(row.data) };
}
// one page of the app on the phone: the real push, sign-in, boot and adopt code
function phonePage({ storage, net, sid, xc = {} }) {
  const calls = { dropped: 0, offline: 0 };
  const r = run(PAGE + `function stopLoop(){ _loopRunning = false; saveNow(); }
function finishBoot(){ XC.booted = true; }
async function xcClaimLease(){ const r = await xcApi("POST", "/api/state", { op: "claim", sid: XC.sid }); XC.lease = r.lease; XC.follower = false; return true; }
` + HELPERS + API + SESSION + PUSH + BOOT, {
    XC: XC0({ token: 'fix2-token', uid: 'user', sid, ...xc }), S: null, LS_KEY: 'xc_state_user', localStorage: storage,
    fetch: routeFetch(net), _loopRunning: false, modalEl: null, _authMode: 'login', screenAuth() {}, authPlain() {},
    migrateState() {}, normalizeState() {}, xcStartLivePublish() {}, xcReleaseAfterPush() {}, xcBecomeFollower() {},
    xcSafeRender() {}, syncBadge() {}, DEFAULTS: () => ({ version: 5, fresh: true }), seedMarket() {},
    histDropUnsent() { calls.dropped++; return Promise.resolve(); },
    app: () => ({ set innerHTML(v) { calls.offline++; } }), document: { hidden: false, getElementById: () => null },
  });
  return { ...r, calls };
}

/* ---------------- sync-1: offline play after the app was killed in the background ---------------- */
for (const lost of [false, true]) {
  test(`offline play after a backgrounded app was killed is kept on reconnect (${lost ? 'the hide PUT\'s answer lost' : 'the hide PUT answered'})`, async () => {
    await fixture();
    const storage = memStorage({ xc_token: 'fix2-token', xc_uid: 'user' });
    const net = { up: true };
    // day 1: the phone drives, saves as it plays, and pushes
    const day1 = phonePage({ storage, net, sid: 'phone-1', xc: { booted: true } });
    await day1.ctx.xcClaimLease();
    day1.ctx.S = { version: 5, trades: ['day-1 trade'], sync: { uid: 'user', rev: 0 } };
    day1.ctx._loopRunning = true;
    day1.ctx.xcPushState(true);
    await flush();
    assert.equal((await serverState()).rev, 1);
    day1.ctx.S.trades.push('last trade before switching away');
    day1.ctx.saveNow();                                                // (the loop's save)
    // switching to another app: the visibility handler stops the loop (it saves) and forces the push; the OS then kills it
    day1.ctx.stopLoop();
    net.loseAnswer = lost;
    day1.ctx.xcPushState(true);
    await flush();
    assert.equal((await serverState()).rev, 2, 'the hide push landed');
    const cached = JSON.parse(storage.getItem('xc_state_user')).sync;
    if (lost) {
      assert.equal(cached.rev, 1, 'no answer: the cache is a rev behind its own write');
      assert.equal(typeof cached.push, 'string', '... but it holds the mark that write carries');
      assert.equal((await serverState()).state.sync.push, cached.push);
    } else assert.deepEqual(cached, { uid: 'user', rev: 2 }, 'the answered rev reached the cache (nothing else saves now)');
    await db.execute("UPDATE states SET lease_exp = 0");              // (the killed page's lease ran out)
    // the next day the app starts offline and the user trades
    net.up = false;
    const day2 = phonePage({ storage, net, sid: 'phone-2' });
    await day2.ctx.bootAfterAuth();
    await flush();                                                     // (its push fails: no network)
    assert.equal(day2.ctx.XC.booted, true);
    assert.equal(day2.ctx.XC._base, lost ? 1 : 2);
    if (lost) assert.equal(day2.ctx.XC._basePush, cached.push, 'the based boot reads the mark back');
    day2.ctx.S.trades.push('OFFLINE trade 1', 'OFFLINE trade 2');
    day2.ctx.saveNow();
    // the signal comes back: the retry goes
    net.up = true;
    day2.ctx.xcPushState(true);
    await flush(20);
    const want = ['day-1 trade', 'last trade before switching away', 'OFFLINE trade 1', 'OFFLINE trade 2'];
    assert.deepEqual(day2.ctx.S.trades, want, 'the device keeps its offline session');
    const server = await serverState();
    assert.deepEqual(server.state.trades, want, 'and the account has it');
    assert.equal(server.rev, 3);
    assert.equal(day2.calls.dropped, 0, 'its own market did not lose: no history is dropped');
  });
}

test('with the loop stopped every PUT\'s mark is in the cache before the PUT goes, and its answer is saved; a running loop saves them itself', async () => {
  for (const running of [false, true]) {
    const storage = memStorage(), bodies = [], put = deferred();
    const { ctx } = run(PAGE + HELPERS + PUSH, {
      XC: XC0(), S: { v: 1, sync: { uid: 'U1', rev: 4 } }, LS_KEY: 'xc_state_U1', localStorage: storage, _loopRunning: running,
      xcApi: (method, p, body) => { bodies.push(JSON.parse(body)); return put.promise; }, syncBadge() {}, xcBecomeFollower() {}, xcAdoptServer() {},
    });
    ctx.xcPushState(true);
    const mark = bodies[0].state.sync.push;
    assert.equal(typeof mark, 'string', 'an unbased PUT carries a mark too');
    assert.equal(bodies[0].base, 0, 'and says which rev it goes on from (2026-12-24)');
    if (running) assert.equal(storage.getItem('xc_state_U1'), null, 'a running loop: no extra save on the push path');
    else assert.equal(JSON.parse(storage.getItem('xc_state_U1')).sync.push, mark, 'in the cache before the answer');
    put.resolve({ rev: 5, updatedAt: 1, lease: { mine: true } });
    await flush();
    assert.deepEqual({ ...ctx.S.sync }, { uid: 'U1', rev: 5 });
    if (!running) assert.deepEqual(JSON.parse(storage.getItem('xc_state_U1')).sync, { uid: 'U1', rev: 5 }, 'saved with saveNow (no push)');
  }
});

test('the unload PUT carries the mark, and the cache saved beside it has it', () => {
  const storage = memStorage(), sent = [];
  class XHR { open() {} setRequestHeader() {} send(b) { sent.push(JSON.parse(b)); this.status = 200; } }
  const { ctx } = run(PAGE + HELPERS + BEACON, {
    XC: XC0(), S: { v: 1, sync: { uid: 'U1', rev: 4 } }, LS_KEY: 'xc_state_U1', localStorage: storage, XMLHttpRequest: XHR,
  });
  ctx.xcPushBeacon();
  const mark = sent[0].state.sync.push;
  assert.equal(typeof mark, 'string');
  assert.equal(JSON.parse(storage.getItem('xc_state_U1')).sync.push, mark);
});

test('a based boot that fails unexpectedly restores the mark too, and a resume does not replace the copy played offline', async () => {
  const storage = memStorage({ xc_state_U1: JSON.stringify({ version: 5, who: 'offline play', sync: { uid: 'U1', rev: 4, push: 'm1' } }) });
  const boot = bootCtx({ storage, api: () => Promise.reject(httpErr(0)) });
  boot.ctx.xcBootFail(new Error('unexpected'));
  assert.equal(boot.ctx.XC._base, 4);
  assert.equal(boot.ctx.XC._basePush, 'm1');
  // resume: the server moved on - the based push decides (stale -> own write or adoption), the resync does not adopt
  const requests = [];
  let pushes = 0;
  const env = base => run(HELPERS + RESYNC, {
    XC: XC0({ booted: true, rev: 4, _base: base }), S: { who: 'offline play' }, LS_KEY: 'xc_state_U1',
    xcApi: async (method, p) => { requests.push(p); return p.includes('meta=1') ? { lease: { free: true }, rev: 5 } : { state: { who: 'server' }, rev: 5 }; },
    xcPushState() { pushes++; }, xcClaimLease: async () => true, xcBecomeFollower() {}, migrateState() {}, normalizeState() {}, saveNow() {}, render() {},
  });
  const based = env(4);
  await based.ctx.xcResync();
  assert.equal(based.ctx.S.who, 'offline play');
  assert.equal(pushes, 1);
  assert.equal(requests.filter(p => !p.includes('meta=1')).length, 0, 'no full state fetched to replace it');
  // an ordinary resume (no copy from the cache) still adopts the newer market
  const plain = env(null);
  await plain.ctx.xcResync();
  assert.equal(plain.ctx.S.who, 'server');
});

/* ---------------- sync-2 / history-1: the history contract ---------------- */
test('a market that lost drops only the chart chunks the account does not count (review 2026-12-15)', async () => {
  const H = k => ({ gen: 'g1', k });
  // adopting another device's newer market: from where the server last took this copy (pk of the PUT on its way, else hk),
  // never past the account's own cursor; this device's own lost-answer write: nothing dropped
  const other = bootCtx({ storage: memStorage(), api: async () => ({ state: { who: 'other device', hist: H({ M1: 9, 'EURUSD.M1': 3 }), sync: { uid: 'U1', rev: 4 } }, rev: 6, updatedAt: 1 }), xc: { _base: 4, _basePush: 'm1' } });
  const dropsOf = c => { const out = []; c.ctx.histDropUnsent = (gen, from) => { out.push([gen, { ...from }]); return Promise.resolve(0); }; return out; };
  const od = dropsOf(other);
  other.ctx.S = { who: 'local', hist: H({ M1: 12, 'EURUSD.M1': 5 }), sync: { uid: 'U1', rev: 4, push: 'm1', hk: { M1: 5, 'EURUSD.M1': 2 }, pk: { M1: 6, 'EURUSD.M1': 4 } } };
  await other.ctx.xcAdoptServer(other.ctx.xcSession());
  assert.equal(other.ctx.S.who, 'other device');
  assert.deepEqual(od, [['g1', { M1: 6, 'EURUSD.M1': 3 }]], 'from the PUT on its way, capped at the account\'s cursor');
  const own = bootCtx({ storage: memStorage(), api: async () => ({ state: { who: 'my write', hist: H({ M1: 6 }), sync: { uid: 'U1', rev: 4, push: 'm1' } }, rev: 5, updatedAt: 1 }), xc: { _base: 4, _basePush: 'm1' } });
  const ownD = dropsOf(own);
  own.ctx.S = { who: 'local', hist: H({ M1: 8 }), sync: { uid: 'U1', rev: 4, push: 'm1' } };
  await own.ctx.xcAdoptServer(own.ctx.xcSession());
  assert.equal(own.ctx.S.who, 'local'); assert.equal(ownD.length, 0);
  // the boot: the server's copy wins over this account's copy here - or is this device's own unanswered write (kept)
  const cases = [
    ['a copy with an unanswered PUT, the server\'s not that write', { rev: 4, push: 'm1', pk: { M1: 6 }, hk: { M1: 5 } }, { who: 'server', hist: H({ M1: 9 }) }, 'server', [['g1', { M1: 6 }]]],
    ['a copy whose last PUT was answered: the chunks it cut after go', { rev: 4, hk: { M1: 5 } }, { who: 'server', hist: H({ M1: 9 }) }, 'server', [['g1', { M1: 5 }]]],
    ['the server\'s copy is this device\'s own unanswered write: the copy here is kept', { rev: 4, push: 'm1' }, { who: 'server', hist: H({ M1: 6 }), sync: { uid: 'U1', rev: 4, push: 'm1' } }, 'local', []],
  ];
  for (const [name, sync, server, who, drops] of cases) {
    const storage = memStorage({ xc_state_U1: JSON.stringify({ version: 5, who: 'local', hist: H({ M1: 8 }), sync: { uid: 'U1', ...sync } }) });
    const api = p => p === '/api/me' ? Promise.resolve({ id: 'U1' }) : p === 'claim' ? Promise.resolve({}) : Promise.resolve({ state: { version: 5, ...server }, rev: 6, updatedAt: 1 });
    const c = bootCtx({ storage, api }), d = dropsOf(c);
    await c.ctx.bootAfterAuth();
    assert.equal(c.ctx.S.who, who, name);
    assert.deepEqual(d, drops, name);
    if (who === 'local') assert.equal(c.ctx.XC._base, 6, 'pushed on the server\'s rev');
  }
});

test('a device that leads again sends the chart chunks it kept; a takeover that fails does not', async () => {
  const env = api => {
    let flushes = 0;
    const r = run(HELPERS + TAKE, {
      XC: XC0({ follower: true, booted: true }), S: { ui: {} }, LS_KEY: 'xc_state_U1',
      xcClaimLease: async () => true, xcApi: api, migrateState() {}, normalizeState() {}, saveNow() {}, anchorClockToReal() {},
      xcStartLivePublish() {}, xcPushState() {}, bootMarket() {}, loopShouldRun: () => true, startLoop() {},
      document: { hidden: false }, xcReleaseAfterPush() {}, xcBecomeFollower() {}, toast() {}, histFlush() { flushes++; },
    });
    return { ...r, flushes: () => flushes };
  };
  const ok = env(async () => ({ state: { version: 5 }, rev: 3 }));
  await ok.ctx.xcTakeOver(false);
  assert.equal(ok.flushes(), 1);
  const bad = env(() => Promise.reject(httpErr(500, { error: 'Ошибка сервера — попробуйте позже' })));
  await bad.ctx.xcTakeOver(false);
  assert.equal(bad.flushes(), 0);
});

/* ---------------- sync-3: a stale tab's 401 ---------------- */
test('a stale tab\'s 401 leaves the sign-in another tab stored; a tab\'s own sign-out still clears it', async () => {
  const storage = memStorage({ xc_token: 'T1', xc_email: 'a@example.test', xc_uid: 'U1', xc_state_U1: '{"version":5}' });
  const tab = () => run(HELPERS + API + SESSION, {
    XC: XC0({ token: 'T1' }), S: null, LS_KEY: 'xc_state_U1', localStorage: storage, modalEl: null, _authMode: 'login',
    fetch: async () => reply(401, { error: 'Не авторизован' }), stopLoop() {}, screenAuth() {},
  });
  const one = tab(), two = tab();
  one.ctx.xcClearSession();                                          // tab 1 signs out ...
  assert.equal(storage.getItem('xc_token'), null);
  assert.equal(storage.getItem('xc_uid'), null);
  one.ctx.xcSetSession({ token: 'T2', email: 'a@example.test', id: 'U1' });   // ... and in again
  await assert.rejects(two.ctx.xcApi('GET', '/api/state?live=1'), e => e.status === 401);   // tab 2, still on T1
  assert.equal(two.ctx.XC.token, null, 'the stale tab itself is signed out');
  assert.equal(storage.getItem('xc_token'), 'T2', 'the other tab\'s sign-in is kept');
  assert.equal(storage.getItem('xc_email'), 'a@example.test');
  assert.equal(storage.getItem('xc_uid'), 'U1');
  assert.equal(storage.getItem('xc_state_U1'), '{"version":5}');
});

/* ---------------- sync-4: a session lost while a month or a jump plays ---------------- */
test('a session lost during a month\'s generation disowns it: nothing is drawn over the sign-in and the market does not start', async () => {
  const job = { kind: 'gen', cancel: false };
  const lost = run(HELPERS + API + SESSION, {
    XC: XC0(), S: {}, LS_KEY: 'xc_state_U1', localStorage: memStorage(), modalEl: null, _authMode: 'login', _simBusy: job,
    fetch: async () => reply(401, { error: 'Не авторизован' }), stopLoop() {}, screenAuth() {},
  });
  await assert.rejects(lost.ctx.xcApi('PUT', '/api/state', '{}'));
  assert.equal(job.cancel, true);
  assert.equal(job.lost, true, 'simGenerate / simJump return without their render');
  const env = () => {
    const gen = deferred(), seen = { html: 0, renders: 0, goes: 0, gens: 0 };
    const r = run(MARKET, {
      XC: XC0({ booted: true }), S: { genTo: 5 }, _simBusy: null, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
      render() { seen.renders++; }, simGenerate: () => { seen.gens++; return gen.promise; }, histBackfill() {},
      app: () => ({ set innerHTML(v) { seen.html++; } }), document: { getElementById: () => null },
    });
    return { ...r, gen, seen };
  };
  const a = env();
  a.ctx.bootMarket(() => a.seen.goes++);
  assert.equal(a.seen.html, 1, 'the progress card');
  a.ctx.XC.token = null; a.ctx.XC.booted = false;                     // (xcSessionLost)
  a.ctx.genScreen(0.5);
  assert.equal(a.seen.html, 1, 'no progress card over the sign-in');
  a.gen.resolve(true);
  await flush();
  assert.equal(a.seen.renders, 0, 'no terminal over the sign-in');
  assert.equal(a.seen.goes, 0, 'the market does not start');
  a.ctx.bootMarket(() => a.seen.goes++);
  assert.equal(a.seen.gens, 1, 'signed out: nothing opens');
  // the session still on: the month opens the market as before
  const b = env();
  b.ctx.bootMarket(() => b.seen.goes++);
  b.gen.resolve(true);
  await flush();
  assert.equal(b.seen.renders, 1);
  assert.equal(b.seen.goes, 1);
});

/* ---------------- interaction-1: the logout ---------------- */
test('during a logout the watchdog does not restart the market, the lease is handed back, and a re-render keeps the guard', async () => {
  const put = deferred(), order = [];
  let starts = 0, resyncs = 0, screens = [];
  const job = { kind: 'jump', cancel: false };
  const { ctx } = run(HELPERS + API + SESSION + PUSH + FINAL + LOOP + 'function bindLogout(){\n' + LOGOUT + 'return doLogout; }', {
    XC: XC0({ booted: true }), S: {}, LS_KEY: 'xc_state_U1', localStorage: memStorage(), modalEl: null, _authMode: 'login',
    _loopRunning: true, _bootPaused: false, _simBusy: null, _lastFrameReal: Date.now(), document: { visibilityState: 'visible', hidden: false },
    statePutBody: () => '{"state":{}}', syncBadge() {}, xcBecomeFollower() {}, toast() {}, screenAuth: m => screens.push(m),
    stopLoop() { ctx._loopRunning = false; },
    startLoop() { starts++; ctx._loopRunning = true; ctx.XC._dirty = true; },   // (the engine's save() would mark it dirty at once)
    xcResync() { resyncs++; },
    fetch: async (p, opt) => {
      const body = opt.body ? JSON.parse(opt.body) : {};
      order.push(p === '/api/state' ? (body.op || opt.method) : p);
      return opt.method === 'PUT' ? put.promise : reply(200, { ok: true });
    },
  });
  ctx._simBusy = job;
  const out = ctx.bindLogout()();
  await flush();
  assert.equal(ctx.XC._leaving, true);
  assert.equal(job.lost, true, 'a jump running stops and is disowned');
  assert.equal(ctx.loopShouldRun(), false);
  ctx._simBusy = null;
  ctx.resumeLoop();                                                  // the 2 s watchdog (or a touch, a focus)
  assert.equal(starts, 0, 'the market does not run again under the final upload');
  assert.equal(resyncs, 0);
  await ctx.bindLogout()();                                          // a re-render binds a new handler: a second tap
  assert.deepEqual(order, ['PUT']);
  put.resolve(reply(200, { rev: 9, updatedAt: 1, lease: { mine: true } }));
  await out;
  assert.deepEqual(order, ['PUT', 'release', '/api/auth/logout']);
  assert.equal(ctx.XC._leaving, false, 'the session cleared ends it');
  assert.equal(ctx.XC.token, null);
  assert.deepEqual(screens, ['Вы вышли из аккаунта']);
});

test('while signing out the live frame and the resync stand down', async () => {
  const sent = [];
  const live = run(HELPERS + LIVE, {
    XC: XC0({ _leaving: true }), S: {}, LS_KEY: 'xc_state_U1', _loopRunning: true,
    xcApi: (...a) => { sent.push(a); return Promise.resolve({}); }, xcLiveFrame: () => ({}), execRemoteOps() {}, xcBecomeFollower() {},
  });
  live.ctx.xcStartLivePublish();
  for (const { fn } of live.intervals.values()) fn();
  assert.equal(sent.length, 0, 'no op:live (it took the lease back for 20 s)');
  live.ctx.XC._leaving = false;
  for (const { fn } of live.intervals.values()) fn();
  assert.equal(sent.length, 1);
  const rs = run(HELPERS + RESYNC, { XC: XC0({ booted: true, _leaving: true }), S: {}, LS_KEY: 'xc_state_U1', xcApi: (...a) => { sent.push(a); return Promise.resolve({}); } });
  await rs.ctx.xcResync();
  assert.equal(sent.length, 1, 'no resync (its claim came after the release)');
});

/* ---------------- interaction-4: a boot that hangs ---------------- */
test('the way in waits 10 s at most for /api/me and /api/state, then falls into the error paths; nothing else is cut short', async () => {
  const seen = [];
  const hang = (p, opt) => { seen.push({ p, signal: opt.signal }); return new Promise((_, no) => { if (opt.signal) opt.signal.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))); }); };
  const env = (xc, fetch) => run(HELPERS + API, { XC: XC0(xc), S: {}, LS_KEY: 'xc_state_U1', AbortController, fetch, xcSessionLost() {}, xcFinalPush: async () => {} });
  for (const p of ['/api/me', '/api/state?sid=tab-1', '/api/state']) {
    const { ctx, timers } = env({}, hang);
    const req = ctx.xcApi(p === '/api/state' ? 'POST' : 'GET', p, p === '/api/state' ? { op: 'claim' } : null);
    const t = [...timers.values()].find(x => x.ms === 10000);
    assert.ok(t, p);
    t.fn();
    await assert.rejects(req, e => e.status === 0 && e.message === 'Нет связи с сервером', p);
  }
  // signed in and running: no limit (a mirror's poll, the pushes); the sign-in's own requests have 20 s (2026-12-24, slow-link-12-24)
  for (const [xc, p] of [[{ booted: true }, '/api/state?live=1'], [{ booted: true }, '/api/hist']]) {
    const { ctx, timers } = env(xc, async (q, opt) => { seen.push({ p: q, signal: opt.signal }); return reply(200, {}); });
    await ctx.xcApi('GET', p);
    assert.equal(seen.at(-1).signal, undefined, p);
    assert.equal(timers.size, 0, p);
  }
  // the answer started in time: the limit goes (a big state may download as long as it takes)
  const { ctx, timers } = env({}, async () => reply(200, { ok: 1 }));
  assert.deepEqual(await ctx.xcApi('GET', '/api/me'), { ok: 1 });
  assert.equal(timers.size, 0);
});

test('twelve seconds of a blank page while signed in bring up the retry card, and the retry supersedes the boot still waiting', async () => {
  for (const [name, xc, filled, want] of [['blank, signed in', { token: 'T', booted: false }, false, 1], ['something on screen', { token: 'T', booted: false }, true, 0],
    ['signed out', { token: null, booted: false }, false, 0], ['booted', { token: 'T', booted: true }, false, 0]]) {
    let offline = 0;
    const host = { firstElementChild: filled ? {} : null };
    const { timers } = run(OPEN, {
      XC: xc, xcOffline() { offline++; host.firstElementChild = {}; }, _themeTC: null, requestAnimationFrame: f => f(),
      MutationObserver: class { observe() {} disconnect() {} },
      document: { getElementById: id => (id === 'boot' ? { classList: { add() {} }, remove() {} } : host),
        documentElement: { dataset: {}, classList: { remove() {} } }, querySelector: () => null },
    });
    [...timers.values()].find(t => t.ms === 12000).fn();
    assert.equal(offline, want, name);
  }
  // boot 1 hangs; the card's retry starts boot 2, which opens the account; boot 1's late answers are dropped
  let phase = 1;
  const hung = [];
  const api = p => phase === 1 ? new Promise((yes, no) => hung.push({ p, yes, no }))
    : p === '/api/me' ? Promise.resolve({ id: 'U1' }) : p === 'claim' ? Promise.resolve({}) : Promise.resolve({ state: { version: 5, who: 'boot 2' }, rev: 3, updatedAt: 1 });
  const { ctx, calls } = bootCtx({ storage: memStorage(), api });
  const first = ctx.bootAfterAuth();
  await flush();
  phase = 2;
  await ctx.bootAfterAuth();
  assert.equal(ctx.S.who, 'boot 2');
  for (const h of hung) h.yes(h.p === '/api/me' ? { id: 'U1' } : h.p === 'claim' ? {} : { state: { version: 5, who: 'boot 1' }, rev: 2, updatedAt: 1 });
  await first;
  await flush();
  assert.equal(ctx.S.who, 'boot 2');
  assert.equal(calls.finished, 1);
  assert.equal(calls.pushed, 1);
  assert.equal(calls.offline.length, 0);
});

/* ---------------- ui-4: the mirror's beat ---------------- */
test('a mirror\'s beat rebuilds the screen only when its shape changed; otherwise it only moves the live figures', async () => {
  const mirror = () => ({ sync: { uid: 'U1', rev: -1 }, price: { mid: 1 }, positions: [{ id: 1 }], pendings: [], history: [], candles: {}, ins: {}, news: {}, account: {} });
  const env = (answers, S) => {
    const seen = { renders: 0, kicks: 0 };
    let n = 0;
    const r = run(HELPERS + APPLY + POLL, {
      XC: XC0({ follower: true, rev: 3 }), S, LS_KEY: 'xc_state_U1', document: { hidden: false },
      xcApi: async () => answers[n++], xcTakeOver() {}, recalcAccount() {}, migrateState() {}, normalizeState() {},
      xcSafeRender() { seen.renders++; }, uiKick() { seen.kicks++; },
    });
    return { ...r, seen };
  };
  const beat = live => ({ lease: { free: false, mine: false }, rev: 3, liveAt: 2, updatedAt: 1, live: { histTop: [], histLen: 0, pendings: [], ...live } });
  const same = env([beat({ price: { mid: 2 }, positions: [{ id: 1 }] })], mirror());
  await same.ctx.xcPollLive();
  assert.equal(same.ctx.S.price.mid, 2, 'the frame is applied');
  assert.deepEqual(same.seen, { renders: 0, kicks: 1 }, 'only the live figures');
  const opened = env([beat({ positions: [{ id: 1 }, { id: 2 }] })], mirror());
  await opened.ctx.xcPollLive();
  assert.deepEqual(opened.seen, { renders: 1, kicks: 0 }, 'a trade opened on the driver');
  const full = env([{ lease: { free: false, mine: false }, rev: 4 }, { state: { ...mirror(), who: 'full' }, rev: 4 }], mirror());
  await full.ctx.xcPollLive();
  assert.equal(full.ctx.S.who, 'full');
  assert.deepEqual(full.seen, { renders: 1, kicks: 0 }, 'a full state came');
  const due = env([beat({ positions: [{ id: 1 }] })], { ...mirror(), _needRender: true });
  await due.ctx.xcPollLive();
  assert.deepEqual(due.seen, { renders: 1, kicks: 0 }, 'a render was due');
});
