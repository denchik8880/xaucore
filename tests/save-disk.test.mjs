// A CLOSED TRADE STAYS CLOSED (user 2026-12-23: «я закрыл позицию, перезахожу в приложение, она всё равно открыта, и так постоянно»).
// Phones on the project's own server code: the app is killed as an Android phone kills it - the state on its way up is cut, of
// localStorage only what Chromium had let through is on the disk - and opened again: the same phone, the same second, no
// ghost of itself; another device: the trade closed too, the chart without a hole.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const CODE = sec('function guardLock(){', '\n}\n') + '\n}\n' + sec('let saveTimer = null', '/* S as JSON') + sec('function statePutBody(js){', 'function resetAll(){') + sec('function xcNewTabSid(){', 'const XC = {')
  + sec('function xcSession(){', 'async function xcApi(') + sec('async function xcClaimLease(force){', '/* ---- the mirror frame ----') + sec('function xcLiveFrame(){', '/* Turn this tab')
  + sec('/* Driver side: publish the frame', '/* Reliable save') + sec('function startOffline(){', '/* ---------------- boot ---------------- */');
const PAGE = sec('document.addEventListener("visibilitychange", ()=>{\n    if(document.hidden){', '// Belt-and-suspenders');

const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'xaucore-disk-'));
process.env.TURSO_DATABASE_URL = 'file:' + path.join(temp, 'test.db').replaceAll('\\', '/').replaceAll('#', '%23'); delete process.env.TURSO_AUTH_TOKEN;
const { db, ensureSchema } = await import('../api/_lib/db.js'), { default: handler } = await import('../api/state.js');
await ensureSchema();
let now = 1.8e12; const realNow = Date.now; Date.now = () => now;       // (one clock for the phones and the server)
after(async () => { Date.now = realNow; db.close(); await fsp.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });

let nUser = 0;
async function account() {
  const u = 'u' + ++nUser, tok = 'tok' + nUser, t = Date.now();
  await db.execute({ sql: 'INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)', args: [u, u + '@example.invalid', 'h', 's', t] });
  await db.execute({ sql: 'INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)', args: [tok, u, t, t + 9e9] });
  const call = async (method, body, query = {}) => { const r = {}; await handler({ method, body, query, headers: { authorization: 'Bearer ' + tok } }, { setHeader() {}, status(c) { r.status = c; return this; }, json(b) { r.body = b; return this; } }); return r; };
  const T0 = Date.UTC(2027, 0, 8, 15), M1 = Array.from({ length: 60 }, (_, i) => ({ t: T0 / 1000 - (60 - i) * 60, o: 100, h: 101, l: 99, c: 100, v: 1 }));
  await call('PUT', { sid: 'seed', state: { version: 5, cal: 1, ui: { tab: 'markets' }, simClock: T0, price: { mid: 100 }, news: { active: false }, hist: { gen: 'g', k: {} }, candles: { M1 }, ins: {}, account: { balance: 1000 }, positions: [], pendings: [], history: [], _evNext: T0 + 9e9 } });
  await call('POST', { op: 'release', sid: 'seed' });
  return { uid: u, call };
}
// a device: what lies on its disk outlives the app
const disk = () => ({ idb: new Map(), ls: new Map(), locks: new Set(), noIdb: false });
const alive = new Set();
function open(acc, D) {
  let id = 0, dead = false; const T = new Map(), live = new Map(D.ls), log = { put: 0, idb: 0, ls: 0, beats: [], renders: 0 }, held = [], page = {};
  const later = f => new Promise((res, rej) => queueMicrotask(() => { try { if (!dead) res(f()); } catch (e) { rej(e); } }));
  const store = { put(v, k) { log.idb++; D.idb.set(k, structuredClone(v)); return {}; }, get(k) { const q = {}; later(() => { q.result = structuredClone(D.idb.get(k)); q.onsuccess(); }); return q; } };
  const base = { transaction() { const t = { objectStore: () => store, commit() {} }; later(() => t.oncomplete && t.oncomplete()); return t; }, close() {} };
  const idb = { open() { const q = { result: base }; later(() => q.onsuccess()); return q; } };
  const ctx = vm.createContext({
    console: { warn() {}, error() {}, log() {} }, JSON, Math, Object, Array, Set, Map, Number, String, Promise, TextEncoder, TextDecoder, encodeURIComponent, AbortController, structuredClone,
    Date: class extends Date { static now() { return now; } }, window: { requestIdleCallback: f => f() }, location: { search: '' }, L: x => x, S: null, LS_KEY: 'xc_state_' + acc.uid,
    localStorage: { getItem: k => live.has(k) ? live.get(k) : null, setItem(k, v) { log.ls++; live.set(k, String(v)); }, removeItem: k => live.delete(k) }, sessionStorage: { getItem: () => null, setItem() {} },
    navigator: { locks: { request: async (name, o, cb) => { const free = !D.locks.has(name); if (free) { D.locks.add(name); held.push(name); } return cb(free ? { name } : null); } } }, crypto: { randomUUID: () => 'sid-' + Math.random().toString(36).slice(2) },
    document: { hidden: false, addEventListener: (t, f) => (page[t] ||= []).push(f) }, _loopRunning: false, _simBusy: null, _rowVer: 0, _xcOwner: null, _xcPreview: null, _xcLook: false, calWanted: () => true, toast() {},
    setTimeout: (f, ms) => { T.set(++id, { f, at: now + (ms || 0) }); return id; }, clearTimeout: k => T.delete(k), setInterval: (f, ms) => { T.set(++id, { f, at: now + ms, every: ms }); return id; }, clearInterval: k => T.delete(k),
    migrateState() {}, normalizeState() {}, recalcAccount() {}, authPlain() {}, syncBadge() {}, crowdPersist() {}, histFlush() {}, wireLifecycle() {}, xcReleaseAfterPush() {}, histDropUnsent() {}, bootMarket: go => go(), anchorClockToReal: () => false,
    render() { log.renders++; }, xcSafeRender() { log.renders++; }, app: () => ({}), modalEl: null, restartLoop() {}, loopShouldRun: () => true, execRemoteOps() {}, resumeLoop() {}, xcPollLive() {}, uiKick() {},
    startLoop() { ctx._loopRunning = true; }, stopLoop() { ctx._loopRunning = false; ctx.saveNow(); }, finishBoot() { ctx.XC.booted = true; ctx.startLoop(); }, tradingLocked: () => false, stateJSON: () => JSON.stringify(ctx.S),
    xcBecomeFollower() { ctx.XC.follower = true; if (ctx.S && ctx.S.sync) ctx.S.sync.rev = -1; }, fresh: null,
    // the link: a state takes 3 s to go up, the small things a tenth of one; a dead app hears and sends nothing more
    xcApi: (m, p, body, keep) => new Promise((res, rej) => { const b = typeof body === 'string' ? JSON.parse(body) : body && JSON.parse(JSON.stringify(body)), q = Object.fromEntries(new URL('http://x' + p).searchParams), big = m === 'PUT', beat = b && b.op === 'live';
      if (beat) log.beats.push({ at: now, keep: !!keep, kb: JSON.stringify(b).length / 1024, live: b.live });
      const go = async () => { if (p === '/api/me') return res({ id: acc.uid }); if (big) log.put++; const r = await acc.call(m, b, q); if (dead) return; if (big && d.deaf) return rej(Object.assign(new Error('off'), { status: 0 })); r.status < 300 ? res(r.body) : rej(Object.assign(new Error('HTTP ' + r.status), { status: r.status, data: r.body })); };
      T.set(++id, { f: go, at: now + (big ? 3000 : 100), sent: !big && !!keep }); })
  });
  if (D.noIdb) ctx.indexedDB = undefined; else ctx.indexedDB = idb;
  vm.runInContext('const XC = this.XC = { token: "t", uid: LS_KEY.slice(9), sid: "", _session: 0, rev: 0, follower: false, booted: false, _pollT: null };\n' + CODE + '\nXC.sid = xcReadTabSid(); Object.assign(this, { save, saveNow, saveTick, xcEnsureTabSid, XD, xcLiveFrame, guardLock });\n' + PAGE, ctx);
  const beat = async () => { for (let k = 0; k < 30; k++) await new Promise(r => setImmediate(r)); };
  const d = { ctx, log, D,
    async run(ms) { const end = now + ms; while (now < end) { now += 100; await new Promise(r => setImmediate(r));
      if (ctx._loopRunning && !ctx.XC.follower && !ctx.XC._early) { const S = ctx.S, a = S.candles.M1; S.simClock += 600; S.price = { mid: +(100 + Math.sin(S.simClock / 9e5) * 4).toFixed(2) }; const t = Math.floor(S.simClock / 60000) * 60, l = a[a.length - 1], p = S.price.mid;   // (a game minute is ten seconds)
        if (l.t === t) { l.c = p; l.h = Math.max(l.h, p); l.l = Math.min(l.l, p); } else a.push({ t, o: l.c, h: Math.max(l.c, p), l: Math.min(l.c, p), c: p, v: 1 }); ctx.saveTick(); }
      let some = false; for (const [k, x] of [...T]) if (x.at <= now) { some = true; if (x.every) x.at += x.every; else T.delete(k); await x.f(); } if (some) await beat(); } },
    buy() { const S = ctx.S; S.positions.push({ id: 7, side: 'buy', volume: .1, entry: S.price.mid, openTime: S.simClock }); ctx.save(); },
    close() { const S = ctx.S, p = S.positions.pop(); S.account.balance += 25; S.history.unshift({ id: p.id, closeTime: S.simClock, net: 25 }); ctx.save(); },
    async hide() { ctx.document.hidden = true; for (const f of page.visibilitychange) f(); await beat(); },
    // killed: nothing on its way arrives (but what the browser had been told to keep sending), localStorage as the disk has it
    async kill() { dead = true; for (const x of T.values()) if (x.sent) await x.f(); T.clear(); for (const n of held) D.locks.delete(n); alive.delete(d); await beat(); },
    boot: null };
  d.boot = ctx.bootAfterAuth(); alive.add(d); return d;
}
const hole = S => S.candles.M1.slice(1).some((b, i) => b.t - S.candles.M1[i].t !== 60), books = S => [S.positions.length, S.history.length, S.account.balance];
// playing with a trade open, its copy up on the server
async function playing(acc, D) { const a = open(acc, D); await a.run(4000); assert.ok(a.ctx._loopRunning, 'it runs'); D.ls = new Map([['xc_state_' + acc.uid, a.ctx.localStorage.getItem('xc_state_' + acc.uid)]].filter(e => e[1])); a.buy(); await a.run(12000); assert.deepEqual(books(a.ctx.S), [1, 0, 1000]); return a; }

test('closed, the app swiped away before the state had gone up: opened again it is closed, from the same second, and not as a mirror of itself', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D), sid = a.ctx.XC.sid;
  a.close(); await a.run(700); await a.hide(); const clock = a.ctx.S.simClock; await a.kill();
  assert.equal((await acc.call('GET')).body.state.positions.length, 1, 'the server\'s copy still has it open');
  now += 3000; const b = open(acc, D); await b.run(1200);
  assert.deepEqual(books(b.ctx.S), [0, 1, 1025]); assert.equal(b.ctx.XC.follower, false, 'its own ghost\'s lease does not stop it'); assert.equal(b.ctx.XC.sid, sid);
  assert.ok(b.ctx.S.simClock >= clock && b.ctx.S.simClock - clock < 9000, 'the market goes on from where it was'); assert.equal(hole(b.ctx.S), false);
  await b.run(9000); const s = (await acc.call('GET')).body.state; assert.deepEqual(books(s), [0, 1, 1025], 'and the server has it by now');
});

test('killed without a word a moment after the trade: the same', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D);
  a.close(); await a.run(400); await a.kill(); now += 60000;
  const b = open(acc, D); await b.run(1500); assert.deepEqual(books(b.ctx.S), [0, 1, 1025]);
});

test('opened on another device: a mirror while the lease of the killed one lasts, then the market from its last frame - the trade closed, no hole', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D);
  await a.run(45000); a.close(); await a.run(700); await a.hide(); const clock = a.ctx.S.simClock; await a.kill();     // (45 s of the market since the last copy)
  const r = (await acc.call('GET')).body; assert.equal(r.state.positions.length, 1); assert.ok(r.live && r.live.positions.length === 0 && r.live.simClock - r.state.simClock > 200000, 'the frame is minutes ahead of the copy');
  const c = open(acc, disk()); await c.run(1500); assert.equal(c.ctx.XC.follower, true); assert.notEqual(c.ctx.XC.sid, a.ctx.XC.sid);
  now += 21000; const tk = c.ctx.xcTakeOver(false); await c.run(500); await tk;
  assert.equal(c.ctx.XC.follower, false); assert.deepEqual(books(c.ctx.S), [0, 1, 1025]); assert.ok(c.ctx.S.simClock >= clock); assert.equal(hole(c.ctx.S), false, 'every minute between them came along');
});

test('back from the background with the last answer lost: the server\'s copy is this phone\'s own, a trade closed at once stays closed', async () => {
  for (const old of [false, true]) {
    const acc = await account(), a = await playing(acc, disk()), call = acc.call;
    if (old) acc.call = async (m, b, q) => { const r = await call(m, b, q); if (q && q.meta) delete r.body.push; return r; };   // (a server that does not say whose copy it is)
    a.deaf = true; await a.hide(); await a.run(6000); a.deaf = false; assert.ok((await call('GET')).body.rev > a.ctx.XC.rev, 'it landed, unheard of');
    a.ctx.document.hidden = false; a.ctx.startLoop(); const back = a.ctx.xcResync(); a.close(); await a.run(1500); await back; await a.run(8000);
    assert.deepEqual(books(a.ctx.S), [0, 1, 1025]); assert.deepEqual(books((await call('GET')).body.state), [0, 1, 1025]);
  }
});

test('another device\'s newer market on its way down: nothing is traded on the one it replaces', async () => {
  const acc = await account(), a = await playing(acc, disk()); await a.hide(); await a.run(6000); await acc.call('POST', { op: 'release', sid: a.ctx.XC.sid });
  const s = (await acc.call('GET')).body.state; s.sync = { push: 'theirs' }; s.positions = []; s.history = [{ id: 7, closeTime: 1 }]; await acc.call('PUT', { sid: 'pc', state: s }); await acc.call('POST', { op: 'release', sid: 'pc' });
  a.ctx.document.hidden = false; a.ctx.startLoop(); const back = a.ctx.xcResync(); await a.run(100); assert.equal(a.ctx.XC._adopting, true); assert.equal(a.ctx.guardLock(), true, 'held');
  await a.run(600); await back; assert.equal(a.ctx.guardLock(), false); assert.deepEqual(books(a.ctx.S), [0, 1, 1000], 'theirs');
});

test('a release between the copy and the frame, or bars missing: the accounts alone are taken; an order already run is not run again', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D), fold = (r, S) => { a.ctx.S = S; return a.ctx.xcFold(r); };
  a.close(); a.ctx.S.appliedOps = ['o1']; const live = JSON.parse(JSON.stringify(a.ctx.xcLiveFrame())), was = () => ({ simClock: live.simClock - 60000, price: { mid: 1 }, news: {}, candles: { M1: [{ t: live.candles.M1[0].t, o: 1, h: 1, l: 1, c: 1, v: 1 }] }, ins: {}, account: { balance: 5 }, positions: [{ id: 7 }], pendings: [], history: [], appliedOps: ['o0'] });
  const s0 = was(); assert.equal(fold({ live }, s0), true); assert.deepEqual(books(s0), [0, 1, 1025]); assert.equal(s0.simClock, live.simClock); assert.deepEqual([...s0.appliedOps], ['o0', 'o1']);
  for (const [name, o] of [['a release', { _evNext: live.simClock - 1000 }], ['a hole', { candles: { M1: [{ t: live.candles.M1[0].t - 600, o: 1, h: 1, l: 1, c: 1, v: 1 }] } }]]) {
    const s = Object.assign(was(), o), t = s.simClock; assert.equal(fold({ live }, s), true); assert.deepEqual(books(s), [0, 1, 1025], name); assert.equal(s.simClock, t, name + ': the market stays'); assert.equal(s.price.mid, 1); }
  const newer = Object.assign(was(), { simClock: live.simClock + 1 }); assert.equal(fold({ live }, newer), false, 'a copy newer than the frame is left alone'); assert.equal(newer.positions.length, 1);
  assert.equal(fold({ live: Object.assign({}, live, { gen: 'another' }) }, Object.assign(was(), { hist: { gen: 'g' } })), false, 'the frame of a market the account has left');
  for (const r of [null, {}, { live: null }, { live: 5 }, { live: { simClock: 9e15 } }]) assert.equal(fold(r, was()), false);
});

test('a phone whose browser has no IndexedDB: the copy in localStorage is old, the trade comes back from the frame', async () => {
  const acc = await account(), D = disk(); D.noIdb = true; const a = await playing(acc, D);
  assert.ok(a.log.ls > 0); a.close(); await a.run(700); await a.hide(); await a.kill(); now += 25000;
  const b = open(acc, D); await b.run(1500); assert.deepEqual(books(b.ctx.S), [0, 1, 1025]);
});

test('two tabs of one browser: the living one keeps its id, the other gets one of its own', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D), b = open(acc, D); await b.run(500);
  assert.notEqual(b.ctx.XC.sid, a.ctx.XC.sid); assert.equal(b.ctx.XC.follower, true, 'and follows it');
  const n = b.log.idb; b.ctx.save(); await b.run(1500); b.ctx.saveNow(); assert.equal(b.log.idb, n, 'a mirror\'s copy never takes the place of the driving one\'s on the disk');
});

test('the phone stays cool: a few writes a minute while the market moves, a trade one small message at once, nothing said twice', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D); await a.run(20000);
  a.log.idb = a.log.ls = 0; a.log.beats.length = 0; const puts = a.log.put; await a.run(5 * 60000);
  assert.ok(a.log.idb <= 5 * 4 && a.log.idb >= 9, a.log.idb + ' copies to the disk in five minutes'); assert.equal(a.log.ls, 0, 'none to localStorage'); assert.ok(a.log.put - puts <= 6, 'a state a minute');
  assert.ok(a.log.beats.every(b => !b.keep && b.kb < 12), 'the ordinary frame stays small');
  a.log.beats.length = 0; const t = now; a.close(); await a.run(1500); const told = a.log.beats.filter(b => b.keep);
  assert.equal(told.length, 1); assert.ok(told[0].at - t <= 1000 && told[0].kb < 12); assert.equal(told[0].live.positions.length, 0);
  a.ctx.save(); await a.run(1500); assert.equal(a.log.beats.filter(b => b.keep).length, 1, 'a setting changed is no trade');
});
