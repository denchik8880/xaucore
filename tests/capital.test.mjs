// XAUCORE'S CAPITAL (2026-12-16, CROWD-SPEC §2-§3): the broker wallet is XAUCORE's own money and takes the other side of
// every client trade. The owner's rule: «приходят со своими деньгами… если зарабатывает 500 и выведет, брокер теряет 500;
// если проиграл свои деньги либо часть и вывел, это плюс брокеру». The real engine core (with the capital's hooks), the
// account-funds function and the wallet block run in a vm on a fresh market; prices are set by hand (God mode).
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
const CODE = (section('const LANGS =', '/* =========================================================================\n   UI')
  + section('function accountFunds(action, amount){', 'function acctFundsModal(kind){')
  + section('function walletLog(type, amount, note){', 'function walletAmountModal(kind){'))
  // (the owner's accounts alone: the crowd's money in the capital has its own tests, tests/crowd.test.mjs)
  .replace('function crowdNew(t){', 'function crowdNew(t){ return null;');
const NOW = Date.UTC(2026, 11, 2, 14, 37, 0), DAY = 86400000;

function engine(seed = 11) {
  let x = (seed * 2654435761) >>> 0;
  const math = Object.create(Math); math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const clock = { now: NOW }, RealDate = Date;
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const toasts = [];
  const ctx = vm.createContext({
    Math: math, Date: FD, console, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: k => k === 'xc_lang' ? 'ru' : null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {} }, toast: (k, m) => toasts.push([k, m]), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet() {}, xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false,
    indexedDB: undefined, performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: () => 0, clearInterval() {}, fetch() { throw new Error('no network'); }
  });
  vm.runInContext(CODE + `
    var _loopRunning = true; save = () => {}; saveNow = () => {}; histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, DEFAULTS, seedMarket, simOpen, simClose, simAdvance, simEnter, simLeave,
      manualSetPrice, manualNudge, manualPause, openPosition, closePosition, closePartial, addPending, acctCreate, acctDelete, acctDelError,
      bookOf, allBooks, bookRate, bkId, quoteOf, recalcAccount, accountFunds, walletDeposit, walletWithdraw, walletTransfer, walletFmt,
      capC, capFloatC, capAvailC, capInsolvent, capMigrate, capFrame, checkStopOut, saveNow: () => {} };`, ctx);
  const E = ctx.E;
  E.toasts = toasts; E.clock = clock; E.ctx = ctx;
  E.S = E.DEFAULTS(); E.S.trading.slippageOn = false; E.seedMarket(); delete E.S.genTo; E.S.market.forceOpen = true;
  E.S.trading.commission = 0; E.S.manual.enabled = true;
  E.run = until => { const sm = E.simOpen(); E.simEnter(sm); try { E.simAdvance(until, Infinity); } finally { E.simLeave(); } E.simClose(sm); };
  E.gold = () => E.quoteOf('XAUUSD').mid;
  E.setEURUSD = m => { const p = E.S.ins.EURUSD.price; const h = (p.ask - p.bid) / 2; p.mid = m; p.bid = m - h; p.ask = m + h; };
  return E;
}
const cents = v => Math.round(v * 100);

// the identity of §2.1 on every book and on the whole: the hooks' own cents are the balance, each book's USD tally is what
// it brought less what it took plus its result, and the capital (result form) equals the cash form
function checkIdentity(E, label) {
  const C = E.S.cap, ids = new Set();
  for (const bk of E.allBooks()) {
    const id = E.bkId(bk), o = C.own[id]; ids.add(id);
    assert.ok(o, `${label}: book ${id} is booked`);
    assert.equal(o.ab, cents(bk.account.balance), `${label}: book ${id} hook cents = balance`);
    assert.equal(o.u, o.d - o.w + o.n + o.fx, `${label}: book ${id} tally = d - w + n + fx`);
    for (const k of ['d', 'w', 'n', 'fx', 'P', 'ab', 'u']) assert.ok(Number.isSafeInteger(o[k]), `${label}: ${k} is whole cents`);
  }
  for (const id of Object.keys(C.own)) assert.ok(ids.has(id), `${label}: no tally left for a removed book ${id}`);
  let sU = 0; for (const id of Object.keys(C.own)) sU += C.own[id].u;
  const cash = C.base + C.in - C.out + C.dep - C.wd - sU;
  assert.equal(cash, E.capC(), `${label}: capital = base + in - out + deposits - withdrawals - client money`);
  assert.equal(E.S.wallet.balance, E.capC() / 100, `${label}: the wallet shows the capital`);
}

test('a fresh market: the capital is 3,000,000,000 USD and the first account\'s 10,000 is the client\'s money', () => {
  const E = engine();
  assert.equal(E.capC(), 300000000000);
  assert.equal(E.S.wallet.balance, 3e9);
  assert.equal(E.S.cap.own['1'].d, 1000000);
  assert.equal(E.S.cap.dep, 1000000);
  checkIdentity(E, 'fresh');
  assert.equal(E.walletFmt(-1000), '−1,000 USD');
  assert.equal(E.walletFmt(-1000.5), '−1,000.50 USD');
});

test('the owner\'s examples: a client\'s money is never the capital, its result is', () => {
  // (a) deposit 1,000 → lose → withdraw the rest → account deleted: the capital keeps the loss, all of it «received»
  let E = engine(), c0 = E.capC();
  let m = E.acctCreate({ name: 'A', cur: 'USD', balance: 1000 }), bk = E.bookOf(m.id);
  assert.equal(E.capC(), c0, 'a deposit moves nothing');
  let p = E.openPosition('buy', 1, { book: bk, quiet: true });
  E.manualSetPrice(E.gold() - 6); E.closePosition(p.id, 'manual');
  const loss = 1000 - bk.account.balance;
  assert.ok(loss > 500 && loss < 700, 'lost about 600: ' + loss);
  assert.equal(E.capC() - c0, cents(loss), 'the capital takes the loss at the close');
  E.accountFunds('withdraw', bk.account.balance, false, bk);
  assert.equal(E.capC() - c0, cents(loss), 'the withdrawal moves nothing');
  assert.equal(E.acctDelete(m.id), true);
  assert.equal(E.capC() - c0, cents(loss));
  assert.equal(E.S.cap.kept, cents(loss)); assert.equal(E.S.cap.paid, 0);
  checkIdentity(E, '(a)');

  // (b) deposit 1,000 → win → withdraw it all: the capital pays the win, «paid out» = the win
  E = engine(); c0 = E.capC();
  m = E.acctCreate({ name: 'B', cur: 'USD', balance: 1000 }); bk = E.bookOf(m.id);
  p = E.openPosition('buy', 1, { book: bk, quiet: true });
  E.manualSetPrice(E.gold() + 5.5); E.closePosition(p.id, 'manual');
  const win = bk.account.balance - 1000;
  assert.ok(win > 400 && win < 600, 'won about 500: ' + win);
  assert.equal(c0 - E.capC(), cents(win));
  E.accountFunds('withdraw', bk.account.balance, false, bk);
  assert.equal(E.S.cap.paid, cents(win)); assert.equal(E.S.cap.kept, 0);
  assert.equal(c0 - E.capC(), cents(win));
  checkIdentity(E, '(b)');

  // (d) the win kept on the account: the capital is down by it, the money is the client's (a liability), nothing paid yet
  E = engine(); c0 = E.capC();
  m = E.acctCreate({ name: 'D', cur: 'USD', balance: 1000 }); bk = E.bookOf(m.id);
  p = E.openPosition('buy', 1, { book: bk, quiet: true });
  E.manualSetPrice(E.gold() + 5); E.closePosition(p.id, 'manual');
  assert.equal(c0 - E.capC(), cents(bk.account.balance - 1000));
  assert.equal(E.S.cap.paid, 0); assert.equal(E.S.cap.kept, 0);
  checkIdentity(E, '(d)');

  // (c) deposit 50 → stopped out → deleted: the capital keeps what was lost, as «received»
  E = engine(); c0 = E.capC();
  m = E.acctCreate({ name: 'C', cur: 'USD', balance: 50 }); bk = E.bookOf(m.id);
  E.openPosition('buy', 0.05, { book: bk, quiet: true });
  for (let i = 0; i < 40 && bk.positions.length; i++) E.manualNudge(-0.5);
  assert.equal(bk.positions.length, 0, 'stopped out');
  assert.ok(bk.account.balance >= 0, 'no debt: ' + bk.account.balance);
  const rest = bk.account.balance;
  assert.equal(E.acctDelete(m.id), true);
  assert.equal(E.capC() - c0, cents(50 - rest));
  assert.equal(E.S.cap.kept, cents(50 - rest)); assert.equal(E.S.cap.paid, 0);
  checkIdentity(E, '(c)');

  // (EUR) €1,000 at EURUSD 1.08, no trade, EURUSD 1.20, withdraw €1,000: the client's exchange result is paid out
  E = engine(); c0 = E.capC();
  E.setEURUSD(1.08);
  m = E.acctCreate({ name: 'E', cur: 'EUR', balance: 1000 }); bk = E.bookOf(m.id);
  assert.equal(E.S.cap.own[m.id].u, 108000);
  E.setEURUSD(1.20);
  assert.equal(E.capC(), c0, 'an exchange rate alone moves nothing');
  assert.equal(E.accountFunds('withdraw', 1000, false, bk).ok, true);
  assert.equal(c0 - E.capC(), 12000, 'the capital pays the client\'s +$120 exchange result');
  assert.equal(E.S.cap.paid, 12000); assert.equal(E.S.cap.fx, 12000);
  assert.equal(E.acctDelete(m.id), true);
  assert.equal(c0 - E.capC(), 12000); assert.equal(E.S.cap.kept, 0);
  checkIdentity(E, '(EUR)');

  // a gap stop-out into debt: the account cannot be deleted until it is repaid; then the capital keeps all it brought
  E = engine(); c0 = E.capC();
  m = E.acctCreate({ name: 'F', cur: 'USD', balance: 1000 }); bk = E.bookOf(m.id);
  E.openPosition('buy', 2, { book: bk, quiet: true });
  E.manualSetPrice(E.gold() - 8);
  assert.equal(bk.positions.length, 0, 'stopped out through the gap');
  const debt = -bk.account.balance;
  assert.ok(debt > 0, 'in debt: ' + debt);
  assert.equal(E.acctDelError(m.id), 'Пополните счёт до нуля, чтобы удалить его');
  assert.equal(E.acctDelete(m.id), false);
  E.accountFunds('deposit', debt, false, bk);
  assert.equal(Math.abs(bk.account.balance) < .005, true);
  assert.equal(E.acctDelete(m.id), true);
  assert.equal(E.capC() - c0, cents(1000 + debt));
  assert.equal(E.S.cap.kept, cents(1000 + debt)); assert.equal(E.S.cap.paid, 0);
  checkIdentity(E, 'debt');
});

test('the identity holds after every step of mixed trading on three accounts in three currencies', () => {
  const E = engine(), g = E.gold;
  const B1 = () => E.bookOf('1');
  E.S.trading.commission = 7;                                     // (a commission this time: it is income)
  checkIdentity(E, 'start');
  const m2 = E.acctCreate({ name: 'EUR', cur: 'EUR', balance: 2000 }), B2 = () => E.bookOf(m2.id); checkIdentity(E, 'EUR book');
  E.accountFunds('deposit', 3000, false, B1()); E.accountFunds('deposit', 500, false, B2()); checkIdentity(E, 'deposits');
  E.accountFunds('set', 14000, false, B1()); checkIdentity(E, 'set balance');
  const p1 = E.openPosition('buy', 1.0, { book: B1(), quiet: true, tp: g() + 25 });
  const p2 = E.openPosition('sell', 0.5, { book: B1(), quiet: true });
  E.openPosition('buy', 0.4, { book: B2(), quiet: true, sym: 'EURUSD' });
  E.openPosition('sell', 0.3, { book: B2(), quiet: true, sl: g() + 15 });
  E.addPending({ type: 'buy_limit', volume: 0.7, price: g() - 10, sym: 'XAUUSD' }, B1());
  checkIdentity(E, 'opens');
  E.closePartial(p2.id, 0.2, 'manual'); checkIdentity(E, 'partial close');
  E.manualNudge(-12); checkIdentity(E, 'the limit fills');
  E.manualNudge(+30); checkIdentity(E, 'TP and SL');
  if (B1().positions.some(p => p.id === p2.id)) E.closePosition(p2.id, 'manual');
  checkIdentity(E, 'close');
  const commBefore = E.S.cap.comm;
  assert.ok(commBefore > 0, 'commission booked');
  E.run(E.S.simClock + 3 * DAY); checkIdentity(E, '3-day jump');
  assert.ok(E.S.cap.days.length >= 2, 'the jump closed trading days: ' + E.S.cap.days.length);
  E.accountFunds('withdraw', 600, false, B2()); checkIdentity(E, 'EUR withdrawal after EURUSD moved');
  for (const p of [...B2().positions]) E.closePosition(p.id, 'manual');
  for (const p of [...B1().positions]) E.closePosition(p.id, 'manual');
  checkIdentity(E, 'all closed');
  // a wallet transfer both ways (the capital ↔ the EUR account)
  const c0 = E.capC(), e0 = B2().account.balance;
  assert.equal(E.walletTransfer({ acct: m2.id, dir: 'out' }, 1000).ok, true); checkIdentity(E, 'transfer out');
  assert.equal(c0 - E.capC(), 100000);
  assert.ok(B2().account.balance > e0 + 800, 'the EUR account took it in euros');
  assert.equal(E.walletTransfer({ acct: m2.id, dir: 'in' }, 500).ok, true); checkIdentity(E, 'transfer in');
  assert.equal(E.acctDelete(m2.id), true); checkIdentity(E, 'EUR deleted');
  const m3 = E.acctCreate({ name: 'UAH', cur: 'UAH', balance: 100000 }), B3 = () => E.bookOf(m3.id);   // (two accounts a login)
  assert.ok(m3, 'the UAH account');
  E.openPosition('buy', 0.5, { book: B3(), quiet: true }); E.manualNudge(+8);
  for (const p of [...B3().positions]) E.closePosition(p.id, 'manual');
  E.accountFunds('withdraw', 20000, false, B3()); checkIdentity(E, 'UAH');
  assert.equal(E.acctDelete(m3.id), true); checkIdentity(E, 'UAH deleted');
  // a departed client: what it took out less what it left behind is its result
  const C = E.S.cap;
  assert.ok(Number.isSafeInteger(C.paid) && Number.isSafeInteger(C.kept));
});

test('departed clients: paid out less received equals their result, over random lives', () => {
  for (let k = 0; k < 40; k++) {
    const E = engine(100 + k), C0 = { paid: E.S.cap.paid, kept: E.S.cap.kept };
    let x = 1000 + k * 7919;
    const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    const cur = ['USD', 'EUR', 'UAH'][k % 3];
    if (cur === 'EUR') E.setEURUSD(1.05 + rnd() * .1);
    const m = E.acctCreate({ name: 'R', cur, balance: Math.round((100 + rnd() * 5000) * 100) / 100 }), bk = E.bookOf(m.id);
    const fxBefore = E.S.cap.fx;
    for (let i = 0; i < 4; i++) {
      const p = E.openPosition(rnd() < .5 ? 'buy' : 'sell', .01 + Math.floor(rnd() * 20) / 100, { book: bk, quiet: true });
      E.manualNudge((rnd() - .5) * 8);
      if (p && bk.positions.some(q => q.id === p.id)) E.closePosition(p.id, 'manual');
      if (rnd() < .4) E.accountFunds('deposit', Math.round(rnd() * 500 * 100) / 100 + 1, false, bk);
      if (rnd() < .4 && bk.account.balance > 2) E.accountFunds('withdraw', Math.floor(bk.account.balance * rnd() * 50) / 100, false, bk);
      if (cur === 'EUR') E.setEURUSD(1.05 + rnd() * .1);
    }
    for (const p of [...bk.positions]) E.closePosition(p.id, 'manual');
    if (bk.account.balance < 0) E.accountFunds('deposit', Math.ceil(-bk.account.balance * 100) / 100, false, bk);
    const o = { ...E.S.cap.own[m.id] };
    assert.equal(E.acctDelete(m.id), true, 'deleted');
    const paid = E.S.cap.paid - C0.paid, kept = E.S.cap.kept - C0.kept;
    // its net result and its exchange result, booked while it lived and at its leave
    const fx = E.S.cap.fx - fxBefore;
    assert.equal(paid - kept, o.n + fx, `life ${k} (${cur}): paid - kept = net + fx`);
    checkIdentity(E, 'life ' + k);
  }
});

test('insolvency: no floor, no bailout - withdrawals wait, a capital put in brings it back', () => {
  const E = engine();
  E.S.cap.base = 100000;                                          // ($1,000 of capital)
  E.capMigrate();
  const p = E.openPosition('buy', 2, { quiet: true });
  E.manualSetPrice(E.gold() + 12); E.closePosition(p.id, 'manual');
  assert.ok(E.capC() < 0, 'below zero: ' + E.capC());
  assert.ok(E.S.cap.ins, 'insolvent');
  assert.equal(E.capInsolvent(), true);
  assert.ok(E.S.wallet.balance < 0);
  assert.match(E.walletFmt(E.S.wallet.balance), /^−/);
  const msg = 'Выводы приостановлены: XAUCORE неплатёжеспособен';
  assert.equal(E.accountFunds('withdraw', 1).msg, msg);
  assert.equal(E.accountFunds('set', E.S.account.balance - 1).msg, msg);
  assert.equal(E.accountFunds('set', E.S.account.balance + 1).ok, true, 'a higher balance is a deposit');
  assert.equal(E.walletWithdraw(1).msg, msg);
  assert.equal(E.walletTransfer({ acct: '1', dir: 'out' }, 1).msg, msg);
  assert.equal(E.accountFunds('deposit', 10).ok, true, 'deposits go on');
  const r = E.walletDeposit(-E.capC() / 100 + 5000);
  assert.equal(r.ok, true);
  assert.ok(E.capC() > 0);
  assert.equal(E.S.cap.ins, null);
  const kinds = E.S.cap.log.map(l => l.k);
  assert.ok(kinds.includes('ins') && kinds.includes('solvent'), kinds.join());
  checkIdentity(E, 'after recovery');
});

test('episodes: what a hand move did to the capital, one row per episode; a PAUSE holds it; a jump writes its row', () => {
  const E = engine();
  const p = E.openPosition('buy', 1, { quiet: true, sl: E.gold() - 3 });
  const c0 = E.capC();
  E.manualSetPrice(E.gold() - 10);                                 // (through the SL)
  assert.equal(E.S.account.balance < 10000, true);
  assert.ok(E.S.cap.ep && E.S.cap.ep.k === 'set', 'an episode runs');
  // PAUSE: the game clock stands, the episode with it
  E.manualPause(true);
  const t0 = E.S.simClock;
  E.clock.now += 120000;
  assert.equal(E.S.simClock, t0);
  E.manualPause(false);
  // the episode closes once the game clock passes its end: a jump runs the clock on
  E.run(E.S.simClock + 2 * DAY);
  const rows = E.S.cap.log.filter(l => l.k === 'set');
  assert.equal(rows.length, 1);
  const hist = E.S.history.find(h => h.id === p.id);
  assert.ok(hist, 'closed by its SL');
  assert.equal(rows[0].d, -cents(hist.net), 'the capital took the other side of the deal');
  assert.equal(rows[0].cl, 1);
  // a jump through simJump writes a «jump» row (simRun alone, as here, writes the trading days)
  assert.ok(E.S.cap.log.some(l => l.k === 'day'), 'day rows');
  assert.ok(E.S.cap.days.length >= 1);
  checkIdentity(E, 'episodes');
});

test('the live frame carries the capital for a mirror; an old wallet sum is adopted as the owner\'s capital', () => {
  const E = engine();
  const f = E.capFrame();
  assert.equal(f.c, E.capC()); assert.equal(f.n, 1); assert.ok(f.day && f.tot);
  assert.ok(JSON.stringify(f).length < 2500, 'a small frame: ' + JSON.stringify(f).length);
  assert.ok(f.st && f.st.own && f.st.own['1'], 'the figures a mirror keeps');
  // a tab that has not reloaded put 1,000 into the wallet the old way
  E.S.wallet.balance += 1000;
  E.capMigrate();
  assert.equal(E.S.cap.in, 100000);
  assert.equal(E.capC(), 300000100000);
  assert.equal(E.S.wallet.ledger[0].type, 'adjust');
  // an older device closed a deal on a book (no booking): adopted as a trade, the identity holds again
  E.S.account.balance -= 12.34;
  E.S.history.unshift({ id: 999, symbol: 'XAUUSD', side: 'buy', volume: .1, entry: 1, exit: 1, openTime: 0, closeTime: E.S.simClock, gross: -12.34, commission: 0, swap: 0, net: -12.34, reason: 'manual' });
  const c1 = E.capC();
  E.capMigrate();
  assert.equal(E.capC() - c1, 1234);
  checkIdentity(E, 'adopted');
});

// 2026-12-25: C.own counts in the cents of a dollar, so ₴20,000 paid in stood as ₴20,000.15 on the ranking's card and
// ₫2,500,000,000 as ₫2,499,999,889, and «Сейчас» a few coins off the balance above it
test('what an account was paid in and out is told in its own money, to the coin; an older account gets the sum its cents stand for', () => {
  const E = engine(5), run = c => vm.runInContext(c, E.ctx), ui = section('function crOwnSums(m, per){', '// the line under the place'); run(ui + '\nthis.F = { crOwnSums, ownMoney, crowdOwnMark, setAcctView };');
  const F = E.ctx.F, S = E.S, near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, (m || '') + ' ' + a + ' ' + b); const CR = { own: {} }; S.crowd = CR;   // (no traders here: the bench lets the crowd go)
  for (const [cur, open, more, out] of [['UAH', 20000, 5137.5, 777.77], ['VND', 2500000000, 1234567, 500000000], ['EUR', 1000, .01, 33.33], ['JPY', 155000, 99, 1]]) {
    const m = E.acctCreate({ name: cur, cur, balance: open }); assert.ok(m, cur); F.setAcctView(m.id, true); const bk = E.bookOf(m.id), o = S.cap.own[m.id], sums = per => { S.crowd = CR; E.recalcAccount(bk); return F.crOwnSums({ r: 0 }, per); };
    let x = sums(2); near(x.a, open, cur + ' paid in'); near(x.now, open); near(x.g, 0); assert.ok(x.io === 0);
    S.simClock += 60000; CR.mkQ = null; S.crowd = CR; F.crowdOwnMark(105);                              // a week and a month begin here
    E.accountFunds('deposit', more); E.accountFunds('withdraw', out);
    x = sums(2); near(x.a, open + more, cur + ' paid in, two sums'); near(x.io, -out); near(x.now, bk.account.balance); near(x.g, 0, cur + ' nothing traded, nothing earned');
    for (const per of [0, 1]) { x = sums(per); near(x.a, open); near(x.io, more - out); near(x.g, 0, cur + ' ' + per); near(x.a + x.g + x.io, x.now); }
    E.manualPause(true); E.openPosition('buy', .1, {}); E.manualNudge(7); E.recalcAccount(bk); x = sums(0); near(x.now, bk._acc.equity, 'what the chip says'); near(x.g, bk._acc.equity - open - more + out, 'and the result is the trade\'s'); assert.ok(x.g !== 0);
    E.closePosition(bk.positions[0].id, 'x'); x = sums(2); near(x.now, bk.account.balance); near(x.a + x.g + x.io, x.now);
    // the same account as an older version kept it: the cents of a dollar only
    const was = { ...o }; delete o.da; delete o.wa; const M = F.ownMoney(o, E.bookRate(bk)); assert.ok(Math.abs(M.d - was.da) <= 2 * E.bookRate(bk) + 1, cur + ' ' + M.d + ' ' + was.da);
    assert.equal(F.ownMoney({ d: Math.round(open * 100 / E.bookRate(bk)), w: 0 }, E.bookRate(bk)).d, open * 100, cur + ': the round sum it was'); E.accountFunds('deposit', 100); assert.equal(o.da, M.d + 10000, 'kept to the coin from here on'); assert.equal(o.wa, M.w);
    delete CR.own[m.id][0].ea; delete CR.own[m.id][0].fa; x = sums(0); near(x.now, bk._acc.equity, 'a week marked by the older version'); near(x.a + x.g + x.io, x.now); F.setAcctView('1', true); E.acctDelete(m.id); assert.ok(!S.cap.own[m.id]);
  }
  // a phone that has not updated yet paid 1,000 more in and took 300 out: it knows nothing of these two
  assert.deepEqual({ ...F.ownMoney({ d: Math.round(2100000 / 45.24), da: 2000000, w: Math.round(80000 / 45.24), wa: 50000 }, 45.24) }, { d: 2100000, w: 80000 }); assert.deepEqual({ ...F.ownMoney({ d: 44209 + 7, da: 2000000, w: 0, wa: 0 }, 45.24) }, { d: 2000000, w: 0 }, 'a few cents apart from many small sums: kept');
  const a = E.S.cap.own['1']; assert.deepEqual({ ...F.ownMoney({ d: 1000001, w: 3 }, 1) }, { d: 1000001, w: 3 }, 'dollars as they are'); assert.ok(a);
});

// 2026-12-25 (the hunt's finding 2): EUR's rate moves, the others stand still. What was kept of a euro account in its own money was believed only
// while it agreed with TODAY's rate, so two weeks later «Внесено €10,241.33» and a loss of €244 stood on the card of an account that had paid in 10,000 and lost 3
test('a euro account: what was paid in stays what it was whatever EURUSD does, its return is its own, and one kept the old way is put right from its books', () => {
  const E = engine(5), run = c => vm.runInContext(c, E.ctx), ui = section('function crOwnSums(m, per){', '// the line under the place'); run(ui + '\nthis.F = { crOwnSums, ownMoney, ownMark, crowdOwnMark, crowdOwnRet, capMigrate, setAcctView, bookRate };');
  const F = E.ctx.F, S = E.S, near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, (m || '') + ' ' + a + ' ' + b), CR = { own: {} }; S.crowd = CR;
  const eur = v => { const q = S.ins.EURUSD.price, k = v / q.mid; for (const f of ['mid', 'bid', 'ask']) if (q[f]) q[f] *= k; };
  eur(1.08); const m = E.acctCreate({ name: 'EUR', cur: 'EUR', balance: 10000 }); F.setAcctView(m.id, true); const bk = E.bookOf(m.id), o = () => S.cap.own[m.id];
  const sums = per => { S.crowd = CR; E.recalcAccount(bk); return F.crOwnSums({ r: 0 }, per); }, ret = per => { S.crowd = CR; return F.crowdOwnRet(bk, per); };
  near(1 / F.bookRate(bk), 1.08, 'the rate is EURUSD\'s'); let x = sums(2); near(x.a, 10000); near(x.g, 0);
  // a small deal, then the rate goes: nothing of it is the account's result
  E.manualPause(true); E.openPosition('buy', .1, { book: bk }); E.manualNudge(7); E.closePosition(bk.positions[0].id, 'x'); const lost = bk.account.balance - 10000; assert.ok(lost !== 0 && Math.abs(lost) < 200);
  S.simClock += 60000; CR.mkQ = null; S.crowd = CR; F.crowdOwnMark(105);
  for (const v of [1.17, 1.01, 1.32]) { eur(v);
    x = sums(2); near(x.a, 10000, 'at ' + v); near(x.g, lost); assert.ok(x.io === 0); near(ret(2), lost / 10000, 'the return at ' + v); near(ret(2), x.g / x.a, 'and the card says the same');
    for (const per of [0, 1]) { x = sums(per); near(x.io, 0); near(x.g, 0, 'nothing since the week began'); near(x.a, 10000 + lost); } }
  // more money at another rate: to the cent, and not written down wrong for good
  E.accountFunds('deposit', 100); E.accountFunds('withdraw', 40); eur(1.11); assert.deepEqual({ ...F.ownMoney(o(), F.bookRate(bk)) }, { d: 1010000, w: 4000 }); x = sums(0); near(x.io, 60); near(x.g, 0); x = sums(2); near(x.a, 10100); near(x.g, lost); near(ret(2), lost / 10100);
  // the same account as the two versions before kept it: with sums spoilt by the rate, or none at all; loaded, it is put right from its own books - a position open, the ledger whole or not
  S.trading.commission = 6; E.openPosition('buy', .1, { book: bk }); assert.ok(bk.positions[0].openCommission > 0, 'an opening commission is out of the balance and in no deal yet');
  const good = { ...o() }, led = S.wallet.ledger.slice(), load = (own, ledger) => { S.cap.own[m.id] = own; S.wallet.ledger = ledger; eur(1.24); F.capMigrate(); eur(1.05); return { ...F.ownMoney(o(), F.bookRate(bk)) }; };
  assert.deepEqual(load({ ...good, da: 1034567, wa: 4311, mk: undefined }, led.slice()), { d: 1010000, w: 4000 }); { const k = { ...good }; delete k.da; delete k.wa; delete k.mk; assert.deepEqual(load(k, led.slice()), { d: 1010000, w: 4000 }); }
  { const k = { ...good, mk: undefined }, M = load(k, []); assert.equal(M.d - M.w, 1006000, 'no rows: what is left in is still to the cent'); assert.ok(Math.abs(M.w - 4000) < 700); }
  { const k = { ...good, w: 0, wa: 0, mk: undefined }, b = bk.account.balance; bk.account.balance = Math.round((b + 40) * 100) / 100; k.ab += 4000; assert.deepEqual(load(k, []), { d: 1010000, w: 0 }, 'nothing ever taken out: exact without any row'); bk.account.balance = b; }
  // a week marked by the version before, with a sum the rate had spoilt: nothing paid in since is nothing
  S.cap.own[m.id] = { ...good }; S.wallet.ledger = led; const a = CR.own[m.id][0]; Object.assign(a, { f: good.d - good.w, fa: 1022222 }); delete a.k; x = sums(0); assert.ok(x.io === 0); near(x.a + x.g, x.now);
  // the others stand still and keep their old rule: a phone of the version before pays in, its cents move and ours do not
  E.closePosition(bk.positions[0].id, 'x'); F.setAcctView('1', true); E.acctDelete(m.id); const n = E.acctCreate({ name: 'UAH', cur: 'UAH', balance: 20000 }), u = S.cap.own[n.id], r = F.bookRate(E.bookOf(n.id)); assert.equal(u.mk, F.ownMark(u)); u.d += Math.round(100000 / r); assert.deepEqual({ ...F.ownMoney(u, r) }, { d: 2100000, w: 0 });
});
