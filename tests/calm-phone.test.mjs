// THE PHONE STAYS COOL (the owner 2026-12-22: «почему телефон греется во время игры, такого быть не должно»). The whole state
// (~600 KB) went to the server again as soon as the last copy had gone: ~380 KB a second on a phone's link, over a gigabyte
// an hour, and to the phone's storage every second. Held here: what goes out in an hour of play nobody touches, that a
// trade still goes at once, that a device that is watched keeps the old pace, and how the server knows that it is.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const CODE = sec('let saveTimer = null', 'function saveNow(){') + 'function saveNow(){ stored++; }\n'
  + sec('/* Driver side: publish the frame', '/* Become the driver') + sec('const XC_CALM_MS', '/* Reliable save');

// the app's own timers on a clock of its own; a PUT takes `lag` ms to go up
function phone({ lag = 1500, watch = false } = {}) {
  let now = 1e12, id = 0; const T = new Map(), net = [], ctx = {
    console, Math, Object, JSON, Promise, stored: 0, _loopRunning: true, LS_KEY: 'k', stateJSON: () => 'x', S: { sync: { uid: 'U' }, hist: { k: {} } },
    Date: class extends Date { static now() { return now; } }, window: {}, localStorage: { setItem() { ctx.stored++; } },
    setTimeout: (fn, ms) => { T.set(++id, { fn, at: now + (ms || 0) }); return id; }, clearTimeout: k => T.delete(k),
    setInterval: (fn, ms) => { T.set(++id, { fn, at: now + ms, every: ms }); return id; },
    XC: { token: 't', uid: 'U', follower: false, _base: null, sid: 's' }, xcSession: () => ({}), xcSessionCurrent: () => true, xcPutBody: () => 'x'.repeat(600000),
    xcLiveFrame: () => 'x'.repeat(7000), xcSynced() {}, syncBadge() {}, xcBecomeFollower() {}, xcAdoptServer() {}, execRemoteOps() {},
    xcApi: (m, p, body) => { const live = m === 'POST'; net.push([now, live ? 'live' : 'put', live ? 7000 : body.length]);
      return new Promise(r => ctx.setTimeout(() => r(live ? { ops: [], ...(ctx.watch == null ? {} : { watch: ctx.watch }) } : { rev: 1 }), live ? 80 : lag)); }
  };
  ctx.window.requestIdleCallback = fn => fn(); ctx.watch = watch;
  vm.createContext(ctx); vm.runInContext(CODE + '\nglobalThis.save = save; globalThis.saveTick = saveTick;', ctx);
  ctx.xcStartLivePublish();
  const run = async (ms, each) => { const end = now + ms; while (now < end) { now += 60; if (each) each(); ctx.saveTick();        // (the engine's frame)
    for (const [k, t] of [...T]) if (t.at <= now) { if (t.every) t.at += t.every; else T.delete(k); t.fn(); }
    await null; await null; await null; await null; } };
  return { ctx, net, run, now: () => now, of: (k, from = 0) => net.filter(x => x[1] === k && x[0] >= from) };
}

test('an hour nobody touches: a copy a minute, not one after another', async () => {
  const p = phone(); await p.run(20000); const t = p.now(); p.ctx.stored = 0; await p.run(10 * 60000);
  const puts = p.of('put', t), kb = p.net.filter(x => x[0] >= t).reduce((a, x) => a + x[2], 0) / 1024 / 600;
  assert.ok(puts.length >= 8 && puts.length <= 11, puts.length + ' copies in ten minutes');
  assert.ok(kb < 14, 'about ten kilobytes a second, not hundreds: ' + kb.toFixed(1));
  assert.ok(p.of('live', t).length <= 110, 'the live beat every six seconds');
  assert.ok(p.of('live', t).every((x, i, a) => !i || x[0] - a[i - 1][0] < 8000), 'often enough for the 20 s lease');
  assert.ok(p.ctx.stored >= 110 && p.ctx.stored <= 140, 'written to the phone every five seconds: ' + p.ctx.stored);
});

test('something done goes within seconds, and at once when it must - even with a copy still on its way', async () => {
  const p = phone(); await p.run(90000); let t = p.now(), w = p.ctx.stored;
  p.ctx.save(); await p.run(1200); assert.equal(p.ctx.stored, w + 1, 'on the phone within the second');
  await p.run(4000); assert.ok(p.of('put', t).length >= 1 && p.of('put', t)[0][0] - t < 5000, 'on the server within five');
  await p.run(20000); t = p.now(); p.ctx.xcPushState(true); assert.equal(p.of('put', t).length, 1);
  await p.run(300); p.ctx.xcPushState(true); assert.equal(p.of('put', t).length, 1, 'one at a time');
  await p.run(1600); assert.equal(p.of('put', t).length, 2, 'the second right after the first');
  await p.run(6000); assert.equal(p.of('put', t).length, 2, 'and no third');
});

test('watched by another device: the old pace, the whole state at once as it comes; an older server: as before', async () => {
  const p = phone(); await p.run(100000); p.ctx.watch = true; const t = p.now(); await p.run(8000);
  assert.ok(p.of('put', t).length >= 1 && p.of('put', t)[0][0] - t < 7000, 'the newcomer gets a fresh copy');
  await p.run(4000); const t1 = p.now(); await p.run(60000);
  assert.ok(p.of('live', t1).length >= 45, 'a frame a second or so: ' + p.of('live', t1).length); assert.ok(p.of('put', t1).length >= 4 && p.of('put', t1).length <= 9, 'a copy every eight seconds: ' + p.of('put', t1).length);
  const q = phone({ watch: null }); await q.run(5000); const t2 = q.now(); await q.run(60000);
  assert.ok(q.of('live', t2).length >= 45 && q.of('put', t2).length >= 4, 'a server that says nothing is taken for a watched one');
});

test('the market\'s own beats are the calm ones; the cloud mark is not rewritten with the same words', () => {
  assert.match(sec('function finishFrame(nowR, newsOn){', '\n}\n'), /\n  saveTick\(\);$/);
  assert.ok(!/[^a-zA-Z]save\(\)/.test(sec('function normalTickFire(){', '\n}\n')));
  assert.match(sec('function syncBadge(){', '\n}\n'), /if\(el\._t === t\) return;/);
  assert.match(sec('async function xcPollLive(){', '\n}\n'), /document\.hidden \? "&hid=1" : ""/);
});

const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'xaucore-calm-'));
process.env.TURSO_DATABASE_URL = 'file:' + path.join(temp, 'test.db').replaceAll('\\', '/').replaceAll('#', '%23');
delete process.env.TURSO_AUTH_TOKEN;
const { db, ensureSchema } = await import('../api/_lib/db.js');
const { default: state } = await import('../api/state.js');
await ensureSchema();
after(async () => { db.close(); await fsp.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });

test('the server tells the driving device whether another one follows it', async () => {
  await db.execute({ sql: 'INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)', args: ['user', 'test@example.invalid', 'h', 's', Date.now()] });
  await db.execute({ sql: 'INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)', args: ['tok', 'user', Date.now(), Date.now() + 600000] });
  const call = async (method, body, query = {}) => { const r = {}; await state({ method, body, query, headers: { authorization: 'Bearer tok' } }, { setHeader() {}, status(c) { r.status = c; return this; }, json(b) { r.body = b; return this; } }); return r; };
  const beat = async () => { const r = await call('POST', { op: 'live', sid: 'phone', delivery: 'ack', cv: 3, live: { p: 1 } }); assert.equal(r.status, 200); return r.body.watch; };
  await call('POST', { op: 'claim', sid: 'phone' });
  assert.equal(await beat(), false, 'alone');
  await call('GET', undefined, { live: '1', sid: 'phone' }); assert.equal(await beat(), false, 'its own question is nobody else\'s');
  await call('GET', undefined, { live: '1', sid: 'tablet', hid: '1' }); assert.equal(await beat(), false, 'a screen that is off does not watch');
  const m = await call('GET', undefined, { live: '1', sid: 'tablet' }); assert.deepEqual(m.body.live, { p: 1 }); assert.equal('watch_at' in m.body, false);
  assert.equal(await beat(), true, 'watched');
  await db.execute({ sql: 'UPDATE states SET watch_at = ? WHERE user_id = ?', args: [Date.now() - 20000, 'user'] });
  assert.equal(await beat(), false, 'gone for a while: alone again');
});
