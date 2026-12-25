// A CLOSED TRADE STAYS CLOSED (user 2026-12-23: «я закрыл позицию, перезахожу в приложение, она всё равно открыта, и так постоянно»).
// Phones on the project's own server code: the app is killed as an Android phone kills it - the state on its way up is cut, of
// localStorage only what Chromium had let through is on the disk - and opened again: the same phone, the same second, no
// ghost of itself; another device: the trade closed too, the chart without a hole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { account, disk, open, playing, hole, books, clock as time } from './lib/phones.mjs';

test('closed, the app swiped away before the state had gone up: opened again it is closed, from the same second, and not as a mirror of itself', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D), sid = a.ctx.XC.sid;
  a.close(); await a.run(700); await a.hide(); const clock = a.ctx.S.simClock; await a.kill();
  assert.equal((await acc.call('GET')).body.state.positions.length, 1, 'the server\'s copy still has it open');
  time.add(3000); const b = open(acc, D); await b.run(1200);
  assert.deepEqual(books(b.ctx.S), [0, 1, 1025]); assert.equal(b.ctx.XC.follower, false, 'its own ghost\'s lease does not stop it'); assert.equal(b.ctx.XC.sid, sid);
  assert.ok(b.ctx.S.simClock >= clock && b.ctx.S.simClock - clock < 9000, 'the market goes on from where it was'); assert.equal(hole(b.ctx.S), false);
  await b.run(9000); const s = (await acc.call('GET')).body.state; assert.deepEqual(books(s), [0, 1, 1025], 'and the server has it by now');
});

test('killed without a word a moment after the trade: the same', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D);
  a.close(); await a.run(400); await a.kill(); time.add(60000);
  const b = open(acc, D); await b.run(1500); assert.deepEqual(books(b.ctx.S), [0, 1, 1025]);
});

test('opened on another device: a mirror while the lease of the killed one lasts, then the market from its last frame - the trade closed, no hole', async () => {
  const acc = await account(), D = disk(), a = await playing(acc, D);
  await a.run(45000); a.close(); await a.run(700); await a.hide(); const clock = a.ctx.S.simClock; await a.kill();     // (45 s of the market since the last copy)
  const r = (await acc.call('GET')).body; assert.equal(r.state.positions.length, 1); assert.ok(r.live && r.live.positions.length === 0 && r.live.simClock - r.state.simClock > 200000, 'the frame is minutes ahead of the copy');
  const c = open(acc, disk()); await c.run(1500); assert.equal(c.ctx.XC.follower, true); assert.notEqual(c.ctx.XC.sid, a.ctx.XC.sid);
  time.add(21000); const tk = c.ctx.xcTakeOver(false); await c.run(500); await tk;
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
  assert.ok(a.log.ls > 0); a.close(); await a.run(700); await a.hide(); await a.kill(); time.add(25000);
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
  a.log.beats.length = 0; const t = time.t; a.close(); await a.run(1500); const told = a.log.beats.filter(b => b.keep);
  assert.equal(told.length, 1); assert.ok(told[0].at - t <= 1000 && told[0].kb < 12); assert.equal(told[0].live.positions.length, 0);
  a.ctx.save(); await a.run(1500); assert.equal(a.log.beats.filter(b => b.keep).length, 1, 'a setting changed is no trade');
});
