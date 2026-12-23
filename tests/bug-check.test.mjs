// THE BUG CHECK OF 2026-12-22 («Проверь все ошибки и баги», then «Исправить все»): seven mistakes, each on the game's own
// calendar, where the other engine tests (written on the real one) could not see them. The engine runs in a vm, as in
// game-calendar.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const CORE = section('const LANGS =', '/* =========================================================================\n   UI')
  + section('function accountFunds(action, amount){', 'function acctFundsModal(kind){')
  + section('function walletLog(type, amount, note){', 'function walletAmountModal(kind){')
  + section('function xcApplyLive(L){', '\n}\n') + '\n}\n';
const NOW = Date.UTC(2026, 11, 21, 12, 10, 0), DAY = 86400000, HOUR = 3600000;

function engine({ owner = false, seed = 5 } = {}) {
  let x = (seed * 2654435761) >>> 0;
  const math = Object.create(Math); math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const clock = { now: NOW }, RealDate = Date, own = { on: owner };
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const toasts = [];
  const ctx = vm.createContext({
    Math: math, Date: FD, console, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {}, hidden: false }, toast: (k, m) => toasts.push([k, m]), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet() {}, xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false,
    performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: () => 0, clearInterval() {}, fetch() { throw new Error('no network'); },
    crypto: { getRandomValues: a => { a[0] = 0x5eed5eed + seed; return a; } },
    isOwnerHere: () => own.on, lgNewOn: () => true,                   // (the device's mark alone never starts a market over)
  });
  const code = CORE.replace('function crowdNew(t){', 'function crowdNew(t){ return null;');
  vm.runInContext(code + `
    var _loopRunning = true; save = () => {}; saveNow = () => {}; histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, DEFAULTS, seedMarket, anchorClockToReal, marketClosed, normalTickFire, calRestart,
      calDue, openPosition, closePosition, insTick, checkRollover, insSwap, simOpen, simEnter, simAdvance, simLeave, simClose, rolloverDay, dayDurationMs, daySpeedNow, calFxClean, calFxBar, marketClosedAt, candlesOf, specOf, r7Bar, r7Day, r7End, INS, TF_ORDER, capC, allBooks, histStart, quoteOf, r7Defaults, CAL_START, setOpen: v => { S.market.forceOpen = v; } };`, ctx);
  const E = ctx.E;
  Object.assign(E, { toasts, clock, own, ctx });
  E.S = E.DEFAULTS(); E.S.trading.slippageOn = false;
  return E;
}


// (New York's 17:00: 22:00 UTC in January, 2026-12-23)
const FRI = Date.UTC(2027, 0, 8, 21, 58, 0), SHUT = Date.UTC(2027, 0, 8, 22), SUN = Date.UTC(2027, 0, 10, 22);
// a market on its calendar, brought to `at` (its instruments too), no news on the way
function market(seed, at) {
  const E = engine({ seed }); E.seedMarket(); const S = E.S;
  delete S.genTo; S.events = []; S._evNext = Infinity; S.simClock = at; E.insTick(); S.account.balance = 1e6;
  return E;
}
const over = E => { let n = 0; while (E.S.simClock < SUN && n++ < 1e4) E.normalTickFire(); assert.equal(E.S.simClock, SUN, 'the open on Sunday'); };

test('EURUSD draws no candle inside the weekend gone by at once; Boom trades through it', () => {
  const E = market(1, FRI), S = E.S, eur = S.ins.EURUSD;
  over(E);
  for (const tf of E.TF_ORDER) {
    const shut = eur.candles[tf].filter(b => b.t * 1000 >= SHUT && b.t * 1000 < SUN && E.marketClosedAt(b.t * 1000));
    assert.equal(shut.length, 0, `${tf}: ${shut.length} candles in the shut hours`);
  }
  assert.equal(S.ins.BOOM1000.candles.H1.filter(b => b.t * 1000 >= SHUT && b.t * 1000 < SUN).length, 48, 'Boom\'s 48 hours');
  const last = eur.candles.M1.at(-1);
  E.normalTickFire();
  assert.ok(eur.candles.M1.at(-1).t * 1000 >= SUN && eur.candles.M1.at(-1).t > last.t, 'EURUSD goes on from the open');
});

test('a Boom stop, an order and the other side of a spike are met on their minute of the weekend, not at its end', () => {
  let touched = 0;
  for (const seed of [1, 4, 5, 7, 12, 15]) {
    const E = market(seed, FRI), S = E.S, q = E.quoteOf('BOOM1000').mid, sl = +(q * 1.004).toFixed(3);
    assert.ok(E.openPosition('sell', 1, { sym: 'BOOM1000', sl }), 'opened');
    S.pendings.push({ id: 501, symbol: 'BOOM1000', type: 'buy_limit', volume: 1, price: +(q * .9995).toFixed(3), sl: null, tp: null, createTime: S.simClock });
    over(E);
    const bars = S.ins.BOOM1000.candles.H1.filter(b => b.t * 1000 >= SHUT), hi = Math.max(...bars.map(b => b.h)), lo = Math.min(...bars.map(b => b.l));
    const h = S.history.find(x => x.side === 'sell');
    if (hi >= sl * 1.0005) {
      touched++;
      assert.ok(h, `seed ${seed}: the stop at ${sl} was touched (${hi}) and closed the position`);
      assert.ok(h.exit >= sl && h.exit < sl * 1.0035, `seed ${seed}: filled at ${h.exit}, a spike past ${sl} at most`);
      assert.ok(h.closeTime == null || h.closeTime < SUN, 'on its minute');
    }
    if (lo < q * .999) assert.equal(S.pendings.length, 0, `seed ${seed}: the limit was filled on the way`);
  }
  assert.ok(touched >= 3, `stops touched: ${touched}`);
});

test('the candles EURUSD drew before are taken out once: the state\'s own and the older history\'s; a weekend held open keeps its own', () => {
  const mk = open => {
    const E = market(2, Date.UTC(2027, 0, 11, 8)), S = E.S;
    delete S.cal.fx;                                               // (a market played before 2026-12-22)
    S.market.forceOpen = open;
    const bar = t => ({ t: t / 1000, o: 1.1, h: 1.1, l: 1.1, c: 1.1, v: 1 });
    S.ins.EURUSD.candles.H1 = [Date.UTC(2027, 0, 8, 21), SHUT, Date.UTC(2027, 0, 9, 12), Date.UTC(2027, 0, 10, 21), SUN].map(bar);
    S.ins.EURUSD.candles.D1 = [8, 9, 10].map(d => bar(Date.UTC(2027, 0, d)));
    S.ins.BOOM1000.candles.H1 = [SHUT, SUN].map(bar);
    E.calFxClean();
    return E;
  };
  const E = mk(false), S = E.S, at = b => new Date(b.t * 1000).toISOString().slice(8, 13);
  assert.equal(S.ins.EURUSD.candles.H1.map(at).join(), '08T21,10T22', 'only the hours the market was open');
  assert.equal(S.ins.EURUSD.candles.D1.map(at).join(), '08T00,10T00', 'Saturday goes, Sunday has its evening');
  assert.equal(S.ins.BOOM1000.candles.H1.length, 2, 'Boom\'s stay');
  assert.equal(E.calFxBar('EURUSD', 'H1', SHUT / 1000), true, 'a chunk of the older history is read without them');
  assert.equal(E.calFxBar('EURUSD', 'H1', SHUT / 1000 + 7 * 86400), false, 'nothing after the clean-up is touched');
  S.ins.EURUSD.candles.H1.push({ t: SHUT / 1000 }); E.calFxClean();
  assert.equal(S.ins.EURUSD.candles.H1.length, 3, 'once');
  assert.equal(mk(true).S.ins.EURUSD.candles.H1.length, 5, '«Принудительно открытый рынок»: those weekends were traded');
  const N = engine({ seed: 3 }); N.seedMarket();
  assert.equal(N.S.cal.fx, 0, 'a new market has none to take out');
  assert.match(source, /if\(S\.cal && S\.cal\.fx && sym\) bars = bars\.filter\(b => !calFxBar\(sym, tf, b\.t\)\);/, 'the chart reads its history through it');
});

test('a weekend played through by «Перемотка времени» costs no second swap: it is in Wednesday\'s; Boom pays every night', () => {
  const E = market(4, Date.UTC(2027, 0, 8, 10)), S = E.S;
  S.trading.swapLong = -10;
  const g = E.openPosition('buy', .1, {}), e = E.openPosition('buy', 1, { sym: 'EURUSD' }), b = E.openPosition('buy', 1, { sym: 'BOOM1000' });
  const night = (from, to) => { for (const p of [g, e, b]) p.swap = 0; S.lastSimDay = from; S.simClock = to; E.checkRollover(); return [g.swap / -1, e.swap / -8.9, b.swap / (-E.quoteOf('BOOM1000').mid * .36 / 365)].map(x => Math.round(x * 100) / 100).join(); };
  assert.equal(night('2027-01-08', Date.UTC(2027, 0, 11, 10)), '1,1,3', 'Friday to Monday');
  assert.equal(night('2027-01-07', Date.UTC(2027, 0, 10, 22)), '1,1,3', 'Thursday to Sunday\'s evening');
  assert.equal(night('2027-01-09', Date.UTC(2027, 0, 10, 22)), '1,1,1', 'the live day that ends on Sunday\'s evening');
  assert.equal(night('2027-01-12', Date.UTC(2027, 0, 13, 10)), '3,3,1', 'Wednesday\'s triple');
  assert.equal(night('2027-01-11', Date.UTC(2027, 0, 13, 10)), '4,4,2', 'a skipped weekday still counts');
  S.market.forceOpen = true;
  assert.equal(night('2027-01-08', Date.UTC(2027, 0, 11, 10)), '3,3,3', 'a market open at weekends has their nights');
  assert.match(source, /R\.buf\[o \+ 4\] = nt; return;/); assert.match(source, /nt: r\[k \+ 4\] \}\); k \+= 5;/, 'the crowd\'s Worker is told the same nights');
});

test('R7 counts only minutes begun after the post, and takes what he took at once at the price after it', () => {
  const E = market(1, Date.UTC(2027, 0, 4, 12)), S = E.S, m = Date.UTC(2027, 0, 4, 12, 9), bar = (k, o, h, l, c) => ({ t: m + k * 60000, e: m + k * 60000 + 60000, o, h, l, c });
  const sig = x => Object.assign({ kind: 'zone', side: -1, near: 4185, far: 4190, sl: 4196, lv: [4185, 4190], f: [0, 0], risk: 0, id: 1, hid: 1, zid: 1, t0: m + 37000, exp: m + 9e6, sl0: 4196,
    nF: 0, best: 0, avg: 0, peak: 0, mfe: 0, mi: 0, be: false, beAt: 100, cutTry: false, shotAt: 999 }, x);
  S.sig = E.r7Defaults(); S.sig.on = true;
  S.sig.cur = sig();
  E.r7Bar(bar(0, 4184, 4185.07, 4183.8, 4184.4));
  assert.equal(S.sig.cur.nF, 0, 'the zone was touched before the post: not his entry');
  E.r7Bar(bar(1, 4184.4, 4185.2, 4184, 4184.9));
  assert.equal(S.sig.cur.nF, 1, 'touched after it: his entry');
  S.sig.cur = sig({ kind: 'mkt', lv: [4180], f: [1], nF: 1, best: 4180, avg: 4180, peak: 4180, now: 0 });
  E.r7Bar(bar(0, 4180, 4180, 4170, 4176));
  assert.equal(S.sig.cur.peak, 4180, 'the fall before the post is no profit');
  E.r7Bar(bar(1, 4176, 4176.5, 4174, 4175));
  assert.ok(S.sig.cur.best < 4176 && S.sig.cur.best > 4175.7, 'taken at the price after the post, a sale at the bid: ' + S.sig.cur.best); assert.equal(S.sig.cur.peak, 4174);
  assert.equal(Math.round(S.sig.cur.mfe / 5) * 5, 20, 'twenty pips, not sixty');
  S.sig.cur = sig({ kind: 'mkt', lv: [4180], f: [1], nF: 1, best: 4180, avg: 4180, peak: 4180, now: 0 });
  E.r7Bar(bar(1, 4199, 4200, 4198, 4199));
  // (2026-12-22: the post comes out with the entry he got, so its stop is named from there, as far as he meant it)
  const c = S.sig.cur; assert.ok(c && c.lv[0] > 4198.5 && c.lv[0] < 4199, 'past the stop he had in mind: in at the price there'); assert.ok(c.sl - c.lv[0] >= 4 && c.sl === c.sl0, 'with a stop of its own: ' + c.sl);
});

test('R7\'s summary of news trades goes on past thirty results, in a channel already stuck there too', () => {
  const E = market(3, Date.UTC(2027, 0, 4, 12)), S = E.S;
  const play = (results, from) => { let made = 0, seen = new Set(S.sig.posts.filter(p => p.k === 'nres').map(p => p.id)), at = [];
    for (let t = from; made < results; t += DAY) { const wd = new Date(t).getUTCDay(); if (wd === 0 || wd === 6) continue;
      E.r7Day(t); for (const p of S.sig.posts) if (p.k === 'nres' && !seen.has(p.id)) { seen.add(p.id); at.push(made); }
      S.sig.cur = { kind: 'news', ev: 'CPI', side: 1, nF: 1, avg: 4500, best: 4500, peak: 4510, sl: 4490, sl0: 4490, lv: [4500], f: [1], hid: 1, zid: 1, id: 1 };
      S.sig.st.n++; E.r7End(S.sig.cur, 'ex', t, 4508); made++; }
    return at; };
  S.sig = E.r7Defaults(); S.sig.on = true;
  assert.equal(play(42, S.simClock).join(), '5,10,15,20,25,30,35,40', 'every fifth result');
  assert.ok(S.sig.nres.length <= 30, 'the list stays short');
  S.sig = E.r7Defaults(); S.sig.on = true; S.sig.nres = Array.from({ length: 30 }, () => ['CPI', 50]); S.sig.nresAt = 30;
  assert.equal(play(12, S.simClock + 90 * DAY).join(), '5,10', 'a channel stuck at thirty comes back');
});

test('the lot another instrument raised comes back: 0.01 of gold, a look at Boom, 0.01 of gold', () => {
  const S = { ui: { sym: 'XAUUSD', lot: .01 } }, spec = { XAUUSD: { minLot: .01, maxLot: 30 }, EURUSD: { minLot: .01, maxLot: 30 }, BOOM1000: { minLot: .2, maxLot: 30 } };
  const ctx = vm.createContext({ S, INS: spec, GOLD: 'XAUUSD', chart: {}, chartClampOffset: v => v, curSym: () => S.ui.sym, specOf: s => spec[s], clamp: (v, a, b) => Math.min(b, Math.max(a, v)), roundTo: (v, d) => +(+v).toFixed(d) });
  vm.runInContext(section('function setSym(sym){', '\n}\n') + '\n}\nglobalThis.go = setSym;', ctx);
  const go = sym => { ctx.go(sym); return S.ui.lot; };
  assert.equal(go('BOOM1000'), .2, 'Boom\'s least'); assert.equal(go('BOOM1000'), .2, 'opened again'); assert.equal(go('XAUUSD'), .01, 'gold\'s own lot back');
  assert.equal(go('EURUSD'), .01); go('BOOM1000'); assert.equal(go('EURUSD'), .01);
  go('BOOM1000'); S.ui.lot = .5; assert.equal(go('XAUUSD'), .5, 'a lot the player set on Boom is theirs');
  S.ui.lot = 2; assert.equal(go('BOOM1000'), 2); assert.equal(go('XAUUSD'), 2, 'one that fits both is never touched');
  S.ui.lot = NaN; assert.equal(go('XAUUSD'), .01);
});

test('a lot between the presets leaves no drop on the last one; the next choice, the same one too, brings it back', () => {
  const btn = lot => { const a = { 'data-lg-on': '' }, c = new Set(); return { dataset: { lot }, c, a, classList: { toggle: (k, on) => on ? c.add(k) : c.delete(k) }, setAttribute: (k, v) => { a[k] = v; }, removeAttribute: k => { delete a[k]; } }; };
  const row = { b: ['0.50', '1.00', 'max'].map(btn), querySelectorAll() { return this.b; } }, went = [];
  const tabs = { dead: false, on: 1, p: null, items: row.b.map(el => ({ el })), go(i) { went.push(i); if (i >= 0) this.on = i; } };
  const S = { ui: { lot: 1 } }, ctx = vm.createContext({ S, VS: () => ({ maxLot: 30 }), String, document: { querySelectorAll: () => [row] }, _lgx: { glass: { get: r => r === row ? tabs : null } } });
  vm.runInContext(section('function mqMarkLots(){', '\n}\n') + '\n}\n' + section('function lgxRowNone(row){', '\n}\n') + '\n}\nglobalThis.mark = mqMarkLots;', ctx);
  ctx.mark(); assert.equal(went.length, 0, 'a preset chosen: their tabs do it');
  S.ui.lot = 7; ctx.mark();
  assert.equal(went.join(), '-1', 'put away'); assert.equal(tabs.on, -1, 'nothing chosen, so 1.00 again is a new choice'); assert.ok(!('data-lg-on' in row.b[1].a), 'and its label is plain');
  assert.ok(row.b.every(b => !b.c.has('on')));
  ctx.mark(); assert.equal(went.length, 1, 'once');
  tabs.on = 1; tabs.p = {}; ctx.mark(); assert.equal(went.length, 1, 'never under a finger');
});

// Rollout is opt-in per server session. A restored legacy market must survive a failed role probe.
test('owner preview keeps an old market until explicit confirmation, including offline boot', () => {
  const E = engine();
  delete E.S.cal; delete E.S.genTo;
  E.ctx._xcOwner = null;
  assert.equal(E.calDue(), false);
  E.ctx._xcOwner = true;
  E.ctx._xcPreview = { revision: 1 };
  assert.equal(E.calDue(), false);
  assert.equal(E.calDue(true), true);
  E.ctx.XC.follower = true;
  assert.equal(E.calDue(true), false);
  E.ctx.XC.follower = false;
  E.ctx._xcOwner = false;
  assert.equal(E.calDue(), true);
  assert.equal(vm.runInContext('ownerPreview()', E.ctx), null);
});

for (const opened of ['friday', 'sunday']) for (const rewind of [false, true]) {
  test(`preview BOOM1000 bills only nights after ${opened} fill (${rewind ? 'rewind' : 'live'})`, () => {
    const E = market(4, FRI), S = E.S;
    E.ctx._xcOwner = true;
    E.ctx._xcPreview = { revision: 1 };
    S.lastSimDay = '2027-01-08';
    if (opened === 'sunday') over(E);
    const end = Date.UTC(2027, 0, 11, 0, 3);
    S.day.elapsedMs = E.dayDurationMs() - (Date.UTC(2027, 0, opened === 'sunday' ? 11 : 9, 0, 1) - S.simClock) / E.daySpeedNow();
    const p = E.openPosition('buy', 1, { sym: 'BOOM1000' });
    if (rewind) {
      const sm = E.simOpen();
      E.simEnter(sm);
      try { E.simAdvance(end, Infinity); } finally { E.simLeave(); }
      E.simClose(sm);
    } else {
      let steps = 0;
      while (S.simClock < end && ++steps < 20000) {
        const closed = E.marketClosed(), before = S.simClock;
        E.normalTickFire();
        if (!closed) S.day.elapsedMs += (S.simClock - before) / E.daySpeedNow();
        if (S.day.elapsedMs >= E.dayDurationMs()) E.rolloverDay();
      }
    }
    assert.ok(S.simClock >= end);
    assert.equal(p.lastSwapDay, '2027-01-11');
    const nights = p.swap / E.insSwap(E.INS.BOOM1000, 'buy', 1, E.quoteOf('BOOM1000').mid);
    assert.ok(Math.abs(nights - (opened === 'sunday' ? 1 : 3)) < .1, String(nights));
    const total = p.swap;
    E.checkRollover();
    assert.equal(p.swap, total);
  });
}
