// PHONES ON THE PROJECT'S OWN SERVER CODE (api/state.js on a throw-away database), for the tests of saving and of several devices.
// Each runs the page's real saving, lease, frame and boot code in a vm; the market is a stub that makes a bar a minute.
//   const acc = await account(), D = disk(), a = await playing(acc, D);   // a phone with one trade open, its copy up on the server
//   a.buy() a.close() await a.run(ms) await a.hide() await a.show() await a.leave() await a.kill() a.off a.deaf a.up a.lat a.slow a.skew   a.ctx (the page's globals)  a.log
//   open(acc, D) - the app opened (the same D: the same phone); clock.t, clock.add(ms) - one clock for the phones and the server
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const CODE = sec('function guardLock(sym){', '\n}\n') + '\n}\n' + sec('let saveTimer = null', '/* S as JSON') + sec('function statePutBody(js){', 'function resetAll(){') + sec('function xcNewTabSid(){', 'const XC = {')
  + sec('function xcSession(){', 'async function xcApi(') + sec('async function xcClaimLease(force){', '/* ---- the mirror frame ----') + sec('function xcLiveFrame(){', '/* Turn this tab')
  + sec('/* Driver side: publish the frame', '/* Reliable save') + sec('function startOffline(){', '/* ---------------- boot ---------------- */');
const PAGE = sec('document.addEventListener("visibilitychange", ()=>{\n    if(document.hidden){', '// Belt-and-suspenders');

const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'xaucore-disk-'));
process.env.TURSO_DATABASE_URL = 'file:' + path.join(temp, 'test.db').replaceAll('\\', '/').replaceAll('#', '%23'); delete process.env.TURSO_AUTH_TOKEN;
const { db, ensureSchema } = await import('../../api/_lib/db.js'), { default: handler } = await import('../../api/state.js');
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
  let id = 0, dead = false; const d = { off: false, deaf: false, up: 3000, lat: 100, slow: 0, skew: 0 }, T = new Map(), live = new Map(D.ls), log = { toasts: [], put: 0, idb: 0, ls: 0, beats: [], renders: 0 }, held = [], page = {};
  const later = f => new Promise((res, rej) => queueMicrotask(() => { try { if (!dead) res(f()); } catch (e) { rej(e); } }));
  const store = { put(v, k) { log.idb++; D.idb.set(k, structuredClone(v)); return {}; }, get(k) { const q = {}; later(() => { q.result = structuredClone(D.idb.get(k)); q.onsuccess(); }); return q; } };
  const base = { transaction() { const t = { objectStore: () => store, commit() {} }; later(() => t.oncomplete && t.oncomplete()); return t; }, close() {} };
  const idb = { open() { const q = { result: base }; later(() => q.onsuccess()); return q; } };
  const ctx = vm.createContext({
    console: { warn() {}, error() {}, log() {} }, JSON, Math, Object, Array, Set, Map, Number, String, Promise, TextEncoder, TextDecoder, encodeURIComponent, AbortController, structuredClone,
    Date: class extends Date { static now() { return now + d.skew; } }, window: { requestIdleCallback: f => f() }, location: { search: '' }, L: x => x, S: null, LS_KEY: 'xc_state_' + acc.uid,
    localStorage: { getItem: k => live.has(k) ? live.get(k) : null, setItem(k, v) { log.ls++; live.set(k, String(v)); }, removeItem: k => live.delete(k) }, sessionStorage: { getItem: () => null, setItem() {} },
    navigator: { locks: { request: async (name, o, cb) => { const free = !D.locks.has(name); if (free) { D.locks.add(name); held.push(name); } return cb(free ? { name } : null); } } }, crypto: { randomUUID: () => 'sid-' + Math.random().toString(36).slice(2) },
    document: { hidden: false, addEventListener: (t, f) => (page[t] ||= []).push(f) }, _loopRunning: false, _simBusy: null, _rowVer: 0, _xcOwner: null, _xcPreview: null, _xcLook: false, calWanted: () => true,
    setTimeout: (f, ms) => { T.set(++id, { f, at: now + (ms || 0) }); return id; }, clearTimeout: k => T.delete(k), setInterval: (f, ms) => { T.set(++id, { f, at: now + ms, every: ms }); return id; }, clearInterval: k => T.delete(k),
    migrateState() {}, normalizeState() {}, recalcAccount() {}, authPlain() {}, syncBadge() {}, crowdPersist() {}, histFlush() {}, wireLifecycle() {}, xcReleaseAfterPush() {}, histDropUnsent() {}, bootMarket: go => go(), anchorClockToReal: () => false,
    toast: (k, m) => log.toasts.push([k, m]), render() { log.renders++; }, xcSafeRender() { log.renders++; }, app: () => ({}), modalEl: null, restartLoop() {}, loopShouldRun: () => true, execRemoteOps() {}, resumeLoop() {}, xcPollLive() {}, uiKick() {},
    startLoop() { ctx._loopRunning = true; }, stopLoop() { ctx._loopRunning = false; ctx.saveNow(); }, finishBoot() { ctx.XC.booted = true; ctx.startLoop(); }, tradingLocked: () => false, stateJSON: () => JSON.stringify(ctx.S),
    xcBecomeFollower() { ctx.XC.follower = true; if (ctx.S && ctx.S.sync) ctx.S.sync.rev = -1; }, fresh: null,
    // the link: a state takes 3 s to go up, the small things a tenth of one; a dead app hears and sends nothing more
    xcApi: (m, p, body, keep) => new Promise((res, rej) => { const b = typeof body === 'string' ? JSON.parse(body) : body && JSON.parse(JSON.stringify(body)), q = Object.fromEntries(new URL('http://x' + p).searchParams), big = m === 'PUT', beat = b && b.op === 'live';
      if (beat) log.beats.push({ at: now, keep: !!keep, kb: JSON.stringify(b).length / 1024, live: b.live });
      const go = async () => { if (d.off) return rej(Object.assign(new Error('off'), { status: 0 })); if (p === '/api/me') return res({ id: acc.uid }); if (big) log.put++; const r = await acc.call(m, b, q); if (dead) return; if (big && d.deaf) return rej(Object.assign(new Error('off'), { status: 0 })); r.status < 300 ? res(r.body) : rej(Object.assign(new Error('HTTP ' + r.status), { status: r.status, data: r.body })); };
      // (slow: a whole state on its way down - as the server had it when asked)
      if (d.slow && m === 'GET' && p !== '/api/me' && !q.meta && !q.live && !d.off) { T.set(++id, { at: now + 100, f: async () => { const r = await acc.call(m, b, q); T.set(++id, { at: now + d.slow, f: async () => { if (!dead) res(r.body); } }); } }); return; }
      T.set(++id, { f: go, at: now + (big ? d.up : d.lat), sent: !big && !!keep }); })
  });
  if (D.noIdb) ctx.indexedDB = undefined; else ctx.indexedDB = idb;
  vm.runInContext('const XC = this.XC = { token: "t", uid: LS_KEY.slice(9), sid: "", _session: 0, rev: 0, follower: false, booted: false, _pollT: null };\n' + CODE + '\nXC.sid = xcReadTabSid(); Object.assign(this, { save, saveNow, saveTick, xcEnsureTabSid, XD, xcLiveFrame, guardLock, xcResync, xcPushState, xcTakeOver, xcFold, xcBeatBooks });\n' + PAGE, ctx);
  const beat = async () => { for (let k = 0; k < 30; k++) await new Promise(r => setImmediate(r)); };
  // off: no network. deaf: a state goes up, its answer never comes. up / lat / slow: ms of a state up, a small request, a state down.
  // skew: how far this phone's clock is off
  Object.assign(d, { ctx, log, D,
    async run(ms) { const end = now + ms; while (now < end) { now += 100; await new Promise(r => setImmediate(r));
      if (ctx._loopRunning && !ctx.XC.follower && !ctx.XC._early) { const S = ctx.S, a = S.candles.M1; S.simClock += 600; S.price = { mid: +(100 + Math.sin(S.simClock / 9e5) * 4).toFixed(2) }; const t = Math.floor(S.simClock / 60000) * 60, l = a[a.length - 1], p = S.price.mid;   // (a game minute is ten seconds)
        if (l.t === t) { l.c = p; l.h = Math.max(l.h, p); l.l = Math.min(l.l, p); } else a.push({ t, o: l.c, h: Math.max(l.c, p), l: Math.min(l.c, p), c: p, v: 1 }); ctx.saveTick(); }
      let some = false; for (const [k, x] of [...T]) if (x.at <= now) { some = true; if (x.every) x.at += x.every; else T.delete(k); await x.f(); } if (some) await beat(); } },
    buy() { const S = ctx.S; S.positions.push({ id: 7, side: 'buy', volume: .1, entry: S.price.mid, openTime: S.simClock }); ctx.save(); },
    close() { const S = ctx.S, p = S.positions.pop(); S.account.balance += 25; S.history.unshift({ id: p.id, closeTime: S.simClock, net: 25 }); ctx.save(); },
    // put away properly: the last copy up, then the lease given back (xcReleaseAfterPush)
    async leave() { await d.hide(); await d.run(6000); await acc.call('POST', { op: 'release', sid: ctx.XC.sid }); },
    async hide() { ctx.document.hidden = true; for (const f of page.visibilitychange) f(); await beat(); },
    // killed: nothing on its way arrives (but what the browser had been told to keep sending), localStorage as the disk has it
    async kill() { dead = true; for (const x of T.values()) if (x.sent) await x.f(); T.clear(); for (const n of held) D.locks.delete(n); alive.delete(d); await beat(); },
    // back from the background, as resumeLoop does it (the market first, then the question)
    async show() { ctx.document.hidden = false; ctx.startLoop(); ctx.xcResync(); await beat(); },   // (its answers come as the clock runs)
    boot: null });
  d.boot = ctx.bootAfterAuth(); alive.add(d); return d;
}
const hole = S => S.candles.M1.slice(1).some((b, i) => b.t - S.candles.M1[i].t !== 60), books = S => [S.positions.length, S.history.length, S.account.balance];
// playing with a trade open, its copy up on the server
async function playing(acc, D) { const a = open(acc, D); await a.run(4000); assert.ok(a.ctx._loopRunning, 'it runs'); D.ls = new Map([['xc_state_' + acc.uid, a.ctx.localStorage.getItem('xc_state_' + acc.uid)]].filter(e => e[1])); a.buy(); await a.run(12000); assert.deepEqual(books(a.ctx.S), [1, 0, 1000]); return a; }
export const clock = { get t() { return now; }, add(ms) { now += ms; } };
export { html, sec, db, account, disk, open, playing, hole, books };
