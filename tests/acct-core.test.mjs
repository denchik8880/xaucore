// TWO TRADING ACCOUNTS PER LOGIN AND THEIR CURRENCIES (2026-12-15): the data layer. The engine core of public/index.html
// (with accountFunds, closeAll, modifyPending and the mirror frame around it) runs in a vm with a seeded Math.random, a
// fixed clock, a stub screen and no network: the books stay apart, money meets each account in its currency, the account
// not shown keeps running, the state migrates the same on every device, mirrors route by account, and nothing outside a
// short list of functions touches the first account's fields at the top of S directly.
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
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const core = section('const LS_LEGACY =', '/* =========================================================================\n   UI');
const around = [
  section('function accountFunds(action, amount){', 'function acctFundsModal(kind){'),
  section('function closeAllNet(){', '/* ---------- ORDERS'),
  section('function modifyPending(id, price, sl, tp){', 'function openOrderModify(id){'),
  section('function xcLiveFrame(){', '/* Turn this tab'),
].join('\n');
const plain = v => JSON.parse(JSON.stringify(v));
const near = (x, y, e = 1e-7) => assert.ok(Math.abs(x - y) <= e * Math.max(1, Math.abs(y)), `${x} ≈ ${y}`);
const T0 = Date.UTC(2026, 9, 22, 12);                                  // a Thursday noon
const DAY = 86400000;
const UAH = 45.24;

function harness({ uid = 'user-42', follower = false, storage = new Map() } = {}) {
  let seed = 0x5eed1234;
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const toasts = [], posted = [];
  const ctx = {
    Math: math, console, window: {}, location: { hostname: 'localhost' }, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1,
    clearInterval() {}, requestAnimationFrame: () => 1, performance,
    localStorage: { getItem: k => storage.has(k) ? storage.get(k) : null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    XC: { token: 't', follower, uid, sid: 'device-' + uid }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, getElementById: () => null },
    L: (m, ...a) => String(m).replace(/\{(\d+)\}/g, (_, n) => a[n]),
    toast: (k, m) => toasts.push([k, m]), ordTypeName: v => v, closeModal() {}, render() {}, xcPushState() {},
    xcSession: () => ({}), xcSessionCurrent: () => true,
    xcApi: (method, url, body) => { posted.push(plain(body)); return Promise.resolve({ queued: true }); },
    alertAdd() {}, alertDel() {},
    fetch() { throw new Error('no network in these tests'); },
  };
  vm.createContext(ctx);
  vm.runInContext(core + '\n' + around + `
    save = () => {}; saveNow = () => {};
    slippage = () => 0;
    globalThis.E = {
      init(){
        const real = Date.now; Date.now = () => ${T0};
        try{ S = DEFAULTS(); seedMarket(); } finally { Date.now = real; }
        delete S.genTo; S.market.forceOpen = true; S.trading.slippageOn = false;
        S.simClock = ${T0}; S.lastSimDay = simDateStr(S.simClock);
        E.gold(4700, 4700.22); E.eur(1.1000, 1.1002);
        acctMigrate();
        recalcAccount(S);
        return S;
      },
      gold(bid, ask){ Object.assign(S.price, { bid, ask, mid: (bid + ask) / 2, spread: ask - bid }); },
      eur(bid, ask){ S.ins.EURUSD.price = Object.assign(S.ins.EURUSD.price || {}, { bid, ask, mid: (bid + ask) / 2, spread: ask - bid }); },
      S: () => S, set: v => { S = v; }, rowCached: r => _rowJSON.has(r),
      DEFAULTS, seedMarket, migrateState, acctMigrate, stateJSON, shiftSimTime, checkRollover, acctTick, simAccount,
      openPosition, closePosition, closePartial, modifyPosition, addPending, cancelPending, processPendings, processPositionSLTP,
      checkStopOut, recalcAccount, posMetrics, grossPL, commissionFor, marginFor, usedMargin, accountFunds, closeAllTrading, closeAllNet,
      modifyPending, execRemoteOps, guardMirror, xcLiveFrame, xcApplyLive, simBefore, simSummary, acctShownCheck, remoteRefused, remoteRejFrame, remoteRejShow, acctViewRead,
      bookOf, allBooks, bkId, bookOfPos, bookOfOrder, acctList, acctMeta, acctLabel, acctView, B, setAcctView, acctViewCheck,
      acctCreate, acctDelete, acctNewError, acctPrimaryNo, fxRate, curScale, curMark, curName, curOf, accMoney, accNum, accSigned,
      CUR_ORDER, PRIMARY_ACCT };`, ctx);
  ctx.E.init();
  return { E: ctx.E, ctx, toasts, posted, storage };
}
// the first account's own fields, as a string (its _acc is derived and left out)
const firstBook = S => JSON.stringify([S.account, S.positions, S.pendings, S.history]);
const bookStr = b => JSON.stringify([b.account, b.positions, b.pendings, b.history]);

test('a new account: one more book beside the first, its own currency and balance, shown on this device', () => {
  const { E, toasts } = harness(), S = E.S();
  assert.deepEqual(plain(E.acctList()), [{ id: '1', no: E.acctPrimaryNo('user-42'), name: 'Denis Goldman', cur: 'USD', createdAt: S.createdAt }]);
  assert.equal(S.books, undefined, 'one account: no books at all');
  const meta = E.acctCreate({ name: '  Гривневый  ', cur: 'UAH', balance: 452400 });
  assert.ok(meta && meta.id !== '1' && /^\d{7}$/.test(meta.no) && meta.no !== E.acctList()[0].no);
  assert.equal(meta.name, 'Гривневый');
  assert.deepEqual(plain(S.books[meta.id].account), { initialBalance: 452400, balance: 452400, currency: 'UAH' });
  assert.equal(E.acctView(), meta.id);
  assert.equal(E.B(), S.books[meta.id]);
  assert.equal(E.acctLabel(E.acctMeta(meta.id)), '№' + meta.no);
  assert.deepEqual(toasts.at(-1), ['g', `Счёт №${meta.no} создан`]);
  assert.equal(E.setAcctView('1', true), true);
  assert.equal(E.B(), S);
  assert.equal(E.setAcctView('nope'), false, 'an account that is not there is not shown');
  assert.equal(E.acctView(), '1');
  assert.equal(E.acctNewError({ cur: 'USD', balance: 1 }), 'Можно не больше двух счетов', 'two at most');
  // a name longer than 24 characters is cut, an empty one is the default
  E.acctDelete(meta.id);
  assert.equal(E.acctCreate({ name: 'x'.repeat(40), cur: 'USD', balance: 1 }).name, 'x'.repeat(24));
  E.acctDelete(E.acctList()[1].id);
  assert.equal(E.acctCreate({ name: '   ', cur: 'USD', balance: 1 }).name, 'Denis Goldman');
});

test('book isolation: work on the second account never changes the first, and the other way round', () => {
  const { E } = harness(), S = E.S();
  const meta = E.acctCreate({ cur: 'USD', balance: 5000 }), b2 = S.books[meta.id];
  const first = firstBook(S);
  const p = E.openPosition('buy', 1, { tp1: { pips: 500, volume: .5 } });
  E.modifyPosition(p.id, 4650, 4750);
  const o = E.addPending({ type: 'buy_limit', volume: .1, price: 4690 });
  E.modifyPending(o.id, 4691, null, null);
  E.accountFunds('deposit', 1000);
  E.gold(4705.3, 4705.52); E.acctTick(true, true);                    // TP1 (500 pips over 4700.22): half closes
  assert.equal(b2.history.length, 1); assert.equal(b2.history[0].reason, 'TP1');
  E.gold(4690.9, 4691.0); E.acctTick(true, true);                     // the limit fills
  E.closeAllTrading(false, b2);
  E.cancelPending(o.id);
  assert.equal(firstBook(S), first, 'the first account is exactly as it was');
  assert.equal(S.positions.length + S.pendings.length + S.history.length, 0);
  near(b2.account.balance, 5000 + 1000 + b2.history.reduce((t, r) => t + r.net, 0) - 0);
  assert.equal(b2.positions.length, 0);
  // the first account shown: the second one is not touched
  E.setAcctView('1', true);
  const second = bookStr(b2);
  const q = E.openPosition('sell', .5, {});
  E.addPending({ type: 'sell_limit', volume: .2, price: 4720 });
  E.accountFunds('withdraw', 100);
  E.gold(4721, 4721.22); E.acctTick(true, true);
  E.closePosition(q.id, 'manual');
  E.closeAllTrading(false);
  assert.equal(bookStr(b2), second, 'the second account is exactly as it was');
  assert.ok(S.history.length >= 2 && S.account.balance !== 10000);
  // ids are one counter for the login: no id is in both books
  const ids = [...S.history, ...b2.history].map(r => r.id);
  for (const id of new Set(ids)) assert.ok(!(S.history.some(r => r.id === id) && b2.history.some(r => r.id === id)), `#${id} in one book`);
});

test('money meets an account in its currency: UAH is the dollars × 45.24, EUR follows EURUSD, USD is untouched', () => {
  const { E } = harness(), S = E.S();
  const usd = E.openPosition('buy', 1, {});
  // USD: exactly the dollars (bit for bit what the engine counted before there were currencies)
  assert.equal(usd.openCommission, E.commissionFor(1, usd.entry, 'XAUUSD'));
  const uahMeta = E.acctCreate({ cur: 'UAH', balance: 452400 }), uah = S.books[uahMeta.id];
  const h = E.openPosition('buy', 1, {});
  near(h.openCommission, usd.openCommission * UAH);
  near(uah.account.balance, 452400 - usd.openCommission * UAH);
  E.gold(4712.5, 4712.72);
  const mu = E.posMetrics(usd, S), mh = E.posMetrics(h, uah);
  assert.equal(mu.gross, E.grossPL(usd));
  assert.equal(mu.closeComm, E.commissionFor(1, 4712.5, 'XAUUSD'));
  near(mh.gross, mu.gross * UAH); near(mh.closeComm, mu.closeComm * UAH); near(mh.net, mu.net * UAH);
  E.recalcAccount(S); E.recalcAccount(uah);
  assert.equal(S._acc.floating, E.grossPL(usd));
  assert.equal(S._acc.margin, E.usedMargin(S));
  near(uah._acc.floating, S._acc.floating * UAH); near(uah._acc.margin, S._acc.margin * UAH);
  // the margin check is in the account's money: 30 lots need ~$7.1k - free on a $10,000 account, never on ₴10,000
  assert.ok(E.marginFor('XAUUSD', 30, S.price.mid, 1) < S._acc.freeMargin);
  const keep = uah.account.balance; uah.account.balance = 10000;
  assert.equal(E.openPosition('buy', 30, {}), null);
  assert.equal(uah.positions.length, 1);
  uah.account.balance = keep; E.recalcAccount(uah);
  // the roll-over (Wednesday's triple): gold's -25 $ a lot a night, booked in hryvnias
  S.lastSimDay = '2026-10-20'; S.simClock = Date.UTC(2026, 9, 21);
  E.checkRollover();
  assert.equal(usd.swap, -75);
  near(h.swap, -75 * UAH);
  // a close: the history row in the account's money, the balance by it
  const bal0 = uah.account.balance;
  E.closePosition(h.id, 'manual');
  const row = uah.history[0];
  near(row.gross, mu.gross * UAH); near(row.swap, -75 * UAH); near(row.net, row.gross + row.swap - row.commission);
  near(uah.account.balance, bal0 + row.gross + row.swap - (row.commission - h.openCommission));
  E.setAcctView('1', true); E.closePosition(usd.id, 'manual');
  near(row.net, S.history[0].net * UAH);
  // EUR: the live EURUSD - a quote of 1.25 makes a dollar 0.8 €, 1.10 makes it 0.909 €
  E.acctDelete(uahMeta.id);
  const eurMeta = E.acctCreate({ cur: 'EUR', balance: 10000 }), eur = S.books[eurMeta.id];
  const e = E.openPosition('sell', .5, {});
  E.eur(1.2499, 1.2501);
  near(E.posMetrics(e, eur).gross, E.grossPL(e) / 1.25);
  E.eur(1.0999, 1.1001);
  near(E.posMetrics(e, eur).gross, E.grossPL(e) / 1.1);
  near(E.fxRate('EUR'), 1 / 1.1);
  delete S.ins.EURUSD.price;
  near(E.fxRate('EUR'), 1 / 1.06, 1e-12);                             // no quote: the fixed rate, never gold's price
  // the rates: 1 for USD, a missing or an unknown code; the scale of round amounts as the table says
  for (const c of [undefined, null, '', 'USD', 'XAU', '₴', 'toString']) assert.equal(E.fxRate(c), 1, String(c));
  const scale = { USD: 1, EUR: 1, GBP: 1, CHF: 1, JPY: 100, PLN: 10, AUD: 1, ZAR: 10, RUB: 100, UAH: 100, NGN: 1000, VND: 10000, THB: 100, MYR: 10, IDR: 10000 };
  assert.deepEqual([...E.CUR_ORDER], Object.keys(scale));
  for (const c of E.CUR_ORDER) assert.equal(E.curScale(c), scale[c], c);
  assert.equal(E.accMoney(-1234.5, 'UAH'), '-₴1,234.50');
  assert.equal(E.accMoney(10000, 'CHF'), 'CHF 10,000.00');
  assert.equal(E.accMoney(10000, undefined), '$10,000.00');
  assert.equal(E.accNum(-10.75), '-10.75'); assert.equal(E.accSigned(2.2), '+2.20'); assert.equal(E.accSigned(0), '0.00');
  assert.equal(E.curName('UAH'), 'Украинская гривна');
});

test('the account not shown keeps running: its limit fills, SL / TP close, it stops out, it takes its swaps', () => {
  const { E, toasts } = harness(), S = E.S();
  const meta = E.acctCreate({ cur: 'UAH', balance: 452400 }), b2 = S.books[meta.id], pre = `№${meta.no} · `;
  const bracket = E.openPosition('buy', .1, { sl: 4690, tp: 4720 });
  const carry = E.openPosition('sell', .1, {});
  const lim = E.addPending({ type: 'buy_limit', volume: .1, price: 4695 });
  E.setAcctView('1', true);                                          // the first account on screen from here
  toasts.length = 0;
  E.gold(4694.7, 4694.92); E.acctTick(true, true);
  assert.equal(b2.pendings.length, 0, 'the limit filled');
  assert.ok(b2.positions.some(p => p.entry === 4694.92), 'at its price or better');
  assert.ok(toasts.some(([k, m]) => k === 'g' && m.startsWith(pre + 'Исполнен')), 'said with the account\'s number: ' + JSON.stringify(toasts));
  E.gold(4689.9, 4690.12); E.acctTick(true, true);
  const sl = b2.history.find(r => r.id === bracket.id);
  assert.equal(sl && sl.reason, 'SL');
  assert.ok(toasts.some(([, m]) => m.startsWith(pre + 'Закрыта #' + bracket.id)));
  // the roll-over: the market's night once, every account its swap (sell: +5 $ a lot, three on Wednesday)
  const days = S.lastSimDay;
  S.lastSimDay = '2026-10-20'; S.simClock = Date.UTC(2026, 9, 21);
  E.checkRollover();
  near(carry.swap, 5 * .1 * 3 * UAH);
  assert.equal(S.lastSimDay, '2026-10-21');
  assert.ok(toasts.some(([, m]) => m.startsWith(pre + '🌙 Rollover')));
  assert.notEqual(days, S.lastSimDay);
  // the fast market (simAccount) runs it too: an SL hit inside a jump's tick
  E.modifyPosition(carry.id, 4700, null);
  E.gold(4700.1, 4700.32); E.simAccount();
  assert.equal(b2.history.find(r => r.id === carry.id).reason, 'SL');
  // the stop-out: its own margin level, its own margin call (the first account's flag is its own)
  const big = E.openPosition('buy', 5, { book: b2 });
  assert.ok(big, 'opened');
  E.openPosition('buy', 3, {});                                       // the first account near its margin call too
  E.gold(4696, 4696.22);
  for (const bk of [S, b2]) { E.recalcAccount(bk); bk.account.balance += bk._acc.margin * .8 - bk._acc.equity; }   // both at 80 %
  toasts.length = 0;
  E.acctTick(false, true);
  const calls = toasts.filter(([, m]) => /MARGIN CALL/.test(m));
  assert.ok(calls.some(([, m]) => m.startsWith(pre + '⚠ MARGIN CALL')), 'the second account\'s call, with its number');
  assert.ok(calls.some(([, m]) => m.startsWith('⚠ MARGIN CALL')), 'and the first account\'s, on its own');
  toasts.length = 0; E.acctTick(false, true);
  assert.equal(toasts.filter(([, m]) => /MARGIN CALL/.test(m)).length, 0, 'once an episode, each');
  E.recalcAccount(b2); b2.account.balance += b2._acc.margin * .3 - b2._acc.equity;   // its margin level at 30 %
  E.acctTick(false, true);
  assert.equal(b2.history.find(r => r.id === big.id).reason, 'Stop Out');
  assert.ok(toasts.some(([, m]) => m.startsWith(pre + '🛑 STOP OUT')));
  assert.equal(S.positions.length, 1, 'the first account keeps its position');
});

test('the whole-day time shift moves both accounts\' trades', () => {
  const { E } = harness(), S = E.S();
  const p1 = E.openPosition('buy', .1, {});
  const meta = E.acctCreate({ cur: 'JPY', balance: 1600000 }), b2 = S.books[meta.id];
  const p2 = E.openPosition('sell', .1, {}), o2 = E.addPending({ type: 'sell_limit', volume: .1, price: 4800 });
  const c = E.openPosition('buy', .1, {}); E.closePosition(c.id, 'manual');
  const t = [p1.openTime, p2.openTime, o2.createTime, b2.history[0].openTime, b2.history[0].closeTime];
  E.shiftSimTime(2 * DAY);
  assert.deepEqual([p1.openTime, p2.openTime, o2.createTime, b2.history[0].openTime, b2.history[0].closeTime], t.map(x => x + 2 * DAY));
});

test('migration: idempotent, and two devices migrating the same blob get the same accounts', () => {
  const one = harness({ uid: 'u-7' }), S0 = one.E.S();
  S0.account.currency = '₴';                                           // a free-text label of 2026-12-14: the figures were dollars
  delete S0.accts;
  const blob = JSON.stringify(S0);
  const a = harness({ uid: 'u-7' }), b = harness({ uid: 'u-7' });
  a.E.set(JSON.parse(blob)); a.E.migrateState();
  b.E.set(JSON.parse(blob)); b.E.migrateState();
  assert.deepEqual(plain(a.E.S().accts), plain(b.E.S().accts));
  assert.equal(a.E.S().account.currency, 'USD');
  assert.equal(a.E.S().accts[0].no, a.E.acctPrimaryNo('u-7'));
  assert.match(a.E.S().accts[0].no, /^\d{7}$/);
  const once = a.E.stateJSON();
  a.E.migrateState(); a.E.acctMigrate();
  assert.equal(a.E.stateJSON(), once, 'a second migration changes nothing');
  // even a code of the table is a label on dollars: the first account is USD (review 2026-12-15, M1/F4); no user yet: the
  // fallback number, the user's once known
  const c = harness({ uid: '' }), Sc = JSON.parse(blob); Sc.account.currency = 'EUR';
  c.E.set(Sc); c.E.migrateState();
  assert.equal(Sc.account.currency, 'USD'); assert.equal(Sc.accts[0].cur, 'USD'); assert.equal(Sc.accts[0].no, '1000001');
  c.ctx.XC.uid = 'u-7'; c.E.migrateState();
  assert.equal(Sc.accts[0].no, a.E.acctPrimaryNo('u-7'));
  // a state with a second book: the same on both devices; a book without its line gets one from its id
  const d = harness({ uid: 'u-7' });
  const meta = d.E.acctCreate({ cur: 'RUB', balance: 825000 });
  d.E.openPosition('buy', .1, {});
  const blob2 = JSON.parse(d.E.stateJSON());
  const e1 = harness({ uid: 'u-7' }), e2 = harness({ uid: 'u-7' });
  e1.E.set(JSON.parse(JSON.stringify(blob2))); e1.E.migrateState();
  e2.E.set(JSON.parse(JSON.stringify(blob2))); e2.E.migrateState();
  assert.deepEqual(plain(e1.E.S().accts), plain(e2.E.S().accts));
  assert.deepEqual(plain(e1.E.S().accts), plain(blob2.accts), 'a migrated list is kept as it is');
  const orphan = JSON.parse(JSON.stringify(blob2)); orphan.accts = orphan.accts.slice(0, 1);
  const f1 = harness({ uid: 'u-7' }), f2 = harness({ uid: 'u-7' });
  f1.E.set(JSON.parse(JSON.stringify(orphan))); f1.E.migrateState();
  f2.E.set(JSON.parse(JSON.stringify(orphan))); f2.E.migrateState();
  assert.equal(f1.E.S().accts.length, 2);
  assert.deepEqual(plain(f1.E.S().accts), plain(f2.E.S().accts));
  assert.equal(f1.E.S().accts[1].cur, 'RUB');
  assert.equal(f1.E.S().books[meta.id].positions.length, 1, 'its data kept');
});

test('this device\'s choice of account: per user, never in the state, and back to the first when the account is gone', () => {
  const storage = new Map();
  const h = harness({ uid: 'u-1', storage }), S = h.E.S();
  const meta = h.E.acctCreate({ cur: 'GBP', balance: 7500 });
  assert.equal(storage.get('xc_acct_u-1'), meta.id);
  assert.ok(!h.E.stateJSON().includes('"view"') && !JSON.stringify(S.ui).includes(meta.id), 'not in the synced state');
  // another user on this device: their own choice (none: the first)
  h.ctx.XC.uid = 'u-2';
  assert.equal(h.E.acctView(), '1');
  h.ctx.XC.uid = 'u-1';
  assert.equal(h.E.acctView(), meta.id);
  // the book removed elsewhere: the check falls back and says so to the storage
  delete S.books; S.accts = S.accts.slice(0, 1);
  h.E.acctViewCheck();
  assert.equal(h.E.acctView(), '1'); assert.equal(storage.get('xc_acct_u-1'), '1');
  // signed out: the device's own key
  h.ctx.XC.uid = null;
  assert.equal(h.E.acctView(), '1');
});

test('two accounts at most; only the added one is deleted, and only with nothing open', () => {
  const { E, toasts } = harness(), S = E.S();
  for (const [o, msg] of [[{ cur: 'XXX', balance: 1 }, 'Выберите валюту счёта'], [{ cur: 'USD', balance: 0 }, /^Начальный баланс/],
    [{ cur: 'USD', balance: 2e12 }, /^Начальный баланс/], [{ cur: 'USD', balance: NaN }, /^Начальный баланс/]])
    typeof msg === 'string' ? assert.equal(E.acctNewError(o), msg) : assert.match(E.acctNewError(o), msg);
  const meta = E.acctCreate({ cur: 'PLN', balance: 38000 });
  assert.equal(E.acctCreate({ cur: 'USD', balance: 1000 }), null);
  assert.deepEqual(toasts.at(-1), ['r', 'Можно не больше двух счетов']);
  assert.equal(E.acctList().length, 2);
  assert.equal(E.acctDelete('1'), false);
  assert.deepEqual(toasts.at(-1), ['r', 'Основной счёт удалить нельзя']);
  const p = E.openPosition('buy', .1, {});
  assert.equal(E.acctDelete(meta.id), false);
  assert.deepEqual(toasts.at(-1), ['r', 'Сначала закройте позиции и ордера этого счёта']);
  E.closePosition(p.id, 'manual');
  const o = E.addPending({ type: 'buy_limit', volume: .1, price: 4600 });
  assert.equal(E.acctDelete(meta.id), false);
  E.cancelPending(o.id);
  assert.equal(E.acctDelete(meta.id), true);
  assert.deepEqual(toasts.at(-1), ['g', `Счёт №${meta.no} удалён`]);
  assert.equal(S.books, undefined); assert.equal(E.acctList().length, 1); assert.equal(E.acctView(), '1');
  assert.ok(E.acctCreate({ cur: 'USD', balance: 1000 }), 'one can be made again');
});

test('mirror routing: the account beside the order, id-based orders find their book, none means the first', async () => {
  // the driving device with two accounts, the first on screen
  const d = harness(), S = d.E.S();
  const meta = d.E.acctCreate({ cur: 'UAH', balance: 452400 }), b2 = S.books[meta.id];
  d.E.setAcctView('1', true);
  const p1 = d.E.openPosition('buy', .1, {});
  // a mirror showing the second account: what it sends
  const m = harness({ follower: true });
  m.E.set(JSON.parse(d.E.stateJSON())); m.E.acctMigrate();
  assert.equal(m.E.setAcctView(meta.id, true), true);
  assert.equal(m.E.openPosition('sell', .2, { sl: 4710 }), false);
  m.E.accountFunds('deposit', 1000);
  await new Promise(r => setImmediate(r));
  assert.equal(m.posted.length, 2);
  for (const b of m.posted) {
    assert.equal(b.op, 'order'); assert.equal(b.acct, meta.id, 'beside the order');
    assert.ok(!('acct' in b.order) && !('_acct' in b.order), 'never in it');
  }
  assert.deepEqual(m.posted[1].order, { kind: 'accountFunds', action: 'deposit', amount: 1000 });
  // the driver runs them as the server queues them (the body's acct as the op's _acct)
  const q = b => ({ ...b.order, _acct: b.acct, _id: 'x' + Math.random() });
  d.E.execRemoteOps(m.posted.map(q));
  assert.equal(b2.positions.length, 1); assert.equal(b2.positions[0].sl, 4710);
  near(b2.account.balance, 452400 + 1000 - b2.positions[0].openCommission);
  assert.equal(S.positions.length, 1, 'the first account untouched');
  const p2 = b2.positions[0];
  // id-based kinds find their book, whatever account the sender showed
  d.E.execRemoteOps([{ kind: 'modify', id: p2.id, sl: 4750, tp: null, _id: 'm1', _acct: '1' }]);
  assert.equal(p2.sl, 4750);
  d.E.execRemoteOps([{ kind: 'pending', order: { type: 'buy_limit', volume: .1, price: 4600 }, _acct: meta.id, _id: 'p1' }]);
  const o2 = b2.pendings[0];
  assert.ok(o2 && S.pendings.length === 0);
  d.E.execRemoteOps([{ kind: 'modifyPending', id: o2.id, price: 4610, sl: null, tp: null, _id: 'p2' }]);
  assert.equal(o2.price, 4610);
  d.E.execRemoteOps([{ kind: 'cancelPending', id: o2.id, _id: 'p3' }]);
  assert.equal(b2.pendings.length, 0);
  d.E.execRemoteOps([{ kind: 'close', id: p2.id, reason: 'manual', _id: 'c1' }]);
  assert.equal(b2.positions.length, 0); assert.equal(b2.history[0].id, p2.id);
  // no _acct (a client older than two accounts): the first account
  d.E.execRemoteOps([{ kind: 'open', side: 'buy', volume: .1, _id: 'o-old' }, { kind: 'accountFunds', action: 'deposit', amount: 5, _id: 'f-old' }]);
  assert.equal(S.positions.length, 2); assert.equal(b2.positions.length, 0);
  // closeAll names its account
  d.E.execRemoteOps([{ kind: 'open', side: 'sell', volume: .1, _acct: meta.id, _id: 'o2' }, { kind: 'closeAll', _acct: meta.id, _id: 'ca' }]);
  assert.equal(b2.positions.length, 0); assert.equal(S.positions.length, 2, 'the first account keeps its two');
  // an account that is gone: dropped, nowhere opened
  d.E.execRemoteOps([{ kind: 'open', side: 'buy', volume: .1, _acct: 'gone', _id: 'o3' }]);
  assert.equal(S.positions.length + b2.positions.length, 2);
  assert.ok(S.appliedOps.includes('o3'), 'and not run again');
  // acctDel / acctNew from a mirror: the rules on the driver too
  d.E.execRemoteOps([{ kind: 'acctNew', id: 'mx1', no: '7654321', name: 'X', cur: 'RUB', balance: 825000, _id: 'n1' }]);
  assert.equal(S.books.mx1, undefined, 'a third account is refused');
  d.E.execRemoteOps([{ kind: 'acctDel', id: '1', _id: 'd0' }]);
  assert.equal(d.E.acctList().length, 2, 'the first account is never deleted');
  d.E.execRemoteOps([{ kind: 'acctDel', id: meta.id, _id: 'd1' }]);
  assert.equal(S.books, undefined);
  d.E.execRemoteOps([{ kind: 'acctNew', id: 'mx1', no: '7654321', name: 'X', cur: 'RUB', balance: 825000, _id: 'n2' }]);
  assert.deepEqual(plain(S.books.mx1.account), { initialBalance: 825000, balance: 825000, currency: 'RUB' });
  assert.equal(d.E.acctMeta('mx1').no, '7654321');
  assert.equal(d.E.acctView(), '1', 'the driver keeps showing its own choice');
  S.books.mx1.positions.push({ id: 999, symbol: 'XAUUSD', side: 'buy', volume: .1, entry: 4700, swap: 0, openCommission: 0 });
  d.E.execRemoteOps([{ kind: 'acctDel', id: 'mx1', _id: 'd2' }]);
  assert.ok(S.books.mx1, 'not with a position open');
  // a mirror's new account: asked for, shown once its book comes
  const m2 = harness({ follower: true });
  const nm = m2.E.acctCreate({ name: 'Mirror', cur: 'THB', balance: 339000 });
  await new Promise(r => setImmediate(r));
  assert.equal(m2.E.S().books, undefined, 'nothing made on the mirror');
  assert.deepEqual(m2.posted[0].order, { kind: 'acctNew', id: nm.id, no: nm.no, name: 'Mirror', cur: 'THB', balance: 339000 });
  assert.equal(m2.E.acctView(), '1');
  m2.E.S().books = { [nm.id]: { account: { balance: 339000, initialBalance: 339000, currency: 'THB' }, positions: [], pendings: [], history: [], _acc: null } };
  m2.E.S().accts = m2.E.S().accts.concat([{ ...nm }]);                    // (the frame's list comes with it)
  assert.equal(m2.E.acctView(), '1', 'a read never switches (review 2026-12-15: a getter flipped it under an open sheet)');
  assert.equal(m2.E.acctShownCheck(), true, 'the check switches, as a switch does');
  assert.equal(m2.E.acctView(), nm.id, 'shown once there');
  assert.deepEqual(m2.toasts.at(-1), ['g', `Счёт №${nm.no} создан`]);
});

test('the mirror frame carries every book; a mirror applies them through one history merge', () => {
  const d = harness(), S = d.E.S();
  const meta = d.E.acctCreate({ cur: 'ZAR', balance: 166000 }), b2 = S.books[meta.id];
  const a = d.E.openPosition('buy', .1, {}), b = d.E.openPosition('sell', .2, {});
  d.E.closePosition(a.id, 'manual');
  d.E.addPending({ type: 'buy_limit', volume: .1, price: 4600 });
  d.E.setAcctView('1', true);
  d.E.openPosition('buy', .3, {});
  const frame = plain(d.E.xcLiveFrame());
  // the legacy fields stay the first account's (a mirror that has not reloaded stays right)
  assert.deepEqual(frame.positions, plain(S.positions));
  assert.deepEqual(frame.account, plain(S.account));
  assert.deepEqual(Object.keys(frame.books), [meta.id]);
  assert.deepEqual(frame.accts, plain(S.accts));
  // a mirror that had only the first account
  const m = harness({ follower: true });
  const ms = JSON.parse(d.E.stateJSON()); delete ms.books; ms.accts = ms.accts.slice(0, 1);
  m.E.set(ms);
  m.E.xcApplyLive(frame);
  const mb = m.E.S().books[meta.id];
  assert.deepEqual(plain([mb.account, mb.positions, mb.pendings, mb.history]), plain([b2.account, b2.positions, b2.pendings, b2.history]));
  assert.deepEqual(plain(m.E.S().accts), plain(S.accts));
  assert.ok(mb._acc && Number.isFinite(mb._acc.equity), 'its figures counted');
  // a close on the driver comes as one more row on top of what the mirror has
  d.E.execRemoteOps([{ kind: 'close', id: b.id, _id: 'c' }]);
  m.E.xcApplyLive(plain(d.E.xcLiveFrame()));
  assert.deepEqual(plain(mb.history), plain(b2.history));
  assert.equal(mb.positions.length, 0);
  // a driver that has not reloaded sends no books: the mirror keeps them
  const old = plain(d.E.xcLiveFrame()); delete old.books; delete old.accts;
  m.E.xcApplyLive(old);
  assert.ok(m.E.S().books[meta.id]);
  // the account deleted on the driver: gone on the mirror too
  d.E.execRemoteOps([{ kind: 'cancelPending', id: b2.pendings[0].id, _id: 'x' }, { kind: 'acctDel', id: meta.id, _id: 'y' }]);
  m.E.xcApplyLive(plain(d.E.xcLiveFrame()));
  assert.equal(m.E.S().books, undefined);
  assert.equal(m.E.acctView(), '1');
});

test('the save carries a second book, its closed trades through the per-row cache', () => {
  const { E } = harness(), S = E.S();
  const meta = E.acctCreate({ cur: 'MYR', balance: 41500 }), b2 = S.books[meta.id];
  for (let i = 0; i < 3; i++) { const p = E.openPosition(i % 2 ? 'sell' : 'buy', .1, {}); E.closePosition(p.id, 'manual'); }
  E.openPosition('buy', .1, {});
  const json = E.stateJSON();
  assert.deepEqual(JSON.parse(json), plain(S));
  assert.ok(b2.history.every(r => E.rowCached(r)), 'each row of the second account kept as JSON');
  assert.equal(E.stateJSON(), json, 'the same text the second time');
  const back = JSON.parse(json);
  assert.equal(back.books[meta.id].history.length, 3);
  assert.equal(back.books[meta.id].account.currency, 'MYR');
  assert.ok(Array.isArray(back.positions) && Array.isArray(back.history), 'the first account where it always was');
});

test('a jump\'s summary is the shown account\'s, in its money, with every account beside it', () => {
  const { E } = harness(), S = E.S();
  E.openPosition('buy', .1, {});
  const meta = E.acctCreate({ cur: 'UAH', balance: 452400 }), b2 = S.books[meta.id];
  E.addPending({ type: 'buy_limit', volume: .1, price: 4695 });
  const before = E.simBefore();
  E.gold(4694.7, 4694.92); E.acctTick(true, true);
  const sum = E.simSummary(before);
  assert.equal(sum.acct, meta.id); assert.equal(sum.cur, 'UAH');
  assert.equal(sum.filled, 1); assert.equal(sum.open, 1);
  near(sum.bal, -b2.positions[0].openCommission);
  assert.deepEqual(plain(sum.accts.map(a => a.id)), ['1', meta.id]);
  assert.equal(sum.accts[0].filled, 0);
});

/* The first account's book is S's own fields. Outside a short list of functions nothing may read or write them directly -
   every account function takes its book (or B(), the one shown). A stray S.positions in a function that works on a
   book is the bug this catches: it reads or writes the first account whatever account it was given. */
test('INVARIANT: S.positions / S.pendings / S.history / S.account / S._acc only in the listed functions', () => {
  const ALLOWED = new Map([
    ['xcLiveFrame', 'the mirror frame\'s legacy top-level fields are the first account\'s (mirrors that have not reloaded)'],
    ['xcApplyLive', 'the same legacy fields applied on a mirror'],
    ['xcBarEdge', 'the newest closed deal of the copy the server has, the first account\'s and every other one\'s (a frame sends all after it, 2026-12-25)'],
  ]);
  const a = source.indexOf('<script'), lines = source.slice(a).split('\n');
  const field = String.raw`(?:positions|pendings|history|account|_acc)\b`;
  const direct = new RegExp(String.raw`(?<![\w$.])S\s*(?:\.\s*${field}|\[\s*["'\x60]${field}["'\x60]\s*\])`);
  const destructured = new RegExp(String.raw`\{[^{}]*\b${field}[^{}]*\}\s*=\s*S\b`);
  const hits = [];
  let fn = '(top level)', inBlock = false;
  for (let i = 0; i < lines.length; i++) {
    let ln = lines[i];
    if (inBlock) { const e = ln.indexOf('*/'); if (e < 0) continue; ln = ln.slice(e + 2); inBlock = false; }
    ln = ln.replace(/\/\*.*?\*\//g, '');
    const b = ln.indexOf('/*'); if (b >= 0 && /^\s*$/.test(ln.slice(0, b))) { inBlock = !ln.includes('*/', b); ln = ''; }
    ln = ln.replace(/(^|\s)\/\/.*$/, '');
    const m = /^(?:async\s+)?function\s*\*?\s*([\w$]+)\s*\(|^(?:const|let|var)\s+([\w$]+)\s*=/.exec(lines[i]);
    if (m) fn = m[1] || m[2];
    if ((direct.test(ln) || destructured.test(ln)) && !ALLOWED.has(fn)) hits.push(`${fn} (line ${i + 1 + source.slice(0, a).split('\n').length - 1}): ${ln.trim().slice(0, 120)}`);
  }
  assert.deepEqual(hits, [], 'the first account touched directly outside the list:\n' + hits.join('\n'));
  // …and the list is not stale: each still needs its exception
  for (const name of ALLOWED.keys()) {
    const s = source.indexOf(`function ${name}(`); assert.ok(s >= 0, name);
    const body = source.slice(s, source.indexOf('\n}\n', s));
    assert.ok(direct.test(body), `${name} still needs its place on the list`);
  }
});

/* ---------------- the 2026-12-15 review's findings (money M1-M6, books F1-F6, ui F1-F9): one regression test each ---------------- */
const tick = () => new Promise(r => setImmediate(r));
const cents = x => Math.abs(x * 100 - Math.round(x * 100)) < 1e-6;

test('review M1/F4: the first account is USD whatever its old label says - its dollars are never re-read as another money', () => {
  for (const label of ['UAH', 'EUR', 'JPY', 'RUB', '₴']) {
    const h = harness(), S = h.E.S();
    h.E.openPosition('buy', 2, {});
    h.E.recalcAccount(S);
    const before = plain(S._acc);
    // a save of a client before two accounts, with a code typed into the 2026-12-14 field
    const blob = JSON.parse(h.E.stateJSON()); blob.account.currency = label; delete blob.accts;
    const g = harness(); g.E.set(blob); g.E.migrateState();
    const S2 = g.E.S();
    assert.equal(S2.account.currency, 'USD', label); assert.equal(S2.accts[0].cur, 'USD');
    g.E.recalcAccount(S2);
    assert.deepEqual(plain(S2._acc), before, 'the same balance, margin and margin level: ' + label);
    // one that reaches it later (a frame or a save of a tab that has not reloaded) still reads dollars
    S2.account.currency = 'JPY';
    assert.equal(g.E.curOf(S2), 'USD');
    g.E.recalcAccount(S2); assert.deepEqual(plain(S2._acc), before);
    g.E.acctTick(true, true);
    assert.equal(S2.positions.length, 1, 'no stop-out'); assert.equal(S2.history.length, 0);
  }
});

test('review M2/F1: nothing for the other account is queued to a driving device that has not reloaded (it would book it on the first)', async () => {
  const d = harness(), S = d.E.S();
  const meta = d.E.acctCreate({ cur: 'UAH', balance: 452400 }); d.E.setAcctView('1', true);
  // a new driver's frame always carries books - {} with one account - so a mirror can tell an old one (no books)
  assert.deepEqual(plain(harness().E.xcLiveFrame().books), {});
  assert.ok(source.includes('XC._drvOld = !(m.live.books && typeof m.live.books === "object" && !Array.isArray(m.live.books));'), 'xcPollLive reads it from each frame');
  assert.ok(source.includes('{ op:"live", sid: XC.sid, delivery:"ack", cv: 3, live: xcLiveFrame(), '), 'and a driver of two accounts says so to the server (it hands it their orders)');
  const m = harness({ follower: true });
  m.E.set(JSON.parse(d.E.stateJSON())); m.E.acctMigrate();
  m.ctx.XC._drvOld = true;
  m.E.setAcctView(meta.id, true);
  const msg = 'Ведущее устройство не обновлено — обновите на нём страницу';
  assert.equal(m.E.openPosition('buy', 1, {}), null, 'refused, not «отправлен»');
  assert.deepEqual(plain(m.E.accountFunds('deposit', 1000000)), { ok: false, msg });
  assert.equal(m.E.acctDelete(meta.id), false);
  assert.equal(m.E.guardMirror('closeAll', {}, meta.id), 'refused');
  assert.equal(m.E.guardMirror('acctNew', { id: 'x' }), 'refused');
  await tick();
  assert.equal(m.posted.length, 0, 'nothing queued');
  assert.ok(m.toasts.filter(t => t[1] === msg).length >= 4, 'said each time');
  // the first account, and the alerts (per login), go to it as before
  m.E.setAcctView('1', true);
  assert.equal(m.E.openPosition('buy', .1, {}), false);
  m.E.guardMirror('alertAdd', { sym: 'XAUUSD', price: 5000 });
  await tick();
  assert.deepEqual(m.posted.map(b => [b.order.kind, b.acct]), [['open', '1'], ['alertAdd', '1']]);
  // a driver that sends books again: the other account is asked for as usual
  m.ctx.XC._drvOld = false; m.E.setAcctView(meta.id, true);
  assert.equal(m.E.openPosition('buy', .1, {}), false);
  await tick();
  assert.equal(m.posted.at(-1).acct, meta.id);
  assert.equal(S.positions.length + S.books[meta.id].positions.length, 0, 'the driver untouched');
});

test('review M3-M4/F3: a request goes to the account it was made for, never to the one shown when it is sent', async () => {
  const d = harness(), S = d.E.S();
  const meta = d.E.acctCreate({ cur: 'IDR', balance: 1e9 }); d.E.setAcctView('1', true);
  const m = harness({ follower: true });
  m.E.set(JSON.parse(d.E.stateJSON())); m.E.acctMigrate();
  const b2 = m.E.S().books[meta.id];
  assert.equal(m.E.acctView(), '1', 'the mirror shows the first account');
  // its book given: that account, whatever is shown
  assert.deepEqual(plain(m.E.accountFunds('deposit', 5e6, false, b2)), { ok: true, queued: true });
  assert.equal(m.E.addPending({ type: 'buy_limit', volume: .1, price: 4600 }, b2), null);
  // a market order tapped on one account fills a beat later on that one (acct), even with the other shown by then
  assert.equal(m.E.openPosition('sell', .1, { acct: meta.id }), false);
  await tick();
  assert.deepEqual(m.posted.map(b => [b.order.kind, b.acct]), [['accountFunds', meta.id], ['pending', meta.id], ['open', meta.id]]);
  // a book that is not this state's (a sheet kept it over a takeover / a full pull): refused, never booked anywhere
  const stale = JSON.parse(JSON.stringify(b2));
  assert.deepEqual(plain(m.E.accountFunds('deposit', 5e6, false, stale)), { ok: false, msg: 'Счёт не найден' });
  // an account gone between the tap and the fill: refused
  assert.equal(d.E.openPosition('buy', .1, { acct: 'gone' }), null);
  assert.deepEqual(d.toasts.at(-1), ['r', 'Счёт не найден']);
  assert.equal(S.positions.length, 0);
});

test('review M4/F3/ui-F1: a change of the account shown that this device did not make closes its sheets, as a switch does', () => {
  const closes = h => { const c = []; h.ctx.closeModal = now => { c.push(now); h.ctx.modalEl = null; }; return c; };
  // (a) a mirror's new account: shown once its book comes - through the check (a read never flips it), sheets closed
  const m = harness({ follower: true });
  const c1 = closes(m);
  const nm = m.E.acctCreate({ cur: 'UAH', balance: 452400 });
  m.ctx.modalEl = { sheet: 'deposit, USD' };
  m.E.S().books = { [nm.id]: { account: { balance: 452400, initialBalance: 452400, currency: 'UAH' }, positions: [], pendings: [], history: [], _acc: null } };
  m.E.S().accts = m.E.S().accts.concat([{ ...nm }]);
  assert.equal(m.E.acctView(), '1', 'not under the open sheet');
  assert.equal(m.E.acctShownCheck(), true);
  assert.deepEqual(c1, [true], 'the sheet closed at once');
  assert.equal(m.E.acctView(), nm.id);
  // (b) the account shown removed on another device (a frame without its book): back on the first, said, sheets closed
  m.ctx.modalEl = { sheet: 'deposit, UAH' };
  delete m.E.S().books; m.E.S().accts = m.E.S().accts.slice(0, 1);
  assert.equal(m.E.acctShownCheck(), true);
  assert.deepEqual(c1, [true, true]);
  assert.equal(m.E.acctView(), '1');
  assert.deepEqual(m.toasts.at(-1), ['o', `Счёт №${nm.no} удалён`]);
  assert.equal(m.E.acctShownCheck(), false, 'once');
  // (c) the driver showing the account a mirror deletes: closed with the queued order, not left to a render
  const d = harness(), S = d.E.S();
  const c2 = closes(d);
  const meta = d.E.acctCreate({ cur: 'JPY', balance: 1.6e6 });
  S.ui.tab = 'deal'; S.ui.deal = '1:2';
  d.ctx.modalEl = { sheet: 'ticket' };
  d.E.execRemoteOps([{ kind: 'acctDel', id: meta.id, _id: 'd1' }]);
  assert.deepEqual(c2, [true]);
  assert.equal(d.E.acctView(), '1'); assert.equal(S.ui.tab, 'history'); assert.equal(S.ui.deal, null);
  assert.equal(d.toasts.filter(t => t[1] === `Счёт №${meta.no} удалён`).length, 1, 'said once');
  // another user on this device: no «удалён» for the other's account
  const h = harness({ uid: 'u-a' }); h.E.acctCreate({ cur: 'GBP', balance: 100 }); h.E.acctShownCheck();
  h.ctx.XC.uid = 'u-b'; h.toasts.length = 0;
  assert.equal(h.E.acctShownCheck(), false); assert.equal(h.toasts.length, 0);
});

test('review M5/ui-F7: the initial balance is checked as it is stored (cents) - no account of 0.00', () => {
  const { E } = harness();
  for (const b of [0.001, 0.004, 0.0049]) assert.match(E.acctNewError({ cur: 'USD', balance: b }), /^Начальный баланс/, String(b));
  assert.equal(E.acctCreate({ cur: 'USD', balance: 0.004 }), null);
  assert.equal(E.acctList().length, 1);
  assert.equal(E.acctNewError({ cur: 'USD', balance: 0.005 }), null, 'a sum that is a cent once rounded');
  assert.equal(E.acctNewError({ cur: 'USD', balance: 1e12 }), null);
  assert.match(E.acctNewError({ cur: 'USD', balance: 1e12 + 0.01 }), /^Начальный баланс/);
});

test('review M6: every account is booked in its cents - the rows add up to the balance (dollars too since 2026-12-24)', () => {
  for (const cur of ['UAH', 'EUR', 'JPY', 'IDR', 'USD']) {
    const { E } = harness(), S = E.S();
    const meta = E.acctCreate({ cur, balance: 1e9 }), b2 = S.books[meta.id];
    S.trading.commissionType = 'usd_per_million'; S.trading.commission = 31.7;        // (a commission of odd fractions)
    const bal0 = b2.account.balance;
    const p = E.openPosition('buy', 1.37, { tp1: { pips: 300, volume: .5 } });
    const q = E.openPosition('sell', .73, {});
    E.addPending({ type: 'buy_limit', volume: .41, price: 4699.37 });
    E.gold(4699.11, 4699.33); E.acctTick(true, true);                                // the limit fills
    S.lastSimDay = '2026-10-20'; S.simClock = Date.UTC(2026, 9, 21); E.checkRollover(); // a night's swaps (Wednesday's triple)
    E.gold(4703.27, 4703.49); E.acctTick(true, true);                                // TP1: half of p
    E.closeAllTrading(false, b2);
    for (const r of b2.history) for (const k of ['gross', 'commission', 'swap', 'net']) assert.ok(cents(r[k]), `${cur} ${k} ${r[k]}`);
    for (const r of b2.history) near(r.net, r.gross + r.swap - r.commission, 1e-12);
    assert.ok(cents(b2.account.balance), `${cur} balance ${b2.account.balance}`);
    near(b2.account.balance, bal0 + b2.history.reduce((t, r) => t + r.net, 0), 1e-12);
    assert.equal(b2.history.length, 4);
  }
  // the first account, always dollars: the same
  const { E } = harness(), S = E.S();
  S.trading.commissionType = 'usd_per_million'; S.trading.commission = 31.7;
  const p = E.openPosition('buy', 1.37, {});
  const oc = E.commissionFor(1.37, p.entry, 'XAUUSD');
  const c2 = x => Math.round(x * 100) / 100; near(p.openCommission, c2(oc), 1e-12); near(S.account.balance, 10000 - c2(oc), 1e-12);
  E.gold(4703.27, 4703.49);
  const g = E.grossPL(p), cc = E.commissionFor(1.37, 4703.27, 'XAUUSD'), b = S.account.balance;
  E.closePosition(p.id, 'manual');
  near(S.account.balance, c2(b + c2(g) - c2(cc)), 1e-9);
  const w = [c2(g), c2(c2(oc) + c2(cc)), c2(c2(g) - c2(oc) - c2(cc))]; [S.history[0].gross, S.history[0].commission, S.history[0].net].forEach((x, i) => near(x, w[i], 1e-9));
});

test('review F6: a mirror\'s request refused on the driving device is said on the mirror (and its new account is not waited for)', () => {
  const d = harness(), S = d.E.S();
  const real = d.ctx.toast; d.ctx.toast = (k, m) => { real(k, m); d.ctx.remoteRefused(k, m); };   // (the page's toast() does this)
  d.E.acctCreate({ cur: 'EUR', balance: 1000 });
  d.E.execRemoteOps([
    { kind: 'acctNew', id: 'mx1', no: '7654321', name: 'X', cur: 'UAH', balance: 1e6, _id: 'n1', _from: 'device-mirror' },   // a third: refused
    { kind: 'accountFunds', action: 'withdraw', amount: 1e9, _acct: '1', _id: 'w1', _from: 'device-mirror' },               // more than is free
    { kind: 'open', side: 'buy', volume: .1, _acct: 'gone', _id: 'o1', _from: 'device-other' },                             // its account gone
    { kind: 'open', side: 'buy', volume: .1, _id: 'o2', _from: 'device-mirror' },                                           // runs: nothing to say
  ]);
  const rej = plain(d.E.xcLiveFrame().rej);
  assert.deepEqual(rej.map(r => [r.id, r.from, r.kind, r.acct]), [['n1', 'device-mirror', 'acctNew', 'mx1'], ['w1', 'device-mirror', 'accountFunds', '1'], ['o1', 'device-other', 'open', 'gone']]);
  assert.equal(rej[0].msg, 'Можно не больше двух счетов'); assert.match(rej[1].msg, /Доступно для снятия/); assert.equal(rej[2].msg, 'Счёт не найден');
  assert.equal(S.positions.length, 1);
  // the mirror: its own two said once each, the other device's not; its new account no longer waited for
  const m = harness({ follower: true, uid: 'mirror' });
  m.ctx.XC.sid = 'device-mirror';
  m.E.acctViewRead().pend = { id: 'mx1', until: Date.now() + 60000 };
  m.E.remoteRejShow(rej); m.E.remoteRejShow(rej);
  assert.deepEqual(m.toasts.filter(t => t[0] === 'r').map(t => t[1]), [rej[0].msg, rej[1].msg]);
  assert.equal(m.E.acctViewRead().pend, null);
  // kept a short while only
  for (const r of d.E.remoteRejFrame()) r.at -= 31000;                  // (30 s on)
  assert.equal(d.E.remoteRejFrame().length, 0);
});

/* ---------------- the server: the account beside an order is kept on the queued op as _acct ---------------- */
const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'xaucore-acct-'));
process.env.TURSO_DATABASE_URL = 'file:' + path.join(temp, 'test.db').replaceAll('\\', '/').replaceAll('#', '%23');
delete process.env.TURSO_AUTH_TOKEN;
const { db, ensureSchema } = await import('../api/_lib/db.js');
const { hashPw, newSalt } = await import('../api/_lib/auth.js');
const { default: state } = await import('../api/state.js');
await ensureSchema();
after(async () => { db.close(); await fsp.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });
async function call(handler, method, body, query = {}) {
  const result = { status: 0, body: null };
  const res = { setHeader() {}, status(code) { result.status = code; return this; }, json(b) { result.body = b; return this; } };
  await handler({ method, body, query, headers: { authorization: 'Bearer acct-token' } }, res);
  return result;
}
test('api/state keeps the account an order is for beside it as _acct, never from inside the order', async () => {
  await db.batch(['DELETE FROM states', 'DELETE FROM sessions', 'DELETE FROM users'], 'write');
  const salt = newSalt();
  await db.execute({ sql: 'INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)', args: ['acct-user', 'acct@example.test', hashPw('pw-123456', salt), salt, Date.now()] });
  await db.execute({ sql: 'INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)', args: ['acct-token', 'acct-user', Date.now(), Date.now() + 600000] });
  assert.equal((await call(state, 'POST', { op: 'claim', sid: 'lead' })).status, 200);
  for (const body of [
    { op: 'order', sid: 'm', acct: 'a1b2c3', order: { kind: 'open', side: 'buy', volume: .1 } },
    { op: 'order', sid: 'm', order: { kind: 'open', side: 'sell', volume: .1 } },                       // an older client
    { op: 'order', sid: 'm', acct: 'bad acct!', order: { kind: 'close', id: 4, _acct: 'forged' } },
  ]) assert.equal((await call(state, 'POST', body)).status, 200);
  const ops = (await call(state, 'POST', { op: 'live', delivery: 'ack', cv: 2, sid: 'lead' })).body.ops;
  assert.equal(ops.length, 3);
  assert.equal(ops[0]._acct, 'a1b2c3');
  assert.deepEqual([ops[0].kind, ops[0].side, ops[0].volume], ['open', 'buy', .1]);
  assert.ok(!('_acct' in ops[1]), 'none from an older client');
  assert.ok(!('_acct' in ops[2]), 'an invalid one dropped, and one inside the order never taken');
});

// review 2026-12-15 (M2/F1): a driving client that has not reloaded (no cv) runs every order on the first account - the
// orders for another one, and acctNew / acctDel, are never handed to it; they wait for a client of two accounts
test('api/state hands the orders for a second account only to a driving client that knows accounts', async () => {
  await db.batch(['DELETE FROM states'], 'write');
  assert.equal((await call(state, 'POST', { op: 'claim', sid: 'old' })).status, 200);
  for (const body of [
    { op: 'order', sid: 'm', acct: 'a1', order: { kind: 'accountFunds', action: 'deposit', amount: 1e6 } },
    { op: 'order', sid: 'm', acct: '1', order: { kind: 'open', side: 'buy', volume: .1 } },
    { op: 'order', sid: 'm', acct: 'a1', order: { kind: 'alertAdd', sym: 'XAUUSD', price: 5000 } },   // (the login's own)
    { op: 'order', sid: 'm', acct: '1', order: { kind: 'acctNew', id: 'a2', cur: 'UAH', balance: 1e6 } },
    { op: 'order', sid: 'm', order: { kind: 'close', id: 7 } },
  ]) assert.equal((await call(state, 'POST', body)).status, 200);
  const kinds = r => r.body.ops.map(o => o.kind + (o._acct ? '@' + o._acct : ''));
  // an old driver (ack): the first account's orders and the alert only, the rest kept
  assert.deepEqual(kinds(await call(state, 'POST', { op: 'live', delivery: 'ack', sid: 'old' })), ['open@1', 'alertAdd@a1', 'close']);
  // an even older one that drains on read: what it is not handed stays queued
  assert.deepEqual(kinds(await call(state, 'POST', { op: 'live', sid: 'old' })), ['open@1', 'alertAdd@a1', 'close']);
  assert.equal((await call(state, 'POST', { op: 'claim', sid: 'new', force: true })).status, 200);
  assert.deepEqual(kinds(await call(state, 'POST', { op: 'live', delivery: 'ack', cv: 2, sid: 'new' })), ['accountFunds@a1', 'acctNew@1']);
});
