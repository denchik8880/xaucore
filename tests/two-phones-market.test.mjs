// TWO PHONES, ONE MARKET (the audit of 2026-12-24: numbers 53, 160, 169, 223; its second run: f19-N8, N9, N15, f18-8, f18-9): what one
// phone takes over from the other's last frame, and what a request of the second one meets while a release holds the market.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { section, DAY, plain, launched, device } from './lib/engine.mjs';

const market = (o = {}) => { const E = launched({ crowd: false, seed: 5, ...o }); E.S.market.forceOpen = true; E.S.account.balance = E.S.account.initialBalance = 100000; E.play(20 * 60000); return E; };

test('53: EURUSD never makes gold\'s way a second time after another device has taken the market over', () => {
  for (const seed of [5, 6, 7]) {
    const A = market({ seed }); A.S.sync = { uid: 'u', rev: 3, at: 1 }; const copy = plain(A.S);
    // gold runs $60 on the first phone, EURUSD with it; then only its last frame is left
    for (let k = 0; k < 30; k++) A.ev('S.price.mid += 2; S.price.bid += 2; S.price.ask += 2; S.simClock += 1000; updateCandles(); insTick();');
    const moved = A.S.ins.EURUSD.price.mid - copy.ins.EURUSD.price.mid; assert.ok(Math.abs(moved) > .0008, 'it leans on gold: ' + moved);
    const B = device(copy); assert.equal(B.xcFold({ live: plain(A.xcLiveFrame()) }), true); const at = B.S.ins.EURUSD.price.mid; assert.equal(at, A.S.ins.EURUSD.price.mid);
    B.ev('S.simClock += 1000; insTick();'); assert.ok(Math.abs(B.S.ins.EURUSD.price.mid - at) < .0003, 'an ordinary tick: ' + (B.S.ins.EURUSD.price.mid - at));
  }
});

test('160: a trade R7 Masta closed after the last copy is not in the capital twice when another device goes on from the frame', () => {
  const A = market(); A.ev('S.cap.day = capDayNew(capC()); S.cap.log = []; S.cap.ep = null; S.sig = r7Defaults(); S.sig.on = true; r7Acc0();'); A.play(DAY); assert.ok(A.S.sig && A.S.sig.acc, 'his account is open');
  // the capital against the clients' money: in, out, deposits, their balances and his
  const off = E => { const S = E.S, C = S.cap; let u = 0; for (const k in C.own) u += C.own[k].u; return E.capC() - (C.base + C.in - C.out + C.dep - C.wd - u - S.sig.acc.bal); };
  assert.equal(off(A), 0); const copy = plain(A.S), was = A.capC();
  A.ev('S.simClock += 60000; updateCandles(); r7Book(1200, -500, 345600);'); assert.equal(off(A), 0); const frame = plain(A.xcLiveFrame());
  const B = device(copy); assert.equal(B.xcFold({ live: frame }), true); assert.equal(off(B), 0, 'his account and the capital are of one moment'); assert.equal(B.capC(), was, 'his trade is still to be closed there');
  B.ev('r7Book(1200, -500, 345600);'); assert.equal(off(B), 0); assert.equal(B.capC(), A.capC(), 'and is in it once');
  // the frame of a phone that has not been updated: as before
  const old = plain(frame); delete old.r7; const C = device(copy); C.xcFold({ live: old }); assert.ok(Number.isFinite(C.capC()));
});

test('N8, N9: while a release holds the market a request of the second phone is refused, and it hears why; stops still work', () => {
  const D = market(); const p = D.openPosition('buy', .1, {}), q = D.openPosition('sell', .1, {}), o = D.addPending({ type: 'buy_limit', volume: .1, price: D.S.price.mid - 40 });
  D.S.lock = { active: true, until: D.ev('Date.now()') + 20000 }; const n = [D.S.positions.length, D.S.pendings.length], ask = (id, op) => ({ _id: id, _from: 'm', ...op });
  D.ev('globalThis.closeModal = () => {}'); D.E = D;
  const run = ops => { D.ev('globalThis.__run = ops => execRemoteOps(ops)'); D.ev('__run')(ops); };
  run([ask('a1', { kind: 'close', id: p.id }), ask('a2', { kind: 'open', side: 'buy', volume: .1, sym: 'XAUUSD' }), ask('a3', { kind: 'cancelPending', id: o.id }), ask('a4', { kind: 'modify', id: p.id, sl: D.S.price.mid - 20 }), ask('a5', { kind: 'modifyPending', id: o.id, price: D.S.price.mid - 50 }), ask('a6', { kind: 'pending', order: { type: 'buy_limit', volume: .1, price: 4000 } }), ask('a7', { kind: 'closeAll' })]);
  assert.deepEqual([D.S.positions.length, D.S.pendings.length], n, 'nothing changed'); assert.equal(D.S.positions[0].sl, null);
  const rej = D.ev('remoteRejFrame()'); assert.deepEqual(plain(rej.map(r => [r.id, r.msg])), ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'].map(k => [k, 'Новость уже идёт — дождитесь завершения']));
  assert.ok(!D.log.toasts.some(t => /Новость уже/.test(t[1])), 'silent here: the buttons show it'); assert.equal(D.S.appliedOps.length, 7, 'answered: not asked again');
  D.closePosition(p.id, 'manual'); assert.equal(D.S.positions.length, 2, 'by hand here neither'); D.closePosition(q.id, 'SL'); assert.equal(D.S.positions.length, 1, 'a stop is the market\'s own');
  // the mirror goes by the driving device's word, not by its own clock
  const M = device(D.S); M.XC.follower = true; M.S.lock = { active: true, until: 5 }; assert.equal(M.ev('tradingLocked()'), true); M.XC.follower = false; assert.equal(M.ev('tradingLocked()'), false);
});

test('156, 161: on the complex market the lock is of the instrument traded, not of the one on the screen', () => {
  const E = market(); E.ev('cxOn = () => true'); E.S.lock = { active: true, until: E.ev('Date.now()') + 20000 }; const locked = s => E.ev(`tradingLocked(${s ? JSON.stringify(s) : ''})`);
  for (const shown of ['XAUUSD', 'EURUSD']) {
    E.S.ui.sym = shown; assert.deepEqual([locked('XAUUSD'), locked('EURUSD'), locked()], [false, true, shown !== 'XAUUSD'], shown);
    const n = E.S.positions.length; assert.ok(E.openPosition('buy', .1, { sym: 'XAUUSD' })); assert.equal(E.openPosition('buy', .1, { sym: 'EURUSD' }), null); assert.equal(E.S.positions.length, n + 1);
    E.closePosition(E.S.positions.at(-1).id, 'manual'); assert.equal(E.S.positions.length, n, 'gold closes');
  }
  // «Закрыть все»: gold goes, what the release holds stays and is said
  E.S.lock.active = false; E.openPosition('buy', .1, { sym: 'XAUUSD' }); E.openPosition('buy', .1, { sym: 'EURUSD' }); E.S.lock.active = true; E.log.toasts.length = 0;
  E.ev('closeAllTrading(false)'); assert.deepEqual(plain(E.S.positions.map(p => p.symbol)), ['EURUSD']); assert.ok(E.log.toasts.some(t => /Новость уже идёт/.test(t[1])));
});

test('N8: a whole copy coming to the second phone in the middle of a release does not lift the lock there', async () => {
  const poll = section('async function xcPollLive(){', '/* Driver side: publish the frame'), LIVE = { lock: { active: true, until: 9 }, news: { active: true, type: 'NFP', progress: .4 } };
  const ctx = vm.createContext({ console, Date, Object, encodeURIComponent, S: { ui: { tab: 'chart' }, lock: { active: true }, news: { active: true }, positions: [], pendings: [], history: [] }, XC: { token: 't', follower: true, rev: 3, sid: 'm' }, document: { hidden: false },
    xcSession: () => 1, xcSessionCurrent: () => true, xcTakeOver() {}, xcApplyLive() {}, xcSafeRender() {}, uiKick() {}, xcSynced() {}, normalizeState() {}, remoteRejShow() {}, acctShownCheck: () => false,
    migrateState() { ctx.S.lock = { active: false }; ctx.S.news = { active: false }; },
    xcApi: async (m, p) => /live=1/.test(p) ? { rev: 4, live: LIVE, liveAt: 9, updatedAt: 5, lease: {} } : { rev: 4, state: { positions: [], pendings: [], history: [] } } });
  vm.runInContext(poll + '\nthis.go = xcPollLive;', ctx); await ctx.go();
  assert.equal(ctx.XC.rev, 4); assert.equal(ctx.S.lock.active, true); assert.deepEqual(plain(ctx.S.news), { active: true, type: 'NFP', progress: .4 }); assert.equal(ctx.S.ui.tab, 'chart');
});

test('N15: what came of a request is told on the phone that asked: a winning close as well as a losing one, neither as a refusal', () => {
  const D = market(), ids = [D.openPosition('buy', .1, {}).id, D.openPosition('sell', .1, {}).id]; D.ev('S.price.mid += 10; S.price.bid += 10; S.price.ask += 10;'); D.ev('globalThis.__run = ops => execRemoteOps(ops)');
  D.ev('__run')(ids.map((id, i) => ({ _id: 'c' + i, _from: 'm', kind: 'close', id })));
  assert.equal(D.ev('remoteRejFrame()').length, 0); const f = plain(D.xcLiveFrame()); assert.deepEqual(f.said.map(r => [r.from, r.k]), [['m', 'g'], ['m', 'r']]);
  const M = device(D.S); M.XC.sid = 'm'; M.log.toasts.length = 0; for (let i = 0; i < 3; i++) M.ev('l => remoteRejShow(l)')(f.said);
  assert.deepEqual(M.log.toasts.map(t => [t[0], /^Закрыта #\d+ {2}[+-]/.test(t[1])]), [['g', true], ['r', true]], 'each once, in its colour'); M.XC.sid = 'other'; M.ev('l => remoteRejShow(l)')(f.said); assert.equal(M.log.toasts.length, 2);
});

test('f18-8: the frame after a jump whose copy is still on its way up stays a few KB; an ordinary one still brings every bar since the copy', () => {
  const A = market(); const kb = () => JSON.stringify(A.xcLiveFrame()).length / 1024, edge = () => { const e = {}; for (const tf in A.S.candles) e[tf] = A.S.candles[tf].at(-1).t; for (const s in A.S.ins) for (const tf in A.S.ins[s].candles) if (A.S.ins[s].candles[tf].length) e[s + '|' + tf] = A.S.ins[s].candles[tf].at(-1).t; return e; };
  A.XC._edge = edge(); const last = A.XC._edge.M1; A.play(90 * 60000); const f = A.xcLiveFrame(); assert.ok(f.candles.M1[0].t <= last + 60 && f.candles.M1.length >= 90, 'it joins on to the copy: ' + f.candles.M1.length);
  A.play(2 * DAY); const far = A.xcLiveFrame(); assert.equal(far.candles.M1.length, 3); assert.ok(kb() < 24, kb().toFixed(1) + ' KB');
});

test('f18-9: the periods built in memory never keep the candles of a market whose place another copy has taken', () => {
  const A = market(), per = () => JSON.stringify(A.ev('perData("M2")').slice(-40)); const mine = per(); assert.ok(mine.length > 200);
  const theirs = plain(A.S); for (const b of theirs.candles.M1) { b.o += 5; b.h += 5; b.l += 5; b.c += 5; } A.S = theirs; const now = per(); assert.notEqual(now, mine);
  const fresh = device(theirs); assert.equal(now, JSON.stringify(fresh.ev('perData("M2")').slice(-40)));
});

test('169: the jump\'s window goes when the market it was playing has been replaced, on the phone that drives too', async () => {
  for (const follower of [false, true]) {
    const did = [], ctx = vm.createContext({ Date, XC: { follower: false, token: 't', booted: true }, S: { simClock: 5 }, _tj: {}, _simBusy: null, _loopRunning: true, JUMP_MAX_DAYS: 31, DAY_MS: DAY, document: { getElementById: () => null, hidden: false }, L: x => x, tjTarget: () => 9, stopLoop: () => did.push('stop'), loopShouldRun: () => true, startLoop: () => did.push('start'),
      simJump: async (t, f, job) => { job.lost = true; ctx.XC.follower = follower; return null; }, closeModal: now => did.push('close ' + now), xcPollLive: () => did.push('poll'), render: () => did.push('render'), tjSummary: () => did.push('summary') });
    vm.runInContext(section('async function tjRun(){', 'function tjSummary(') + '\nthis.go = tjRun;', ctx); await ctx.go();
    assert.deepEqual(did, follower ? ['stop', 'close true', 'poll', 'start'] : ['stop', 'close true', 'start', 'render']);
  }
});
