// THE GAME'S OWN CALENDAR (2026-12-21, the owner: «календарь не должен с нашим быть, всегда начинается с 1 января 2027 в
// любого человека который начал играть»; asked: weekends skipped at once, existing markets start over on 1 January 2027
// with their balances; first the owner's, everyone's since 2026-12-21 before the APK). The real engine core runs in a vm, as in
// r7-channel.test.mjs.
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
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, DEFAULTS, seedMarket, anchorClockToReal, marketClosedAt, marketClosed, normalTickFire, calRestart,
      calDue, openPosition, capC, allBooks, histStart, quoteOf, r7Defaults, CAL_START, setOpen: v => { S.market.forceOpen = v; } };`, ctx);
  const E = ctx.E;
  Object.assign(E, { toasts, clock, own, ctx });
  E.S = E.DEFAULTS(); E.S.trading.slippageOn = false;
  return E;
}

test('a new market is on the game\'s calendar, on any device: its month ends on 1 January 2027 and no new day pulls it to the real date', () => {
  const E = engine({ owner: false });
  E.seedMarket();
  const S = E.S;
  assert.ok(S.cal && S.cal.v === 1, 'on the game\'s calendar');
  assert.equal(S.market.forceOpen, false, 'its weekends exist (skipped at once), «Принудительно открытый рынок» off');
  assert.equal(E.CAL_START, new Date(2027, 0, 1).getTime(), '1 January 2027, the device\'s midnight');
  assert.equal(S.genTo, E.CAL_START, 'its month is played up to 1 January 2027');
  assert.equal(S.simClock, E.histStart(E.CAL_START), 'and starts a month before it');
  // played (the boot deletes genTo): the real date is in December 2026, the game's in January 2027 - no day pulls it back
  delete S.genTo; S.simClock = E.CAL_START + 3 * DAY + 5 * HOUR;
  const t = S.simClock;
  assert.equal(E.anchorClockToReal(true), 0); assert.equal(E.anchorClockToReal(false), 0);
  assert.equal(S.simClock, t, 'the clock stays the game\'s own');
  E.clock.now = NOW + 40 * DAY;
  assert.equal(E.anchorClockToReal(true), 0); assert.equal(S.simClock, t, 'whatever the real date');
});

// (the owner 2026-12-23: «почему новый день начинается в 23 а не в 00» - the week opened at 21:00 UTC all year, 23:00 in Kyiv)
test('the week\'s edge is New York\'s 17:00: midnight in Kyiv in winter and in summer', () => {
  const E = engine({ owner: true }); E.seedMarket(); const S = E.S; S.market.forceOpen = false;
  const shut = (...v) => E.marketClosedAt(Date.UTC(...v));
  for (const [y, m, fri, h] of [[2027, 0, 8, 22], [2027, 6, 9, 21], [2027, 1, 26, 22], [2027, 2, 19, 21], [2027, 9, 29, 21], [2027, 10, 12, 22]]) {
    assert.equal(shut(y, m, fri, h - 1, 59), false, `open till ${h}:00 on ${fri}.${m + 1}`); assert.equal(shut(y, m, fri, h), true);
    assert.equal(shut(y, m, fri + 1, 12), true); assert.equal(shut(y, m, fri + 2, h - 1, 59), true); assert.equal(shut(y, m, fri + 2, h), false, 'and from Sunday\'s same hour');
  }
  // the weekends the clocks change in: closed by the old hour, opened by the new one
  assert.equal(shut(2027, 2, 12, 21, 30), false); assert.equal(shut(2027, 2, 14, 21), false); assert.equal(shut(2027, 10, 5, 21, 30), true); assert.equal(shut(2027, 10, 7, 21, 30), true);
  if (new Date(Date.UTC(2027, 0, 1)).getTimezoneOffset() === -120) for (const t of [Date.UTC(2027, 0, 10, 22), Date.UTC(2027, 6, 11, 21)]) assert.equal(new Date(t).getHours(), 0, 'midnight on the owner\'s clock');
});

test('the game\'s weekend goes by at once: Friday\'s close on to Sunday\'s open', () => {
  const E = engine({ owner: true });
  E.seedMarket(); delete E.S.genTo;
  const S = E.S, fri = Date.UTC(2027, 0, 8, 22, 0, 30), sun = Date.UTC(2027, 0, 10, 22, 0, 0);
  E.clock.now = NOW;                                                // (a real Monday: the game's weekend is its own)
  S.simClock = Date.UTC(2027, 0, 8, 21, 59, 0);
  assert.equal(E.marketClosed(), false, 'Friday before 22:00 UTC: open');
  S.simClock = fri;
  assert.equal(E.marketClosed(), true, 'Friday 22:00 UTC: shut');
  E.normalTickFire();
  assert.equal(S.simClock, sun, 'straight to Sunday\'s open');
  assert.equal(E.marketClosed(), false);
  S.simClock = Date.UTC(2027, 0, 10, 9, 0, 0);                      // a Sunday morning (a jump landed there)
  E.normalTickFire();
  assert.equal(S.simClock, sun, 'from any hour of the weekend');
});

test('a market of the real calendar (made before) is due to start over once, on the device that drives it, never on a mirror', () => {
  const E = engine({ owner: false });
  E.seedMarket();
  const S = E.S;
  assert.ok(S.cal, 'everyone\'s new market is on it');
  assert.equal(E.calDue(), false, 'its month still to play');
  delete S.genTo;
  assert.equal(E.calDue(), false, 'already on it');
  delete S.cal; S.market.forceOpen = true;                         // (a market made before 2026-12-21)
  assert.equal(E.calDue(), true, 'due');
  E.ctx.XC.follower = true;
  assert.equal(E.calDue(), false, 'a mirror never starts it over: the device that drives it does');
});

test('a market of the real calendar starts over on 1 January 2027 once: deals closed into the balance, the capital kept', () => {
  const E = engine({ owner: false });
  E.seedMarket(); delete E.S.genTo;
  const S = E.S;
  delete S.cal; S.market.forceOpen = true;                         // (a market made before 2026-12-21)
  S.account.balance = 10000; S.account.initialBalance = 10000;
  const p = E.openPosition('buy', 1, {});
  assert.ok(p, 'a position open');
  S.pendings.push({ id: 999, symbol: 'XAUUSD', side: 'buy', type: 'limit', price: 1, volume: .1 });
  S.history.unshift({ id: 998, symbol: 'XAUUSD', side: 'sell', volume: .1, entry: 1, exit: 1, net: 0 });
  S.sig = E.r7Defaults(); S.sig.on = true; S.sig.posts.push({ id: 1, t: S.simClock, k: 'hello', a: [] });
  S.crowd = { v: 2, gen: 'old' };
  // the market moves before the switch: the position has a result
  S.price.mid += 3; S.price.bid += 3; S.price.ask += 3;
  const bal0 = S.account.balance, cap0 = E.capC(), toasts0 = E.toasts.length;
  assert.equal(E.calDue(), true, 'due once');
  E.calRestart();
  assert.ok(S.cal, 'on the game\'s calendar');
  assert.equal(S.genTo, E.CAL_START, 'a new market whose month ends on 1 January 2027');
  for (const bk of E.allBooks()) { assert.equal(bk.positions.length, 0); assert.equal(bk.pendings.length, 0); assert.equal(bk.history.length, 0); }
  const got = S.account.balance - bal0;
  assert.ok(Math.abs(got) > 0, 'the position\'s result went into the balance: ' + got);
  assert.ok(Math.abs(E.capC() - (cap0 - Math.round(got * 100))) <= 1, 'the capital took the other side of that deal and kept the rest');
  assert.equal(S.crowd, undefined, 'the new market\'s clients come when it opens');
  assert.equal(S.sig.on, true, 'R7 Masta on as it was'); assert.equal(S.sig.posts.length, 0, 'its feed starts over');
  assert.equal(E.calDue(), false, 'never twice');
  assert.equal(E.toasts.length, toasts0, 'no toast per closed deal');
  assert.equal(S.market.forceOpen, false, 'its weekends on, skipped at once');
});
