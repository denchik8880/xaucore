// Trading fixes of 2026-12-15 (second audit, ids ui-1, ui-2, trading-1, trading-2 / interaction-3, trading-3, trading-4): the
// engine core of public/index.html with the trading screens and the God panel's handlers around it, run in a vm with a stub
// screen, a fixed clock (no market seeded from today's date) and no network. The harness follows tests/fix-trading.test.mjs.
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
  section('const EXEC_MS =', 'function execMark('),
  section('function execSent(lot, sym){', '\n') + '\n',
  section('function confirmMarket(side){', '/* ---------- «Разместить ордер»'),
  section('function levelTyped(s, sym){', '\n}\n') + '\n}\n',
  section('function otPlace(){', '/* ---------- position detail'),
].join('\n');
const binds = [
  section('  act("closeall", ()=>{', '  act("gotoconsole"'),
  section('  act("triggerroll", ()=>{', '  act("timejump"'),
  section('  root.querySelectorAll("[data-god]").forEach(', '  // lot presets under the Markets trade panel'),
].join('');
const T0 = Date.UTC(2026, 11, 2, 14, 37);                            // a Wednesday afternoon
const SATURDAY = Date.UTC(2026, 11, 5, 12);
const MIRROR = 'Рынок ведёт другое устройство', SHUT = 'Рынок закрыт — исполнение недоступно';
const near = (x, y, e = 1e-6) => assert.ok(Math.abs(x - y) <= e, `${x} ≈ ${y}`);
const turn = () => new Promise(resolve => setImmediate(resolve));
const plain = v => JSON.parse(JSON.stringify(v));
const fill = (s, v) => String(s).replace(/\{(\d+)\}/g, (_, n) => v[n]);
const GOD = ['pause', 'resume', 'setpx', 'up', 'dn', 'tickup', 'tickdn', 'moveup', 'movedn', 'idir', 'impulse'];

function harness({ follower = false } = {}) {
  let seed = 0x13572468, closed = 0, confirm = null, renders = 0, rolls = 0;
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const toasts = [], posted = [], fields = {}, buttons = [], timers = [], pills = [];
  const el = id => fields[id] || (fields[id] = { id, value: '', textContent: '', style: {}, addEventListener() {}, focus() {}, select() {}, click() { if (this.onclick) this.onclick(); } });
  // the God panel's buttons, one per action (its quick deltas carry data-v, the direction data-d)
  const god = Object.fromEntries(GOD.map(a => [a, { dataset: { god: a, v: '10', d: '-1' } }]));
  const ctx = {
    Math: math, console, performance, window: {}, location: { hostname: 'localhost' }, setTimeout: fn => timers.push(fn), clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower, sid: 'phone' }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, getElementById: el }, L: (m, ...v) => fill(m, v), LP: (n, f) => String(f).split('|')[0],
    LANG: 'ru', DUR_U: { ru: ['д', 'ч', 'м', 'с'] }, OT: null, OT_PEND: { limit: 'limit', stop: 'stop', stoplimit: 'stop_limit' },
    toast: (c, m) => toasts.push([c, m]), ordTypeName: v => v, render() { renders++; }, xcPushState() {}, sheetArmed: () => true, setTxt() {},
    forceRollover() { rolls++; }, execMark() {}, execPill: s => pills.push(s),
    closeModal: () => { closed++; ctx.modalEl = null; },
    openSheet: html => {
      buttons.length = 0;
      ctx.modalEl = { _live: null, querySelectorAll: sel => {
        const m = /^\[data-([a-z]+)\]$/.exec(sel); if (!m) return [];
        return [...html.matchAll(new RegExp(`data-${m[1]}="([^"]*)"`, 'g'))].map(x => { const b = { dataset: { [m[1]]: x[1] } }; buttons.push(b); return b; });
      } };
    },
    confirmSheet: (o, yes) => { confirm = { o, yes }; },
    xcSession: () => ({}), xcSessionCurrent: () => true,
    xcApi: (method, url, body) => { posted.push(plain(body)); return Promise.resolve({ queued: true }); },
    fetch() { throw new Error('no network in these tests'); },
  };
  vm.createContext(ctx);
  vm.runInContext(core + screens + `
    save = () => {}; saveNow = () => {};
    const _acts = {};
    { const act = (k, fn) => { _acts[k] = fn; }, root = { querySelectorAll: sel => sel === "[data-god]" ? Object.values(_god) : [] };
${binds}    }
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
      fmt, quoteOf, recalcAccount, migrateState, execRemoteOps, openPosition, addPending, processPendings, processPositionSLTP,
      checkStopOut, manualNudge, quickTrade, confirmMarket, acctFundsModal, otPlace, act: k => _acts[k]() };`,
    Object.assign(ctx, { _god: god }));
  ctx.E.init();
  return { E: ctx.E, ctx, toasts, posted, pills, god, fields: new Proxy(fields, { get: (_, id) => el(id) }), buttons,
           closed: () => closed, confirm: () => confirm, renders: () => renders, rolls: () => rolls,
           runTimers: () => { for (const fn of timers.splice(0)) fn(); } };
}
function setQuote(E, sym, bid, ask) {
  const q = E.quoteOf(sym); q.bid = bid; q.ask = ask; q.mid = (bid + ask) / 2; q.spread = ask - bid;
}

test('the God panel and «Форсировать смену дня» refuse on a mirror, and its own price moves queue no closes (ui-1)', async () => {
  const h = harness(), { E, ctx, toasts, posted, god } = h, S = E.S();
  const p = E.openPosition('buy', 1, { sl: 4695 });
  S.manual.enabled = true;
  ctx.XC.follower = true;
  toasts.length = 0;
  const mid = S.price.mid, cfg = JSON.stringify(S.manual);
  h.fields.gpSet.value = '4600'; h.fields.gpStep.value = '3'; h.fields.gpMove.value = '9';
  for (const a of GOD) god[a].onclick();
  assert.equal(S.price.mid, mid, 'the mirror\'s copy did not move');
  assert.equal(JSON.stringify(S.manual), cfg, 'nor its settings');
  assert.equal(toasts.length, GOD.length);
  assert.ok(toasts.every(t => t[0] === 'o' && t[1] === MIRROR));
  h.E.act('triggerroll');
  assert.equal(h.rolls(), 0); assert.deepEqual(toasts.at(-1), ['o', MIRROR]);
  // and if the mirror's copy moves anyway, its SL / TP, pending and stop-out checks leave the closing to the driver
  S.pendings.push({ id: 90, symbol: 'XAUUSD', type: 'buy_limit', volume: 1, price: 4699, sl: null, tp: null });
  S.account.balance = 60;                                              // a thin account: deep under the stop-out level
  E.manualNudge(-30);
  E.processPositionSLTP(); E.processPendings(); E.checkStopOut();
  await turn();
  assert.equal(posted.length, 0, 'nothing is sent to the driving device');
  assert.ok(S.positions.includes(p)); assert.equal(S.pendings.length, 1);
  assert.ok(!toasts.some(t => /STOP OUT|Ордер отправлен/.test(t[1])));
  // the driving device runs them as before
  ctx.XC.follower = false;
  h.E.act('triggerroll'); assert.equal(h.rolls(), 1);
  E.checkStopOut();
  assert.equal(S.positions.length, 0, 'stopped out on the leader');
});

test('the God panel reads a decimal comma: «4690,5» is 4690.50, «0,5» a $0.50 step (ui-2)', () => {
  const h = harness(), { E, god, fields } = h, S = E.S();
  S.manual.enabled = true;
  for (const [txt, v] of [['4690,5', 4690.5], ['4690,50', 4690.5], ['4,690.50', 4690.5], ['4,695', 4695], ['4 701,25', 4701.25], ['4702', 4702]]) {
    fields.gpSet.value = txt; god.setpx.onclick();
    near(S.price.mid, v, 1e-9);
  }
  fields.gpStep.value = '0,5'; fields.gpMove.value = '2,5'; god.pause.onclick();
  assert.equal(S.manual.stepSize, .5); assert.equal(S.manual.moveSize, 2.5);
  fields.gpStep.value = '1,000.00'; fields.gpMove.value = '0.75'; god.resume.onclick();
  assert.equal(S.manual.stepSize, 1000); assert.equal(S.manual.moveSize, .75);
  const imp = [];
  E.stub('startManualImpulse', (dir, usd, sec) => imp.push([dir, usd, sec]));
  fields.gpImpUsd.value = '7,5'; fields.gpImpSec.value = '12'; god.impulse.onclick();
  assert.deepEqual(imp.at(-1), [S.manual.impDir, 7.5, 12]);
  // an instrument on screen keeps its rule: its price nearest the quote, its amounts with a decimal comma
  S.ui.sym = 'EURUSD'; setQuote(E, 'EURUSD', 1.1, 1.10006);
  fields.gpSet.value = '1,1050'; fields.gpStep.value = '1,5'; fields.gpMove.value = '1,500'; god.setpx.onclick();
  near(E.quoteOf('EURUSD').mid, 1.105, 1e-6);
  const C = S.manual.per.EURUSD;
  assert.equal(C.stepSize, 1.5); assert.equal(C.moveSize, 1.5);
  fields.gpSet.value = '1,100'; fields.gpStep.value = '2'; fields.gpMove.value = '1,000.5'; god.setpx.onclick();
  near(E.quoteOf('EURUSD').mid, 1.1, 1e-6);
  assert.equal(C.stepSize, 2); assert.equal(C.moveSize, 1000.5);
  assert.equal(S.manual.stepSize, 1000, 'gold\'s own settings untouched');
});

test('a mirror\'s «Всё» goes as all; the driving device takes what is free when it runs, and says a refusal (trading-1)', async () => {
  // the mirror: «Всё», then «Вывести»
  const m = harness(), M = m.E.S();
  m.E.openPosition('buy', 1, {});
  m.ctx.XC.follower = true;
  const mb = M.account.balance;
  m.E.acctFundsModal('withdraw');
  m.buttons.find(b => b.dataset.afq === 'all').onclick();
  m.fields['af-go'].onclick();
  assert.equal(m.closed(), 1);
  await turn();
  const op = m.posted[0].order;
  assert.equal(op.kind, 'accountFunds'); assert.equal(op.action, 'withdraw'); assert.equal(op.all, true);
  assert.equal(M.account.balance, mb, 'the mirror changes nothing itself');
  // the driving device, where gold has ticked 3 cents lower in the meantime
  const d = harness(), D = d.E.S();
  d.E.openPosition('buy', 1, {});
  setQuote(d.E, 'XAUUSD', 4699.97, 4700.19); d.E.recalcAccount();
  const free = Math.max(0, Math.min(D.account.balance, D._acc.freeMargin)), before = D.account.balance;
  assert.ok(op.amount > free, 'the mirror\'s figure is more than is free now');
  d.E.execRemoteOps([{ ...op, _id: 'w1' }]);
  const took = before - D.account.balance;
  assert.ok(took > 0 && took <= free + 1e-9 && free - took < .01 + 1e-9, `${took} of ${free}`);
  // a withdrawal that is not «Всё» is still refused when it is more than is free, and now says so
  d.toasts.length = 0;
  const b2 = D.account.balance;
  d.E.execRemoteOps([{ kind: 'accountFunds', action: 'withdraw', amount: 500, _id: 'w2' }]);
  assert.equal(D.account.balance, b2);
  assert.equal(d.toasts.length, 1); assert.equal(d.toasts[0][0], 'r'); assert.match(d.toasts[0][1], /^Доступно для снятия: /);
  // a deposit request is unchanged
  d.E.execRemoteOps([{ kind: 'accountFunds', action: 'deposit', amount: 1000, all: true, _id: 'w3' }]);
  near(D.account.balance, b2 + 1000, 1e-9);
});

test('a mirror\'s «Закрыть все» does not rebuild the driving device\'s screen at once; a tap there still does (trading-2, interaction-3)', () => {
  const d = harness(), D = d.E.S();
  d.E.openPosition('buy', .1, {}); d.E.openPosition('sell', 1, { sym: 'EURUSD' });
  const r0 = d.renders();
  D._needRender = false;
  d.E.execRemoteOps([{ kind: 'closeAll', _id: 'c1' }]);
  assert.equal(D.positions.length, 0); assert.equal(D.history.length, 2);
  assert.equal(d.renders(), r0, 'no render() under the user\'s field or drag');
  assert.equal(D._needRender, true, 'uiFrame renders once nothing is typed or open');
  // the local tap
  d.E.openPosition('buy', .1, {});
  D._needRender = false;
  d.E.act('closeall'); d.confirm().yes();
  assert.equal(D.positions.length, 0);
  assert.equal(d.renders(), r0 + 1); assert.equal(D._needRender, false);
});

test('EURUSD stop-limit ranges saved in points are read once in pips, and the ops say their unit (trading-3)', async () => {
  const h = harness(), { E } = h, S = E.S();
  // (a) an order saved before the change: range 5 points (0.5 pip)
  setQuote(E, 'EURUSD', 1.1, 1.10006);
  S.pendings.push({ id: 41, symbol: 'EURUSD', type: 'buy_stop_limit', volume: 1, price: 1.101, sl: null, tp: null, trig: 'trade', lim: 5, createTime: 0 },
                  { id: 42, symbol: 'XAUUSD', type: 'buy_stop_limit', volume: .1, price: 4800, sl: null, tp: null, trig: 'trade', lim: 10, createTime: 0 });
  delete S.pipV;
  E.migrateState();
  assert.deepEqual(plain(S.pendings.map(o => o.lim)), [.5, 10]); assert.equal(S.pipV, 1);
  E.migrateState();
  assert.deepEqual(plain(S.pendings.map(o => o.lim)), [.5, 10], 'once');
  setQuote(E, 'EURUSD', 1.1013, 1.10136); E.processPendings();          // 3.6 pips past its stop: past its 0.5-pip range
  assert.equal(S.positions.length, 0); assert.equal(S.pendings[0].armed, true);
  setQuote(E, 'EURUSD', 1.10098, 1.10104); E.processPendings();         // back inside it
  assert.equal(S.positions.length, 1); near(S.positions[0].entry, 1.10104, 1e-9);
  // (b) a mirror's market order carries its pip; the driving device reads one without it in points (an old client)
  const m = harness({ follower: true });
  setQuote(m.E, 'EURUSD', 1.1, 1.10006);
  assert.equal(m.E.openPosition('buy', 1, { sym: 'EURUSD', slPips: 10, tpPips: 20 }), false, 'queued');
  m.E.openPosition('sell', .1, { slPips: 100 });
  await turn();
  assert.deepEqual(m.posted.map(b => [b.order.sym, b.order.pip]), [['EURUSD', .0001], ['XAUUSD', .01]]);
  const d = harness(), D = d.E.S();
  setQuote(d.E, 'EURUSD', 1.1, 1.10006);
  d.E.execRemoteOps([{ ...m.posted[0].order, _id: 'o1' },
                     { kind: 'open', sym: 'EURUSD', side: 'buy', volume: 1, slPips: 100, tpPips: 200, _id: 'o2' },   // old: points
                     { kind: 'open', sym: 'XAUUSD', side: 'buy', volume: .1, slPips: 100, _id: 'o3' }]);
  assert.equal(D.positions.length, 3);
  for (const p of D.positions.slice(0, 2)) { near(p.entry - p.sl, .001, 1e-9); near(p.tp - p.entry, .002, 1e-9); }
  near(D.positions[2].entry - D.positions[2].sl, 1, 1e-9);
  // (c) a pending stop-limit: the old client's 5 points are 0.5 pip, the new client's 5 pips stay 5
  d.E.execRemoteOps([{ kind: 'pending', order: { sym: 'EURUSD', type: 'buy_stop_limit', volume: 1, price: 1.102, trig: 'trade', lim: 5 }, _id: 'p1' },
                     { kind: 'pending', order: { sym: 'EURUSD', type: 'buy_stop_limit', volume: 1, price: 1.102, trig: 'trade', lim: 5, pip: .0001 }, _id: 'p2' }]);
  assert.deepEqual(plain(D.pendings.map(o => o.lim)), [.5, 5]);
});

test('the ticket sends a stop-limit\'s unit, and a new market\'s ranges are never divided at its next load (trading-3)', async () => {
  const ticket = h => {
    h.E.S().ui.sym = 'EURUSD'; setQuote(h.E, 'EURUSD', 1.1, 1.10006);
    h.ctx.OT = { type: 'stoplimit', side: 'buy', busy: false, trig: 'trade', lim: 5, tpSeen: false,
                 tp1: { on: false }, tp2: { on: false }, sl: { on: false } };
    h.E.stub('otCalc', () => ({ ok: true, closed: false, vol: 1, ent: 1.1015, v1: 0 }));
    h.E.otPlace();
  };
  const h = harness(), S = h.E.S();
  delete S.pipV;                                                       // a market made in this session (DEFAULTS)
  ticket(h);
  assert.equal(S.pendings.length, 1); assert.equal(S.pendings[0].lim, 5); assert.equal(S.pipV, 1);
  h.E.migrateState();
  assert.equal(S.pendings[0].lim, 5, 'its pips stay pips');
  const m = harness({ follower: true });
  ticket(m);
  await turn();
  assert.equal(m.posted[0].order.kind, 'pending');
  assert.equal(m.posted[0].order.order.lim, 5); assert.equal(m.posted[0].order.order.pip, .0001);
});

test('a mirror hears «Рынок закрыт» and a wrong volume before anything is queued, and no «отправлен» follows (trading-4)', async () => {
  const m = harness({ follower: true }), { E, posted, pills, toasts } = m, S = E.S();
  S.market.forceOpen = false; S.simClock = SATURDAY;
  assert.equal(E.openPosition('buy', .1, {}), null);
  assert.deepEqual(toasts.at(-1), ['r', SHUT]);
  assert.equal(E.openPosition('buy', .1, { sym: 'EURUSD' }), null);
  assert.equal(E.openPosition('buy', .001, { sym: 'BOOM1000' }), null, 'a wrong volume on a market that trades');
  assert.match(toasts.at(-1)[1], /^Минимальный объём/);
  S.ui.lot = .1;
  E.quickTrade('buy'); m.runTimers();
  assert.deepEqual(pills, ['run', 'hide'], 'the pill goes, as on the driving device');
  E.confirmMarket('sell');
  m.fields['ck-sl'].value = ''; m.fields['ck-tp'].value = '';
  m.fields['ck-go'].onclick();
  assert.equal(m.closed(), 0, 'the sheet stays, as on the driving device');
  await turn();
  assert.equal(posted.length, 0, 'nothing queued');
  assert.ok(!toasts.some(t => t[1] === 'Ордер отправлен — исполняется'));
  // the market open again: queued, «отправлен», the sheet closes
  S.simClock = T0;
  pills.length = 0;
  E.quickTrade('buy'); m.runTimers();
  await turn(); await turn();                                          // («отправлен» once the server has it, 2026-12-24)
  assert.deepEqual(pills, ['run', 'sent']);
  m.fields['ck-go'].onclick();
  assert.equal(m.closed(), 1);
  await turn();
  assert.deepEqual(posted.map(b => [b.order.kind, b.order.side]), [['open', 'buy'], ['open', 'sell']]);
  assert.deepEqual(toasts.at(-1), ['', 'Ордер отправлен — исполняется']);
});
