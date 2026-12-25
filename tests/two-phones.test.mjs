// TWO PHONES ON ONE ACCOUNT (the audit of 2026-12-24, its second run: r18-2, r18-1 / f18-5, f18-1, f18-2, f18-3, f18-6; numbers 18, 151).
// The phones of tests/lib/phones.mjs run on the project's own server code. What one of them did is never undone by the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { account, disk, open, playing, hole, books, clock, html } from './lib/phones.mjs';

const server = async acc => (await acc.call('GET')).body, there = async acc => { const r = await server(acc); return books(r.state); };
const DONE = [0, 1, 1025], OPEN = [1, 0, 1000];                      // [open, closed, balance]: the trade of `playing`, closed with +25
// a phone put away properly, another one that has played on since
async function handed() { const acc = await account(), DA = disk(), A = await playing(acc, DA); await A.leave(); const DB = disk(), B = open(acc, DB); await B.run(9000); assert.equal(B.ctx.XC.follower, false); assert.deepEqual(books(B.ctx.S), OPEN); return { acc, DA, A, DB, B }; }

test('an upload that failed is tried again hours later: it never lies down over what another phone has done meanwhile', async () => {
  for (const put of [true, false]) {                                  // (put: in the pocket meanwhile; else a page left open, a laptop asleep)
    const acc = await account(), A = await playing(acc, disk());
    A.off = true; A.ctx.save(); await A.run(5000); if (put) await A.hide(); await A.run(22000);
    const B = open(acc, disk()); await B.run(9000); assert.equal(B.ctx.XC.follower, false, 'the lease ran out: the other phone drives');
    B.close(); await B.run(60000); const played = B.ctx.S.simClock; await B.leave(); assert.deepEqual(await there(acc), DONE);
    A.off = false; await A.run(12000);
    const r = await server(acc);
    assert.deepEqual(books(r.state), DONE, 'closed there, it stays closed'); assert.ok(r.state.simClock >= played, 'and the market is where the other one left it');
    assert.deepEqual(books(A.ctx.S), DONE, 'the first phone has taken it over'); assert.equal(hole(A.ctx.S), false);
    // …and it goes on from there: its next trade is the account's
    if (put) await A.show(); await A.run(3000); A.buy(); await A.run(12000); assert.deepEqual(await there(acc), [1, 1, 1025]);
  }
});

test('its own upload whose answer was lost is no reason to stop: the next one is taken', async () => {
  const acc = await account(), A = await playing(acc, disk());
  A.deaf = true; A.ctx.save(); await A.run(7000); A.deaf = false; const rev = (await server(acc)).rev; assert.ok(rev > A.ctx.XC.rev, 'it landed, unheard of');
  A.close(); await A.run(14000);
  assert.deepEqual(await there(acc), DONE); assert.deepEqual(books(A.ctx.S), DONE); assert.ok(A.ctx.XC.rev > rev); assert.equal(A.ctx.XC.follower, false);
});

test('the phone that played on dies without a word: the one taken out of the pocket goes on from its last seconds', async () => {
  const { acc, A, B } = await handed(); await B.run(30000);
  B.close(); await B.run(700); await B.kill(); assert.deepEqual(await there(acc), OPEN, 'only its last frame knows'); clock.add(21000);
  A.show(); await A.run(4000);
  assert.deepEqual(books(A.ctx.S), DONE); assert.equal(A.ctx.XC.follower, false); assert.equal(hole(A.ctx.S), false);
  await A.run(9000); assert.deepEqual(await there(acc), DONE);
});

test('…also when it had only just opened, its own copy not up yet', async () => {
  const { acc, A, B } = await handed(); await B.leave(); await A.show(); await A.run(9000); await A.leave();
  const C = open(acc, disk()); C.up = 60000; await C.run(1500); assert.equal(C.ctx.XC.follower, false); const rev = (await server(acc)).rev;
  C.close(); await C.run(900); await C.kill(); clock.add(21000); assert.equal((await server(acc)).rev, rev, 'the same copy as when the phone was put away');
  A.show(); await A.run(5000); assert.deepEqual(books(A.ctx.S), DONE); await A.run(9000); assert.deepEqual(await there(acc), DONE);
});

test('back in the app: nothing is traded before the server has said whose market it is; then at once', async () => {
  const { acc, A, B } = await handed(); await B.run(20000); B.close(); await B.run(5000); await B.leave();
  A.lat = 800; A.show(); await A.run(500); assert.equal(A.ctx.guardLock(), true, 'still asking');
  await A.run(2500); assert.equal(A.ctx.guardLock(), false); assert.deepEqual(books(A.ctx.S), DONE);
  // nobody played meanwhile: free as soon as the answer is in
  await A.run(6000); await A.leave(); clock.add(60000); A.show(); await A.run(100); assert.equal(A.ctx.guardLock(), true); await A.run(900); assert.equal(A.ctx.guardLock(), false);
  // no network, or one that never answers: the market here is played on, it is not held for ever
  await A.run(6000); await A.leave(); clock.add(60000); A.off = true; A.show(); await A.run(1000); assert.equal(A.ctx.guardLock(), false, 'no network');
  A.off = false; await A.run(9000); await A.leave(); clock.add(60000); A.lat = 1e9; A.show(); await A.run(3000); assert.equal(A.ctx.guardLock(), true); await A.run(1500); assert.equal(A.ctx.guardLock(), false, 'four seconds at most');
});

test('while the newer copy comes down on a slow link the old market does not go up in its place', async () => {
  const { acc, A, B } = await handed(); await B.run(30000); B.close(); await B.run(9000); await B.leave(); const t = (await server(acc)).state.simClock;
  A.slow = 8000; A.show(); await A.run(500); A.ctx.S.ui.x = 1; A.ctx.save();
  for (let k = 0; k < 7; k++) { await A.run(1000); const s = (await server(acc)).state; assert.deepEqual(books(s), DONE); assert.ok(s.simClock >= t, 'the account\'s market never goes back'); }
  await A.run(6000); assert.deepEqual(books(A.ctx.S), DONE); assert.equal(A.ctx.guardLock(), false);
  A.buy(); await A.run(9000); assert.deepEqual(await there(acc), [1, 1, 1025], 'a trade made after it is the account\'s');
});

test('a trade closed while an earlier copy is still on its way up is not lost with the phone', async () => {
  const acc = await account(), A = await playing(acc, disk()); A.up = 8000;
  A.ctx.xcPushState(true); await A.run(1000); A.close(); await A.run(7300);
  const r = await server(acc); assert.deepEqual(books(r.state), OPEN, 'the copy that has just landed is the older one'); assert.ok(r.live && r.live.positions.length === 0, 'the frame made after it goes with it, though it came first');
  await A.kill(); clock.add(21000); const C = open(acc, disk()); await C.run(1500); assert.deepEqual(books(C.ctx.S), DONE);
  // a frame older than the copy is never given out
  await C.run(9000); await C.leave(); const e = await server(acc); assert.deepEqual(books(e.state), DONE); assert.ok(!e.live || e.live.at >= e.state.sync.at);
});

test('a trade of the first seconds after the app has opened is told at once, not with the first whole copy', async () => {
  const acc = await account(), D = disk(), A = await playing(acc, D); await A.leave(); await A.kill();
  const B = open(acc, D); B.up = 9000; await B.run(700); assert.equal(B.ctx._loopRunning, true); assert.ok(B.ctx.XC._base != null, 'its copy is not up yet');
  B.log.beats.length = 0; B.close(); await B.run(900); assert.ok(B.log.beats.some(b => b.live.positions.length === 0), 'told');
  await B.kill(); clock.add(21000); const C = open(acc, disk()); await C.run(1500); assert.deepEqual(books(C.ctx.S), DONE);
});

test('18, 151: the phone\'s clock is set back an hour while the app is open: a trade is on the disk and on the server in seconds all the same', async () => {
  for (const skew of [-3600000, 3600000]) {
    const acc = await account(), D = disk(), A = await playing(acc, D); A.skew = skew;
    A.log.idb = 0; A.log.beats.length = 0; A.close(); await A.run(1500);
    assert.ok(A.log.idb >= 1, 'on the disk'); assert.ok(A.log.beats.some(b => b.live.positions.length === 0), 'told'); await A.run(9000); assert.deepEqual(await there(acc), DONE);
    // and the calm saves, the beats and the copies go on (they keep the lease)
    A.log.idb = 0; A.log.beats.length = 0; const puts = A.log.put; await A.run(130000); assert.ok(A.log.idb >= 2 && A.log.beats.length >= 15 && A.log.put > puts, [A.log.idb, A.log.beats.length, A.log.put - puts].join());
    A.skew = 0; await A.kill();
  }
});

test('the page comes back the way the test does it', () => {
  assert.match(html.slice(html.indexOf('function resumeLoop(){'), html.indexOf('\n}\n', html.indexOf('function resumeLoop(){'))), /startLoop\(\);[\s\S]*xcResync\(\)/);
});

/* ---------------- trades made without a connection ---------------- */
test('trades made without a connection while another device played the account: they give way, and it is said', async () => {
  const LOST = /^Сделки без связи не сохранились/, said = P => P.log.toasts.filter(x => LOST.test(x[1])).length;
  const acc = await account(), DA = disk(), A = await playing(acc, DA);
  A.off = true; A.close(); await A.run(24000); const B = open(acc, disk()); await B.run(9000); assert.equal(B.ctx.XC.follower, false); await B.run(20000); await B.leave();
  A.off = false; await A.run(12000); assert.deepEqual(books(A.ctx.S), OPEN, 'the account\'s copy'); assert.equal(said(A), 1); assert.equal(said(B), 0);
  // the same found out at the next start of the app
  await A.leave(); await A.run(1000); A.show(); await A.run(3000); A.off = true; A.close(); await A.run(3000); await A.hide(); await A.kill(); clock.add(30000);
  const C = open(acc, disk()); await C.run(9000); await C.run(9000); await C.leave(); const A2 = open(acc, DA); await A2.run(6000); assert.deepEqual(books(A2.ctx.S), OPEN); assert.equal(said(A2), 1);
  // nothing done without a connection: another device's play simply comes, nothing to say
  await A2.leave(); await C.show(); await C.run(9000); C.close(); await C.run(9000); await C.leave(); A2.show(); await A2.run(9000); assert.deepEqual(books(A2.ctx.S), DONE); assert.equal(said(A2), 1);
  // and nobody else played: what was done without a connection is kept, silently
  A2.off = true; A2.buy(); await A2.run(26000); A2.off = false; await A2.run(12000); assert.deepEqual(await there(acc), [1, 1, 1025]); assert.equal(said(A2), 1);
});

test('the phone that only looked on, opened later without a connection: what is done on it is kept while nobody else has played on', async () => {
  for (const other of [false, true]) {
    const acc = await account(), A = await playing(acc, disk()), DB = disk(), B = open(acc, DB); await B.run(3000); assert.equal(B.ctx.XC.follower, true);
    const seen = async () => { const m = (await acc.call('GET', null, { live: '1', sid: B.ctx.XC.sid })).body; return { rev: m.rev, at: m.liveAt }; };
    await A.leave(); B.ctx.S.sync = { uid: acc.uid, rev: -1, seen: await seen(), at: clock.t }; const kept = JSON.stringify(B.ctx.S); await B.kill();
    if (other) { await A.show(); await A.run(30000); A.close(); await A.run(900); await A.kill(); clock.add(30000); }        // (its last trade in a frame only: the copy there is the same)
    const C = open(acc, disk()); C.ctx.localStorage.setItem('xc_state_' + acc.uid, kept); C.off = true; await C.run(2000); assert.equal(C.ctx._loopRunning, true, 'it opens without a connection'); assert.deepEqual(books(C.ctx.S), OPEN);
    C.ctx.S.account.balance += 7; C.ctx.save(); await C.run(3000); C.off = false; await C.run(14000);
    assert.deepEqual(await there(acc).then(async b => { const r = await server(acc); return r.live ? books({ positions: r.live.positions, history: { length: r.live.histLen }, account: r.live.account }) : b; }), other ? DONE : [1, 0, 1007]);
    assert.deepEqual(books(C.ctx.S), other ? DONE : [1, 0, 1007]);
  }
});

/* ---------------- a request of the second phone ---------------- */
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
test('one request is one order: sent again after a lost answer it is queued once, on the server and by the phone itself', async () => {
  const acc = await account(), order = { kind: 'open', side: 'buy', volume: .1 }, q = async () => (await acc.call('POST', { op: 'live', sid: 'd', delivery: 'ack', cv: 3, live: {} })).body.ops;
  const r1 = await acc.call('POST', { op: 'order', sid: 'm', cid: 'qabcdef123', order }), r2 = await acc.call('POST', { op: 'order', sid: 'm', cid: 'qabcdef123', order });
  assert.equal(r1.status, 200); assert.deepEqual([r2.status, r2.body.queued, r2.body.again], [200, true, true]); assert.equal((await q()).length, 1);
  await acc.call('POST', { op: 'order', sid: 'm', cid: 'qabcdef124', order }); await acc.call('POST', { op: 'order', sid: 'm', order }); await acc.call('POST', { op: 'order', sid: 'm', order });
  const all = await q(); assert.equal(all.length, 4, 'another name, or a phone that gives none: another order'); assert.equal(all[0]._id, 'qabcdef123', 'the driving device keeps that name with those it has run');
  // the phone: answers get lost
  const sent = [], T = [], toasts = []; let lose = 0, books = 'a', t = 1e12;
  const ctx = vm.createContext({ XC: { follower: true, sid: 'm' }, L: (m, ...a) => m, toast: (k, m) => toasts.push([k, m]), xcSession: () => 1, xcSessionCurrent: () => true, acctView: () => '1', xcBooksSig: () => books, JSON, Math, Promise, Object, String,
    Date: class extends Date { static now() { return t; } }, setTimeout: (f, ms) => T.push(f), xcApi: async (m, p, b) => { sent.push(b); if (lose-- > 0) throw Object.assign(new Error('off'), { status: 0 }); return { queued: true }; } });
  vm.runInContext(sec('function guardMirror(kind, payload){', '\n}\n') + '\n}\nthis.go = guardMirror;', ctx);
  const settle = async () => { for (let k = 0; k < 12; k++) { await new Promise(r => setImmediate(r)); for (const f of T.splice(0)) f(); } };
  lose = 1; ctx.go('open', { side: 'buy', volume: .1 }); await settle(); assert.equal(sent.length, 2, 'sent again by itself'); assert.equal(sent[0].cid, sent[1].cid); assert.deepEqual(toasts.map(x => x[0]), ['']); assert.equal(await ctx.XC._askP, true);
  sent.length = toasts.length = 0; lose = 3; ctx.go('open', { side: 'buy', volume: .1 }); await settle(); assert.equal(sent.length, 3); assert.deepEqual(toasts, [['r', 'Не удалось отправить ордер — нет связи']]); assert.equal(await ctx.XC._askP, false);
  const name = sent[0].cid; sent.length = 0; ctx.go('open', { side: 'buy', volume: .1 }); await settle(); assert.equal(sent[0].cid, name, 'tapped again after «не удалось»: the same request');
  sent.length = 0; ctx.go('open', { side: 'buy', volume: .1 }); await settle(); assert.notEqual(sent[0].cid, name, 'it went through: the next one is another');
  lose = 3; ctx.go('open', { side: 'sell', volume: .1 }); await settle(); const n2 = sent.at(-1).cid; books = 'b'; ctx.go('open', { side: 'sell', volume: .1 }); await settle(); assert.notEqual(sent.at(-1).cid, n2, 'the books have changed since: a new wish');
  // 223: the server's own refusal is said in its words
  toasts.length = 0; ctx.xcApi = async () => { throw Object.assign(new Error('Слишком много ордеров в очереди'), { status: 429 }); }; ctx.go('open', { side: 'buy', volume: .2 }); await settle(); assert.deepEqual(toasts, [['r', 'Слишком много ордеров в очереди']]);
});

test('the pill of a request says «отправлен» only once it is', async () => {
  const pills = [], ctx = vm.createContext({ XC: {}, execPill: s => pills.push(s) }); vm.runInContext(sec('function execSent(lot, sym){', '\n') + '\nthis.go = execSent;', ctx);
  for (const ok of [true, false]) { let done; ctx.XC._askP = new Promise(r => { done = r; }); ctx.go(.1, 'XAUUSD'); assert.equal(pills.length, 0); done(ok); await null; await null; assert.deepEqual(pills.splice(0), [ok ? 'sent' : 'hide']); }
  assert.equal(html.split('execPill("sent"').length - 1, 1, 'nowhere else');
});

/* ---------------- the sign-in ---------------- */
test('the sign-in and the language are on the disk at once: an app killed a minute after its first sign-in opens signed in', async () => {
  const CODE = sec('const XD = {', 'function xcDiskPut(js, at){') + sec('const XW = {', '// the state\'s JSON with its own moment in it') + sec('function xcSetSession(res){', '/* THE SESSION IS OVER');
  const idb = new Map(), store = { put(v, k) { idb.set(k, structuredClone(v)); return {}; }, get(k) { const q = {}; queueMicrotask(() => { q.result = structuredClone(idb.get(k)); q.onsuccess(); }); return q; } };
  const page = (ls, LANG = 'en', noIdb) => { const m = new Map(Object.entries(ls)), ss = new Map(), base = { transaction: () => ({ objectStore: () => store, commit() {} }), close() {} };
    const mem = x => ({ get length() { return x.size; }, key: i => [...x.keys()][i], getItem: k => x.has(k) ? x.get(k) : null, setItem: (k, v) => x.set(k, String(v)), removeItem: k => x.delete(k) });
    const ctx = vm.createContext({ console: { warn() {} }, JSON, Object, Promise, Error, RegExp, Date, LANG, S: null, LS_KEY: '', setTimeout, localStorage: mem(m), sessionStorage: mem(ss), xcResetSessionWork() {}, XC: { token: null }, clearInterval() {}, indexedDB: noIdb ? undefined : { open() { const q = { result: base }; queueMicrotask(() => q.onsuccess()); return q; } } });
    vm.runInContext(CODE + '\nObject.assign(this, { xcSetSession, xcClearSession, xcWhoKeep, xcWhoBack, XW });', ctx); return { ctx, m, ss }; };
  const beat = async () => { for (let k = 0; k < 6; k++) await new Promise(r => setImmediate(r)); };
  const a = page({ xc_lang: 'ru', xc_theme: 'dark', xc_state_u1: 'x'.repeat(9000) }, 'ru'); a.ctx.xcSetSession({ token: 'tok', email: 'e@x', id: 'u1' }); await beat();
  assert.deepEqual(idb.get('who').ls, { xc_lang: 'ru', xc_theme: 'dark', xc_token: 'tok', xc_email: 'e@x', xc_uid: 'u1' }, 'the small things only');
  // killed: nothing of localStorage had reached the disk
  const b = page({}); assert.equal(await b.ctx.xcWhoBack(), true); assert.deepEqual([b.m.get('xc_token'), b.m.get('xc_uid'), b.m.get('xc_lang'), b.m.get('xc_theme')], ['tok', 'u1', 'ru', 'dark']);
  b.m.clear(); assert.equal(await b.ctx.xcWhoBack(), false, 'storage that keeps nothing: once, never for ever');
  // signed out: it does not come back
  const c = page({ xc_token: 'tok', xc_uid: 'u1', xc_lang: 'ru' }, 'ru'); c.ctx.XW.on = true; c.ctx.XC.token = 'tok'; c.ctx.xcWhoKeep(); await beat(); c.ctx.xcClearSession(); await beat(); assert.equal(idb.get('who').ls.xc_token, undefined);
  const d = page({}); assert.equal(await d.ctx.xcWhoBack(), true, 'only the language chosen'); assert.equal(d.m.get('xc_token'), undefined); assert.equal(d.m.get('xc_lang'), 'ru');
  const e = page({}, 'ru'); assert.equal(await e.ctx.xcWhoBack(), false, 'nothing to start over for');
  // a page not yet asked writes nothing over it; a browser without IndexedDB goes straight to the sign-in
  const f = page({}); f.ctx.xcWhoKeep(); await beat(); assert.equal(idb.get('who').ls.xc_lang, 'ru'); assert.equal(await page({}, 'en', true).ctx.xcWhoBack(), false);
  assert.match(html, /xcWhoBack\(\)\.then\(back => \{ if\(back\) location\.reload\(\); else screenAuth\(\); \}, \(\) => screenAuth\(\)\);/); assert.match(sec('function xcKeep(still){', '\n}\n'), /xcWhoKeep\(\);/, 'and whatever is chosen later');
});
