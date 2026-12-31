// Trading fixes of 2026-12-14 (audit ids trading-1/2/3/5/6/7/9, interaction-3, ui-4, backend-7, static-3, static-5): the
// engine core of public/index.html with the trading screens around it, run in a vm with a stub screen, a fixed clock
// (no market seeded from today's date) and no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const core = section('const LS_LEGACY =', '/* =========================================================================\n   UI');
const screens = [
  section('function accountFunds(action, amount){', 'function screenMarketsList(){'),
  section('function closeAllNet(){', '/* ---------- ORDERS'),
  section('function confirmMarket(side){', '/* ---------- «Разместить ордер»'),
  section('/* ---------- position detail ---------- */', '/* ---------- news modal'),
  section('function num(id, def){', 'function saveSettingsFromForm(silent){'),
].join('\n');
const closeAllAct = section('  act("closeall", ()=>{', '  act("gotoconsole"');
const T0 = Date.UTC(2026, 11, 2, 14, 37);                            // a Wednesday afternoon
const SATURDAY = Date.UTC(2026, 11, 5, 12);
const near = (x, y, e = 1e-6) => assert.ok(Math.abs(x - y) <= e, `${x} ≈ ${y}`);
const turn = () => new Promise(resolve => setImmediate(resolve));
const plain = v => JSON.parse(JSON.stringify(v));
const fill = (s, v) => String(s).replace(/\{(\d+)\}/g, (_, n) => v[n]);

function harness({ follower = false, L = (m, ...v) => fill(m, v) } = {}) {
  let seed = 0x2468ace1, closed = 0, confirm = null;
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const toasts = [], posted = [], fields = {}, buttons = [];
  const el = id => fields[id] || (fields[id] = { id, value: '', textContent: '', style: {}, addEventListener() {}, focus() {}, select() {}, click() { if (this.onclick) this.onclick(); } });
  const ctx = {
    Math: math, console, window: {}, location: { hostname: 'localhost' }, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower, sid: 'phone' }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, getElementById: el }, L, LP: (n, f) => String(f).split('|')[0],
    LANG: 'ru', DUR_U: { ru: ['д', 'ч', 'м', 'с'] },
    toast: (c, m) => toasts.push([c, m]), ordTypeName: v => v, render() {}, xcPushState() {},
    closeModal: () => { closed++; ctx.modalEl = null; },
    // a sheet: its buttons with a data-<key>="…" can be found and clicked
    openSheet: html => {
      buttons.length = 0;
      ctx.modalEl = { _live: null, querySelectorAll: sel => {
        const m = /^\[data-([a-z]+)\]$/.exec(sel); if (!m) return [];
        return [...html.matchAll(new RegExp(`data-${m[1]}="([^"]*)"`, 'g'))].map(x => { const b = { dataset: { [m[1]]: x[1] } }; buttons.push(b); return b; });
      } };
    },
    confirmSheet: (o, yes) => { confirm = { o, yes }; }, sheetArmed: () => true, setTxt: (id, v) => { el(id).textContent = String(v); },
    xcSession: () => ({}), xcSessionCurrent: () => true,
    xcApi: (method, url, body) => { posted.push(plain(body)); return Promise.resolve({ queued: true }); },
    fetch() { throw new Error('no network in these tests'); },
  };
  vm.createContext(ctx);
  vm.runInContext(core + screens + `
    save = () => {}; saveNow = () => {};
    const _acts = {};
    { const act = (k, fn) => { _acts[k] = fn; }, root = null;
${closeAllAct}    }
    globalThis.E = {
      init(){
        const real = Date.now; Date.now = () => ${T0};
        try{ S = DEFAULTS(); seedMarket(); } finally { Date.now = real; }
        S.trading.slippageOn = false; S.market.forceOpen = true; delete S.genTo;
        S.simClock = ${T0}; insTick();
        S.price.bid = 4700; S.price.ask = 4700.22; S.price.mid = 4700.11; S.price.spread = .22;
        recalcAccount(); return S;
      },
      S: () => S, stub: (k, f) => { globalThis[k] = f; },
      parseNumInput, fmt, pxfmt, validateLot, quoteOf, instrumentClosed, recalcAccount, posMetrics, guardMirror, execRemoteOps,
      openPosition, closePosition, addPending, modifyPending, processPendings, processPositionSLTP, checkStopOut,
      confirmMarket, openOrderModify, openPosDetail, acctFundsModal, num, closeAllTap: () => _acts.closeall() };`, ctx);
  ctx.E.init();
  return { E: ctx.E, ctx, toasts, posted, fields: new Proxy(fields, { get: (_, id) => el(id) }), buttons, closed: () => closed, confirm: () => confirm };
}
function setQuote(E, sym, bid, ask) {
  const q = E.quoteOf(sym); q.bid = bid; q.ask = ask; q.mid = (bid + ask) / 2; q.spread = ask - bid;
}

test('a decimal comma is a decimal point: lots, amounts and prices on their own instrument (trading-2, interaction-3)', () => {
  const { E } = harness(), p = E.parseNumInput;
  for (const [s, v] of [['0,5', .5], ['2,5', 2.5], ['0.50', .5], [' 1,25 ', 1.25], ['30', 30]]) assert.equal(p(s, 'lot'), v, `lot ${s}`);
  for (const [s, v] of [['3,5', 3.5], ['0,8', .8], ['0,950', .95], ['1500,50', 1500.5], ['10,000.00', 10000], ['1,000', 1000], ['9,994.43', 9994.43],
    ['1.234,56', 1234.56], ['10 000,5', 10000.5], ['-3,5', -3.5], ['1,234,567', 1234567], ['', NaN]]) assert.equal(p(s, 'money'), v, `money ${s}`);
  setQuote(E, 'EURUSD', 1.0958, 1.09586); setQuote(E, 'BOOM1000', 14885.3322, 14887.0507);
  for (const [s, sym, v] of [['1,0950', 'EURUSD', 1.095], ['1,100', 'EURUSD', 1.1], ['4,700', 'XAUUSD', 4700], ['4700,5', 'XAUUSD', 4700.5],
    ['4,700.22', 'XAUUSD', 4700.22], ['4.700,22', 'XAUUSD', 4700.22], ['14,886', 'BOOM1000', 14886], ['14886,3322', 'BOOM1000', 14886.3322]])
    assert.equal(p(s, 'price', sym), v, `${sym} ${s}`);
  // what the app writes into a field itself (fmt, en-US) reads back exactly
  for (const x of [0.01, 0.2, 0.5, 1, 12.34, 30]) assert.equal(p(E.fmt(x, 2), 'lot'), x);
  for (const x of [0, 9994.42, 10000, 1234567.89]) assert.equal(p(E.fmt(x, 2), 'money'), x);
  for (const [x, sym] of [[4700.22, 'XAUUSD'], [1.10056, 'EURUSD'], [14885.3322, 'BOOM1000']]) assert.equal(p(E.pxfmt(x, sym), 'price', sym), x);
  assert.equal(E.validateLot(p('0,5', 'lot'), 'XAUUSD'), null);
  // the settings fields: «3,5» commission is 3.5, not 35
  const h = harness();
  h.fields.set_comm = { value: '3,5' }; h.fields.set_inoise = { value: '0,8' }; h.fields.set_bal = { value: '25,000.00' };
  assert.equal(h.E.num('set_comm', 0), 3.5); assert.equal(h.E.num('set_inoise', 0), .8); assert.equal(h.E.num('set_bal', 0), 25000);
});

test('no input reader deletes its commas any more (trading-2, interaction-3)', () => {
  assert.equal(/replace\(\/\[\\s,\]\/g/.test(source), false, 'a field still reads «0,5» as 5');
});

test('modify order is checked like a new order on its own quote, and a refused edit keeps the order (trading-1)', () => {
  const { E, toasts } = harness(), S = E.S();
  const o = E.addPending({ type: 'buy_limit', volume: 1, price: 4650 });
  assert.equal(E.modifyPending(o.id, 47000, null, null), false, 'one zero too many');
  assert.equal(o.price, 4650);
  assert.match(toasts.at(-1)[1], /ниже текущей цены покупки \(4700\.22\)/);
  E.processPendings();
  assert.equal(S.pendings.length, 1); assert.equal(S.positions.length, 0);
  assert.equal(E.modifyPending(o.id, 4660, 4670, null), false, 'a buy limit\'s SL above its entry');
  assert.equal(E.modifyPending(o.id, 4660, null, 4655), false, 'its TP below the entry');
  assert.deepEqual([o.price, o.sl, o.tp], [4650, null, null]);
  assert.equal(E.modifyPending(o.id, 4660.004, 4640, 4690), true);
  assert.deepEqual([o.price, o.sl, o.tp], [4660, 4640, 4690]);
  const sl = E.addPending({ type: 'sell_limit', volume: 1, price: 4750 });
  const bs = E.addPending({ type: 'buy_stop', volume: 1, price: 4750 });
  const ss = E.addPending({ type: 'sell_stop', volume: 1, price: 4650 });
  const bsl = E.addPending({ type: 'buy_stop_limit', volume: 1, price: 4750, lim: 10 });
  assert.equal(E.modifyPending(sl.id, 4690, null, null), false, 'a sell limit below the sell price');
  assert.equal(E.modifyPending(bs.id, 4690, null, null), false, 'a buy stop below the buy price');
  assert.equal(E.modifyPending(ss.id, 4710, null, null), false, 'a sell stop above the sell price');
  assert.equal(E.modifyPending(bsl.id, 4700, null, null), false, 'a buy stop-limit below the buy price');
  assert.equal(E.modifyPending(sl.id, 4760, 4770, 4720), true);
  assert.deepEqual(plain(S.pendings.map(x => x.price)), [4660, 4760, 4750, 4650, 4750]);
  // a stop watching the other side may sit past the buy price already: it keeps its price and takes a new SL
  const opp = E.addPending({ type: 'buy_stop', volume: 1, price: 4700.1, trig: 'opp' });
  assert.equal(E.modifyPending(opp.id, 4700.1, 4690, null), true); assert.equal(opp.sl, 4690);
  E.processPendings();
  assert.equal(S.positions.length, 0, 'nothing filled on the way');
});

test('an edit is checked on a mirror before it is sent, and a take profit stays beyond take profit 1 (trading-1)', async () => {
  const m = harness({ follower: true }), S = m.E.S();
  m.ctx.XC.follower = false;
  const o = m.E.addPending({ type: 'buy_limit', volume: 1, price: 4650, tp1: { price: 4680, volume: .5 } });
  m.ctx.XC.follower = true;
  m.toasts.length = 0;
  assert.equal(m.E.modifyPending(o.id, 47000, null, null), false);
  assert.match(m.toasts.at(-1)[1], /ниже текущей цены покупки/);
  assert.equal(m.E.modifyPending(o.id, 4650, null, 4670), false, 'a TP short of TP1');
  assert.equal(m.toasts.at(-1)[1], 'Тейк-профит 2 должен быть дальше тейк-профита 1');
  assert.equal(m.E.modifyPending(o.id, 4690, null, null), false, 'the entry moved past TP1');
  assert.equal(m.posted.length, 0, 'nothing refused is sent');
  assert.equal(m.E.modifyPending(o.id, 4655, 4640, 4700), true);
  assert.deepEqual(m.posted.map(b => b.order), [{ kind: 'modifyPending', id: o.id, price: 4655, sl: 4640, tp: 4700 }]);
  assert.deepEqual([o.price, o.sl, o.tp], [4650, null, null], 'the driving device changes it');
  await turn();
  assert.deepEqual(m.toasts.at(-1), ['', 'Ордер отправлен — исполняется']);
  assert.equal(S.pendings.length, 1);
});

test('the Modify sheet reads a decimal comma and stays open when the edit is refused (trading-1, trading-2)', () => {
  const h = harness(), { E, fields } = h;
  setQuote(E, 'EURUSD', 1.0958, 1.09586);
  const o = E.addPending({ sym: 'EURUSD', type: 'buy_limit', volume: 1, price: 1.09 });
  E.openOrderModify(o.id);
  fields['mo-px'].value = '1,0950'; fields['mo-sl'].value = '1,0900'; fields['mo-tp'].value = '';
  fields['mo-go'].onclick();
  assert.deepEqual([o.price, o.sl, o.tp], [1.095, 1.09, null]); assert.equal(h.closed(), 1);
  E.openOrderModify(o.id);
  fields['mo-px'].value = '1,1960';                                  // above the buy price (and 10960 before)
  fields['mo-go'].onclick();
  assert.equal(o.price, 1.095); assert.equal(h.closed(), 1, 'the sheet stays to correct it');
});

test('a limit crossed by a gap fills at the market, never at its own worse price (trading-1)', () => {
  const { E } = harness(), S = E.S();
  E.addPending({ type: 'buy_limit', volume: 1, price: 4690 });
  E.addPending({ type: 'sell_limit', volume: 1, price: 4710 });
  setQuote(E, 'XAUUSD', 4670, 4670.22); E.processPendings();
  assert.equal(S.positions.length, 1); near(S.positions[0].entry, 4670.22);
  near(E.posMetrics(S.positions[0]).gross, -22);                      // the spread, not -$2 000
  setQuote(E, 'XAUUSD', 4730, 4730.22); E.processPendings();
  assert.equal(S.positions.length, 2); near(S.positions[1].entry, 4730);
  assert.equal(S.pendings.length, 0);
});

test('a stop loss inside the spread is refused by openPosition and by the confirm sheet (trading-6)', () => {
  const h = harness(), { E, toasts, fields } = h, S = E.S();
  setQuote(E, 'XAUUSD', 4700, 4701.5);                                // a release: a $1.50 spread
  assert.equal(E.openPosition('buy', .1, { sl: 4700.8 }), null);
  assert.match(toasts.at(-1)[1], /ниже текущей цены продажи \(4700\.00\)/);
  assert.equal(E.openPosition('sell', .1, { sl: 4700.8 }), null);
  assert.match(toasts.at(-1)[1], /выше текущей цены покупки \(4701\.50\)/);
  assert.equal(S.positions.length, 0);
  S.ui.lot = .1;
  E.confirmMarket('buy');
  fields['ck-sl'].value = '4700,8'; fields['ck-tp'].value = '';
  fields['ck-go'].onclick();
  assert.equal(S.positions.length, 0); assert.equal(h.closed(), 0);
  assert.equal(toasts.at(-1)[1], 'Стоп-лосс должен быть ниже текущей цены продажи (4700.00)');
  fields['ck-sl'].value = '4699,5';
  fields['ck-go'].onclick();
  assert.equal(S.positions.length, 1); near(S.positions[0].sl, 4699.5); assert.equal(h.closed(), 1);
  E.processPositionSLTP();
  assert.equal(S.positions.length, 1, 'still open on the next tick');
});

test('the position sheet reads a decimal comma in its SL / TP (trading-2)', () => {
  const { E, fields } = harness(), S = E.S();
  setQuote(E, 'EURUSD', 1.1, 1.10006);
  const p = E.openPosition('sell', 1, { sym: 'EURUSD' });
  E.openPosDetail(p.id);
  fields['pd-sl'].value = '1,1100'; fields['pd-tp'].value = '1,0900';
  fields['pd-mod'].onclick();
  near(p.sl, 1.11); near(p.tp, 1.09);
  assert.ok(S.positions.includes(p));
});

test('on a mirror «Изменить SL/TP» is checked before it is sent, and the sheet closes once it is queued (review 2026-12-14)', async () => {
  const h = harness({ follower: true }), { E, fields, posted, toasts } = h;
  h.ctx.XC.follower = false;
  const p = E.openPosition('buy', 1, { sym: 'XAUUSD' });
  h.ctx.XC.follower = true;
  E.openPosDetail(p.id);
  fields['pd-sl'].value = '4705'; fields['pd-tp'].value = '';                 // above the sell price: refused on the spot
  fields['pd-mod'].onclick();
  assert.equal(posted.length, 0, 'nothing refused is sent');
  assert.match(toasts.at(-1)[1], /SL для BUY должен быть ниже текущей цены/);
  assert.equal(h.closed(), 0, 'the sheet stays open with what was typed');
  fields['pd-sl'].value = '4690,5'; fields['pd-tp'].value = '4720';
  fields['pd-mod'].onclick();
  assert.deepEqual(posted.map(b => b.order), [{ kind: 'modify', id: p.id, sl: 4690.5, tp: 4720 }]);
  assert.equal(h.closed(), 1, 'closed: no second tap with emptied fields');
  assert.deepEqual([p.sl, p.tp], [null, null], 'the driving device changes it');
  await turn();
  assert.deepEqual(toasts.at(-1), ['', 'Ордер отправлен — исполняется']);
});

test('the ticket\'s pips are the instrument\'s pips: EURUSD 0.0001, gold 0.01 as before (2026-12-14)', () => {
  const { E } = harness();
  setQuote(E, 'EURUSD', 1.1, 1.10006);
  const p = E.openPosition('buy', 1, { sym: 'EURUSD', slPips: 20, tpPips: 30 });
  near(p.sl, 1.10006 - 0.002, 1e-9); near(p.tp, 1.10006 + 0.003, 1e-9);
  const g = E.openPosition('buy', 0.01, { sym: 'XAUUSD', slPips: 100 });
  near(g.sl, 4700.22 - 1, 1e-9);
});

test('on a mirror the confirm sheet closes once the order is queued (trading-5)', async () => {
  const h = harness({ follower: true }), { E, fields, posted, toasts } = h, S = E.S();
  S.ui.lot = .1;
  E.confirmMarket('sell');
  fields['ck-sl'].value = ''; fields['ck-tp'].value = '';
  fields['ck-go'].onclick();
  assert.equal(h.closed(), 1, 'no second tap, no second order');
  assert.equal(posted.length, 1); assert.equal(posted[0].order.kind, 'open'); assert.equal(posted[0].order.side, 'sell');
  assert.equal(S.positions.length, 0, 'the driving device fills it');
  await turn();
  assert.deepEqual(toasts.at(-1), ['', 'Ордер отправлен — исполняется']);
});

test('a manual close waits for its market; SL, TP and the stop-out still close (trading-9)', () => {
  const { E, toasts } = harness(), S = E.S();
  const g = E.openPosition('buy', .1, {}), b = E.openPosition('buy', .2, { sym: 'BOOM1000' });
  S.market.forceOpen = false; S.simClock = SATURDAY;
  assert.equal(E.instrumentClosed('XAUUSD'), true);
  E.closePosition(g.id, 'manual');
  assert.ok(S.positions.includes(g)); assert.deepEqual(toasts.at(-1), ['r', 'Рынок закрыт — исполнение недоступно']);
  E.closePosition(g.id, 'Закрыто всё');
  E.execRemoteOps([{ kind: 'close', id: g.id }]);
  assert.ok(S.positions.includes(g), 'neither «close all» nor a mirror\'s close');
  assert.equal(S.history.length, 0);
  E.closePosition(b.id, 'manual');
  assert.ok(!S.positions.includes(b), 'Boom trades at the weekend');
  E.closePosition(g.id, 'Stop Out');
  assert.ok(!S.positions.includes(g), 'the engine\'s own close is not held');
});

test('the close toast names its reason in the UI\'s language, never «(manual)» (trading-7, static-3)', () => {
  const { E, toasts } = harness({ L: (m, ...v) => `‹${fill(m, v)}›` }), S = E.S();
  const a = E.openPosition('buy', .1, {}), b = E.openPosition('buy', .1, {}), c = E.openPosition('buy', .1, {});
  E.closePosition(a.id, 'manual');
  assert.match(toasts.at(-1)[1], /\(‹вручную›\)$/);
  E.closePosition(b.id, 'Stop Out');
  assert.match(toasts.at(-1)[1], /\(‹Стоп-аут›\)$/);
  // «Закрыть все» says one line for all of them (2026-12-24: fifty positions, fifty toasts over each other)
  const said = toasts.length; E.closePosition(c.id, 'Закрыто всё');
  assert.equal(toasts.length, said, 'nothing of its own');
  assert.ok(!toasts.some(([, m]) => /manual|Stop Out/.test(m)));
  assert.equal(S.history[0].reason, 'Закрыто всё'); assert.equal(S.history[2].reason, 'manual');   // the stored reason is unchanged
  for (const k of ['вручную', 'Стоп-аут', 'Закрыто всё']) assert.ok(source.includes(`\n"${k}":[`), `I18N has «${k}»`);
});

test('margin call and stop-out toasts say the margin level in the UI\'s language (static-5)', () => {
  const { E, toasts } = harness({ L: (m, ...v) => `‹${fill(m, v)}›` }), S = E.S();
  S.account.balance = 100; S.trading.marginCallLevel = 100; S.trading.stopOutLevel = 50;
  E.openPosition('buy', .1, {});
  setQuote(E, 'XAUUSD', 4692, 4692.22); E.checkStopOut();
  assert.match(toasts.at(-1)[1], /^⚠ MARGIN CALL — ‹Уровень маржи› \d+\.\d%$/);
  setQuote(E, 'XAUUSD', 4688, 4688.22); E.checkStopOut();
  assert.equal(S.positions.length, 0);
  assert.ok(toasts.some(([, m]) => /^‹🛑 STOP OUT — закрыта позиция #\d+› \(‹Уровень маржи› -?\d+\.\d%\)$/.test(m)));
  assert.ok(!toasts.some(([, m]) => m.includes('Margin Level')));
});

test('«Закрыть все» on a mirror asks first, then queues one closeAll that the driver runs (backend-7, trading-3)', async () => {
  const m = harness({ follower: true }), S = m.E.S();
  m.E.closeAllTap();
  assert.equal(m.confirm(), null, 'no positions: nothing to ask'); assert.equal(m.posted.length, 0);
  m.ctx.XC.follower = false;
  m.E.openPosition('buy', .1, {}); m.E.openPosition('sell', 1, { sym: 'EURUSD' });
  m.ctx.XC.follower = true;
  m.E.closeAllTap();
  assert.equal(m.posted.length, 0, 'nothing is sent before the answer');
  assert.ok(m.confirm(), 'the same confirm sheet');
  m.confirm().yes();
  assert.deepEqual(m.posted.map(b => b.order), [{ kind: 'closeAll' }]);
  assert.equal(S.positions.length, 2, 'the mirror changes nothing itself');
  await turn();
  assert.deepEqual(m.toasts.at(-1), ['', 'Ордер отправлен — исполняется']);
  // the driving device
  const d = harness(), D = d.E.S();
  d.E.openPosition('buy', .1, {}); d.E.openPosition('sell', 1, { sym: 'EURUSD' });
  d.E.execRemoteOps([{ kind: 'closeAll', _id: 'c1' }]);
  d.E.execRemoteOps([{ kind: 'closeAll', _id: 'c1' }]);                // a replayed batch closes nothing twice
  assert.equal(D.positions.length, 0); assert.equal(D.history.length, 2);
  assert.ok(D.history.every(r => r.reason === 'Закрыто всё'));
  // and with the market shut, the sheet does not offer what cannot be done
  const w = harness(), W = w.E.S();
  w.E.openPosition('buy', .1, {});
  W.market.forceOpen = false; W.simClock = SATURDAY;
  w.E.closeAllTap();
  assert.equal(w.confirm(), null); assert.deepEqual(w.toasts.at(-1), ['r', 'Рынок закрыт — исполнение недоступно']);
});

test('«Закрыть все» at the weekend closes what trades and says once what waits for its market (trading-9)', () => {
  const h = harness(), S = h.E.S();
  const g1 = h.E.openPosition('buy', .1, {}), g2 = h.E.openPosition('sell', .2, {}), b = h.E.openPosition('buy', .4, { sym: 'BOOM1000' });
  S.market.forceOpen = false; S.simClock = SATURDAY;
  h.toasts.length = 0;
  h.E.closeAllTap();
  assert.equal(h.confirm().o.title, 'Закрыть 1 позицию?', 'the sheet counts only Boom');
  assert.match(h.confirm().o.text.replace(/<[^>]*>/g, ''), /Суммарный объём 0\.40 /);
  h.confirm().yes();
  assert.deepEqual(plain(S.positions.map(p => p.id)), [g1.id, g2.id]);
  assert.equal(S.history.length, 1); assert.equal(S.history[0].id, b.id);
  assert.deepEqual(plain(h.toasts.filter(([, t]) => t.startsWith('Рынок закрыт'))), [['r', 'Рынок закрыт — исполнение недоступно']], 'once, not per position');
  // a mirror's request at the weekend, on the driving device: the same
  const d = harness(), D = d.E.S();
  d.E.openPosition('buy', .1, {}); d.E.openPosition('buy', .4, { sym: 'BOOM1000' });
  D.market.forceOpen = false; D.simClock = SATURDAY;
  d.toasts.length = 0;
  d.E.execRemoteOps([{ kind: 'closeAll', _id: 'w1' }]);
  assert.equal(D.positions.length, 1); assert.equal(D.positions[0].symbol, 'XAUUSD');
  assert.equal(d.toasts.filter(([, t]) => t.startsWith('Рынок закрыт')).length, 1);
});

test('a mirror\'s price alerts are requests the driver runs (shared contract)', async () => {
  const m = harness({ follower: true });
  assert.equal(m.E.guardMirror('alertAdd', { sym: 'XAUUSD', price: 4710 }), true);
  assert.equal(m.E.guardMirror('alertDel', { id: 7 }), true);
  await turn();
  assert.deepEqual(m.posted.map(b => b.order), [{ kind: 'alertAdd', sym: 'XAUUSD', price: 4710 }, { kind: 'alertDel', id: 7 }]);
  assert.deepEqual(m.toasts, [['', 'Запрос отправлен — исполняется'], ['', 'Запрос отправлен — исполняется']]);
  const d = harness(), calls = [];
  d.E.stub('alertAdd', (sym, price) => calls.push(['add', sym, price]));
  d.E.stub('alertDel', id => calls.push(['del', id]));
  d.E.execRemoteOps([{ kind: 'alertAdd', sym: 'EURUSD', price: 1.101, _id: 'a1' }, { kind: 'alertDel', id: 7, _id: 'a2' }]);
  assert.deepEqual(calls, [['add', 'EURUSD', 1.101], ['del', 7]]);
  assert.deepEqual(plain(d.E.S().appliedOps).slice(-2), ['a1', 'a2']);
});

test('«Снять средства» → «Всё» fills the cent at or under what is free, and it is accepted (ui-4)', () => {
  for (const [bal, lot] of [[9994.42812, 0], [9994.43, 0], [9994.425, 0], [10000, 0], [9994.4299999, 0], [10000, .02], [10000, .07]]) {
    const h = harness(), { E, fields, buttons } = h, S = E.S();
    S.account.balance = bal;
    if (lot) E.openPosition('buy', lot, {});
    E.recalcAccount();
    const free = Math.max(0, Math.min(S.account.balance, S._acc.freeMargin)), before = S.account.balance;
    E.acctFundsModal('withdraw');
    buttons.find(b => b.dataset.afq === 'all').onclick();
    const typed = fields['af-amt'].value, v = E.parseNumInput(typed, 'money');
    assert.ok(v <= free + 1e-9 && free - v < .01 + 1e-9, `${typed} for ${free}`);
    fields['af-go'].onclick();
    assert.equal(fields['af-err'].textContent, '', `${typed} accepted`);
    assert.equal(h.closed(), 1);
    // «Всё» with nothing in the market leaves nothing: what is under a cent goes with it (2026-12-24)
    near(S.account.balance, lot ? Math.round((before - v) * 100) / 100 : 0, 1e-9);
  }
  // and a decimal comma in the amount
  const h = harness(), S = h.E.S(), before = S.account.balance;
  h.E.acctFundsModal('withdraw');
  h.fields['af-amt'].value = '1500,5';
  h.fields['af-go'].onclick();
  near(S.account.balance, before - 1500.5, 1e-9);
});
