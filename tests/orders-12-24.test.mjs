// MONEY AND ORDERS, the audit of 2026-12-24 (its numbers in brackets): the real engine (tests/lib/engine.mjs) and the trading windows of
// public/index.html on a stub page. What the player lost or was not told: a stop typed into a window whose order had filled, an order a jump
// dropped, a deal that could not be opened, a cent that did not add up.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { source, section, engine, launched, plain } from './lib/engine.mjs';

const near = (x, y, e = 1e-9) => assert.ok(Math.abs(x - y) <= e, `${x} ≈ ${y}`);
const cents = x => Math.abs(x * 100 - Math.round(x * 100)) < 1e-6;
const T0 = Date.UTC(2026, 11, 2, 14, 37);
// a market that stands still where it is put: gold at a price, a quiet clock
const still = (o = {}) => { const E = engine({ crowd: false, ...o }); delete E.S.genTo; E.S.market.forceOpen = true; return E; };
const gold = (E, bid, ask) => { const p = E.S.price; p.bid = bid; p.ask = ask; p.mid = (bid + ask) / 2; p.spread = ask - bid; };
const other = (E, sym, bid, ask) => { const q = E.ev(`quoteOf(${JSON.stringify(sym)})`); q.bid = bid; q.ask = ask; q.mid = (bid + ask) / 2; q.spread = ask - bid; };
const said = E => E.log.toasts.map(t => t[1]);

test('a price edited with a comma keypad is the price typed, never a hundred times it (84)', () => {
  const E = still(), p = (s, m, y) => E.ev(`parseNumInput(${JSON.stringify(s)}, ${JSON.stringify(m)}, ${JSON.stringify(y || 'XAUUSD')})`);
  gold(E, 4448, 4448.2);
  assert.equal(p('4,448,06', 'price'), 4448.06, 'the cents typed after a comma over «4,448.06»');
  assert.equal(p('4,448,0', 'price'), 4448); assert.equal(p('4,448.06', 'price'), 4448.06); assert.equal(p('4448,06', 'price'), 4448.06);
  assert.equal(p('1,234,567', 'money'), 1234567, 'whole groups of three stay thousands');
  // and the fields no longer hold the comma between the thousands
  for (const f of ['openPosDetail', 'openOrderModify']) {
    const code = section(`function ${f}(id){`, '\n}\n');
    assert.ok(!/<input[^>]*value="\$\{[^}]*pxfmt/.test(code), f);
  }
});

test('the history adds up to the balance, to the cent, on a dollar account: EURUSD\'s commission, Boom\'s swap (92, 163, 188)', () => {
  const E = still(), S = E.S, b0 = S.account.balance;
  gold(E, 4400, 4400.22); other(E, 'EURUSD', 1.0958, 1.09586); other(E, 'BOOM1000', 14885.3322, 14887.0507);
  const a = E.openPosition('buy', .37, { sym: 'EURUSD' }), b = E.openPosition('sell', .7, { sym: 'BOOM1000' }), c = E.openPosition('buy', .33, { sym: 'XAUUSD', tp1: { price: 4405.11, volume: .11 }, tp: 4500 });
  assert.ok(a && b && c, JSON.stringify(said(E)));
  E.ev('rolloverSwaps(S, simDateStr(), 1, 2, 1, 1, null)');
  gold(E, 4406.37, 4406.59); E.ev('acctTick(true, true)');
  other(E, 'EURUSD', 1.09713, 1.09719);
  for (const p of [...S.positions]) E.closePosition(p.id, 'manual');
  assert.equal(S.history.length, 4);
  for (const t of S.history) {
    for (const k of ['gross', 'commission', 'swap', 'net']) assert.ok(cents(t[k]), `${t.symbol} ${k} ${t[k]}`);
    near(t.net, t.gross + t.swap - t.commission, 1e-6);
  }
  assert.ok(cents(S.account.balance), String(S.account.balance));
  near(S.account.balance, b0 + S.history.reduce((n, t) => n + t.net, 0), 1e-6);
});

test('«Всё» leaves nothing behind on a balance of odd fractions, and what is shown is what is taken (163)', () => {
  const E = still(), S = E.S; gold(E, 4400, 4400.22);
  for (const bal of [9994.428, 9994.421, 120.005]) {
    S.account.balance = bal; E.ev('recalcAccount()');
    const r = E.ev("accountFunds('withdraw', roundTo(Math.max(0, S.account.balance), 2), true)");
    assert.ok(r.ok, r.msg); assert.equal(S.account.balance, 0, String(bal));
    S.account.balance = 10000;
  }
});

test('the statistics count every deal, not the last five hundred (91, 201)', () => {
  const E = still(), S = E.S; S.history = []; let sum = 0, wins = 0, best = -1e9;
  for (let i = 0; i < 640; i++) {
    const net = ((i * 37) % 23) - 11, t = { id: i + 1, symbol: 'XAUUSD', side: 'buy', volume: .1, entry: 1, exit: 2, openTime: i, closeTime: i + 1, gross: net + .5, commission: .5, swap: 0, net, reason: 'manual' };
    sum += net; if (net >= 0) wins++; best = Math.max(best, net);
    S.history.unshift(t); E.ev('histCap(S)');
  }
  assert.equal(S.history.length, 500, 'the list itself keeps five hundred');
  const st = E.ev('(' + section('function historyStats(){', '\n}\n') + '\n})()');
  assert.equal(st.total, 640); near(st.net, sum, 1e-6); near(st.commission, 320, 1e-6); near(st.volume, 64, 1e-6); assert.equal(st.largestWin, best);
  near(st.winRate, wins / 640 * 100, 1e-6);
  // saved with the account, and read back
  const back = JSON.parse(E.stateJSON()); assert.equal(back.tot.n, 140);
});

test('a level is kept as it is shown, and none lies at zero or under it (207, 217)', () => {
  const E = still(), S = E.S; gold(E, 4400, 4400.22);
  const p = E.openPosition('buy', .1, {});
  assert.equal(E.ev(`modifyPosition(${p.id}, 4390.123, 4410.456)`), true); assert.deepEqual([p.sl, p.tp], [4390.12, 4410.46]);
  assert.equal(E.ev(`modifyPosition(${p.id}, -5, null)`), false); assert.deepEqual([p.sl, p.tp], [4390.12, 4410.46], 'refused: as it was');
  assert.equal(E.ev(`modifyPosition(${p.id}, 4401, null)`), false, 'over the price: refused, and said so to the window');
  const n = S.positions.length;
  assert.equal(E.openPosition('sell', .1, { tpPips: 500000 }), null, 'a target 5000 dollars under 4400');
  assert.equal(S.positions.length, n); assert.match(said(E).at(-1), /больше нуля/);
});

test('an order that has filled meanwhile: the edit is refused aloud, not swallowed (11, 86)', () => {
  const E = still(), S = E.S; gold(E, 4400, 4400.22);
  const o = E.addPending({ type: 'buy_limit', volume: .1, price: 4398 });
  gold(E, 4397, 4397.22); E.ev('acctTick(true, true)');
  assert.equal(S.pendings.length, 0); assert.equal(S.positions.length, 1);
  assert.equal(E.ev(`modifyPending(${o.id}, 4396, 4380, null)`), false);
  assert.match(said(E).at(-1), /больше нет/);
});

test('a stop-limit already set off, its entry moved, waits for the new price (12, 58); a stop inside the spread is refused (87)', () => {
  const E = still(), S = E.S; gold(E, 4400, 4400.22);
  const o = E.addPending({ type: 'buy_stop_limit', volume: .1, price: 4401, lim: 0 });
  gold(E, 4401.5, 4401.72); E.ev('acctTick(true, true)');
  assert.equal(o.armed, true, 'set off, and past its limit: it waits'); assert.equal(S.positions.length, 0);
  assert.equal(E.ev(`modifyPending(${o.id}, 4400, null, null)`), false, 'an entry under the market is no buy stop');
  assert.equal(E.ev(`modifyPending(${o.id}, 4410, null, null)`), true); assert.ok(!o.armed);
  E.ev('acctTick(true, true)'); assert.equal(S.positions.length, 0, 'nothing is bought at the market');
  gold(E, 4409.7, 4409.95); E.ev('acctTick(true, true)'); assert.equal(S.positions.length, 0);
  gold(E, 4409.8, 4410); E.ev('acctTick(true, true)'); assert.equal(S.positions.length, 1, 'at its new price');
  // the edit of the levels alone leaves it set off
  const q = E.addPending({ type: 'buy_stop_limit', volume: .1, price: 4411, lim: 0 });
  gold(E, 4412, 4412.22); E.ev('acctTick(true, true)'); assert.equal(q.armed, true);
  assert.equal(E.ev(`modifyPending(${q.id}, 4411, 4400, null)`), true); assert.equal(q.armed, true);
  // Boom: a point is .0001 and the spread 1.72 - a stop a cent under the entry would close it as it opens
  other(E, 'BOOM1000', 14885.3322, 14887.0507);
  const b = E.addPending({ type: 'buy_limit', volume: .2, price: 14880, sym: 'BOOM1000' });
  assert.equal(E.ev(`modifyPending(${b.id}, 14880, 14879.99, null)`), false); assert.match(said(E).at(-1), /чем спред/);
  assert.equal(E.ev(`modifyPending(${b.id}, 14880, 14870, null)`), true);
});

test('a stop order the gap carries past its own target keeps its distances from the fill (93)', () => {
  for (const buy of [true, false]) {
    const E = still(), S = E.S, d = buy ? 1 : -1; gold(E, 4400, 4400.22);
    E.addPending({ type: buy ? 'buy_stop' : 'sell_stop', volume: .1, price: 4400 + d * 1.5, tp: 4400 + d * 2.5, sl: 4400 + d * .5 });
    gold(E, 4400 + d * 6, 4400.22 + d * 6); E.ev('acctTick(true, true)');
    assert.equal(S.history.length, 0, 'not closed as it opens'); const p = S.positions[0]; assert.ok(p);
    near(p.tp - p.entry, d, 1e-6); near(p.sl - p.entry, -d, 1e-6);
  }
  // levels the fill has not passed stay where they were typed
  const E = still(), S = E.S; gold(E, 4400, 4400.22);
  E.addPending({ type: 'buy_stop', volume: .1, price: 4401, tp: 4420, sl: 4390 });
  gold(E, 4402, 4402.22); E.ev('acctTick(true, true)');
  assert.deepEqual([S.positions[0].tp, S.positions[0].sl], [4420, 4390]);
});

test('an order a jump drops for lack of margin is said in its summary; a part closed by take profit 1 is no closed position (10, 165, 168)', async () => {
  const E = still(), S = E.S; S.account.balance = 4000;
  // two orders of ten lots at the market: the first one's margin (some 2,200) leaves none for the second
  for (let i = 0; i < 2; i++) E.addPending({ type: 'buy_limit', volume: 10, price: +(S.price.ask + 3).toFixed(2) });
  let r = null; E.simJump(S.simClock + 6 * 36e5, null, { cancel: false }).then(v => { r = v; });
  await E.world.run(() => r);
  assert.ok(!r.failed, 'the jump ends'); assert.equal(r.filled, 1); assert.equal(S.pendings.length, 0);
  assert.deepEqual(plain(r.refused).map(x => x.why), ['margin']);
  E.tjSummary(r, false); const h = E.log.sheets.at(-1).replace(/<[^>]*>/g, ' ');
  assert.match(h, /Отклонено ордеров\s+1/); assert.match(h, /маржи/);
  // take profit 1 on the way: one position, open
  const F = still(), Z = F.S; gold(F, 4400, 4400.22);
  const p = F.openPosition('buy', .4, { tp1: { price: 4401, volume: .2 }, tp: 4500 });
  const before = F.ev('simBefore()');
  gold(F, 4401.5, 4401.72); F.ev('acctTick(true, true)');
  assert.equal(Z.history.length, 1); assert.equal(Z.positions.length, 1);
  let s = F.ev('simSummary')(before); assert.equal(s.closed, 0); assert.equal(s.open, 1); near(s.pl, Z.history[0].net, 1e-6);
  F.closePosition(p.id, 'manual'); s = F.ev('simSummary')(before); assert.equal(s.closed, 1, 'closed once');
});

test('on a short trading day a stop is executed on the printed quote that touched it (13)', () => {
  const E = launched({ crowd: false, seed: 5 }), S = E.S; S.market.dayDurationMin = 45; S.market.forceOpen = true;
  let seen = 0, late = 0, watch = null;
  // every printed quote of gold, as the ticks list gets it
  E.ev(`{ const f = pushTick; pushTick = function(){ const v = f.apply(this, arguments); if(globalThis._see) globalThis._see(); return v; }; }`);
  const G = E.ev('globalThis');
  G._see = () => { if (watch && S.positions.includes(watch.p) && S.price.bid <= watch.p.sl) watch.hit = watch.hit || S.price.bid; };
  const close = E.ev('closePosition');
  for (let i = 0; i < 220; i++) {
    const p = E.openPosition('buy', .01, { sl: +(S.price.bid - .35).toFixed(2) }); if (!p) { E.play(60000); continue; }
    watch = { p, hit: 0 };
    for (let k = 0; k < 60 && S.positions.includes(p); k++) {
      watch.hit = 0; const n = S.history.length; E.play(1500);
      if (S.positions.includes(p) && watch.hit) late++;
      if (S.history.length > n) seen++;
    }
    if (S.positions.includes(p)) close(p.id, 'manual');
  }
  assert.ok(seen > 40, `stops met: ${seen}`); assert.equal(late, 0, 'none is left open past the quote that touched it');
  // both loops - the live tick's and the jump's - look at the orders between their steps
  assert.equal(source.split('if(i < sub - 1) acctFills();').length - 1, 2);
});

test('a price alert far out of the market\'s reach is refused (121)', () => {
  const E = still(), S = E.S; gold(E, 4400, 4400.22); const n = (S.alerts || []).length;
  const code = section('function alertAdd(', '\n}\n') + '\n}\n';
  E.ev(`globalThis.alertAdd = ${code.replace(/^function alertAdd/, 'function')}`);
  E.ev('alertAdd')('XAUUSD', 1e9); assert.equal((S.alerts || []).length, n, 'a billion'); assert.ok(said(E).length > 0);
  E.ev('alertAdd')('XAUUSD', 4500); assert.equal(S.alerts.length, n + 1);
});

test('two closes of one position in one moment are two deals, each opens its own (6, 8, 56, 64)', () => {
  const c = {}; vm.createContext(c);
  vm.runInContext('let H = []; const B = () => ({ history: H });' + section('const dealTwins =', '/* FIVE HUNDRED DEALS') + '; this.api = { set: h => { H = h; }, dealKey, dealOf };', c);
  const tp1 = { id: 7, closeTime: 1000, reason: 'TP1' }, tp = { id: 7, closeTime: 1000, reason: 'TP' }, x = { id: 6, closeTime: 1000, reason: 'SL' }, old = { id: 7, closeTime: 900, reason: 'TP1' };
  c.api.set([tp, tp1, x, old]);                                      // (newest first)
  const keys = [tp, tp1, x, old].map(t => c.api.dealKey(t)); assert.equal(new Set(keys).size, 4, keys.join(' '));
  for (const [i, t] of [tp, tp1, x, old].entries()) assert.equal(c.api.dealOf(keys[i]), t);
  assert.equal(keys[2], '6:1000', 'the plain ones keep the key they had: a saved screen still opens');
  // newer deals on top, the keys stay
  c.api.set([{ id: 9, closeTime: 1100 }, tp, tp1, x, old]); assert.equal(c.api.dealOf(keys[1]), tp1);
  assert.equal(c.api.dealOf('99:5'), null);
});

test('one tap closes one trade; a window that has just come up is not answered by the same double tap (62, the second round\'s N1, N16, N17)', () => {
  const c = { performance: { now: () => c.t }, t: 1000, L: {}, document: { addEventListener: (_, f) => { c.L.down = f; } } }; vm.createContext(c);
  vm.runInContext(section('let _down = {', 'let modalEl = null, OT = null') + '; this.api = { xTapOk, sheetArmed, up: () => { _sheetAt = performance.now(); } };', c);
  const b = id => { const e = { dataset: { closepos: String(id) } }; e.closest = () => e; return e; }, ev = { isTrusted: true, detail: 1 }, again = { isTrusted: false, detail: 0 };
  // the finger goes down after dt, the page answers `late` ms after that
  const tap = (x, dt, late = 40, e = ev) => { c.t += dt; c.L.down({ target: x, timeStamp: c.t }); c.t += late; return c.api.xTapOk(e, x); };
  const a = b(1), n = b(2);
  assert.equal(tap(a, 0), true); assert.equal(tap(n, 120), false, 'the next row slid under the finger'); assert.equal(tap(n, 600), true);
  c.t += 900; c.L.down({ target: a, timeStamp: c.t }); c.t += 30; assert.equal(c.api.xTapOk(ev, n), false, 'the finger went down on another row');
  // a slow phone: the first tap's work took 700 ms, the second (150 ms after the first) is answered only then - by the click made again after its ripple
  c.t += 3000; const t1 = c.t; assert.equal(tap(a, 0, 20), true); c.t = t1 + 150; c.L.down({ target: n, timeStamp: c.t }); c.t = t1 + 900; assert.equal(c.api.xTapOk(again, n), false);
  // the window
  c.t += 3000; c.api.up(); c.L.down({ target: a, timeStamp: c.t + 200 }); c.t += 230; assert.equal(c.api.sheetArmed(ev), false);
  c.t += 900; assert.equal(c.api.sheetArmed(ev), false, 'answered late: the finger was as early'); assert.equal(c.api.sheetArmed({ isTrusted: true, detail: 0 }), true, 'the keyboard is no double tap');
  c.L.down({ target: a, timeStamp: c.t }); c.t += 50; assert.equal(c.api.sheetArmed(ev), true); assert.equal(c.api.sheetArmed(again), true);
  // the shade of a window is armed the same way
  assert.match(source, /modalEl\.addEventListener\("click", e=>\{ if\(e\.target === modalEl && sheetArmed\(e\)\) closeModal\(\); \}\);/);
});

/* ---------------- the windows and the ticket on a stub page ---------------- */
function page() {
  const E = still(), fields = {}, log = { closed: 0, sheets: [], renders: 0 };
  const el = id => fields[id] || (fields[id] = { id, value: '', textContent: '', innerHTML: '', className: '', hidden: false, disabled: false, style: {}, dataset: {},
    classList: { s: new Set(), add(x) { this.s.add(x); }, remove(x) { this.s.delete(x); }, contains(x) { return this.s.has(x); }, toggle(x, on) { if (on === undefined ? !this.s.has(x) : on) this.s.add(x); else this.s.delete(x); } },
    addEventListener() {}, focus() {}, select() {}, querySelectorAll: () => [], querySelector: () => null, closest: () => null, isConnected: true });
  Object.assign(E.ev('document'), { getElementById: id => fields[id] || null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, activeElement: null });
  const G = E.ev('globalThis');
  G._open = html => {
    log.sheets.push(html); for (const k in fields) delete fields[k];
    for (const m of html.matchAll(/<\w+([^>]*?)\bid="([^"]+)"([^>]*)>/g)) { const e = el(m[2]), v = /value="([^"]*)"/.exec(m[1] + m[3]); e.value = v ? v[1] : ''; e.hidden = /\shidden/.test(m[1] + m[3]); }
  };
  G._closed = () => { log.closed++; }; G._rendered = () => { log.renders++; };
  E.ev(`modalEl = null; closeModal = () => { modalEl = null; globalThis._closed(); }; render = () => globalThis._rendered();
    openSheet = html => { globalThis._open(html); modalEl = { _live: null, querySelectorAll: () => [], querySelector: () => null }; };
    globalThis.sheetArmed = () => true; globalThis.setTxt = (id, v) => { const e = document.getElementById(id); if(e) e.textContent = String(v); };
    globalThis.glassOn = () => false; globalThis.LP = (n, f) => String(f).split('|')[0]; globalThis.OT = null; globalThis.lotRefused = () => {}; globalThis.lotsTxt = v => fmt(v, 2);
    globalThis._api = (() => { ${section('/* ---------- position detail ---------- */', '/* ---------- news modal')}
      ${section('const otUnit =', 'function sheetWarm(){')} ${section('const pipSz =', 'function openTicket(){')} ${section('function otDefEntry(){', '/* writes what changed')} ${section('function otStep(k, d){', 'function otSetType(k){')}
      function otSync(){ otCalc(); }
      globalThis.levelTyped = levelTyped;
      return { openPosDetail, openOrderModify, levelTyped, otNew, otCalc, otStep, otDefEntry }; })();`);
  return { E, S: E.S, fields, log, api: G._api, live: () => E.ev('modalEl && modalEl._live && modalEl._live()'), open: () => !!E.ev('modalEl'), G };
}

test('the position\'s window follows the position: what is left of it, its swap - and closes with it (9, 85, 210)', () => {
  const p = page(), { E, S, fields } = p; gold(E, 4400, 4400.22);
  const o = E.openPosition('buy', .4, { tp1: { price: 4405, volume: .2 }, tp: 4420, sl: 4390 });
  p.api.openPosDetail(o.id);
  assert.equal(fields['pd-sl'].value, '4390.00'); assert.equal(fields['pd-tp'].value, '4420.00');
  assert.match(p.log.sheets.at(-1), /TP1/);
  fields['pd-sl'].value = '4395';                                    // being typed
  gold(E, 4405.5, 4405.72); E.ev('acctTick(true, true)'); assert.equal(o.volume, .2);
  p.live();
  assert.match(fields['pd-cards'].innerHTML, />0\.20 /); assert.ok(!/TP1/.test(fields['pd-cards'].innerHTML)); assert.match(fields['pd-t'].innerHTML, /0\.20/);
  assert.equal(fields['pd-sl'].value, '4395', 'what is being typed stays');
  gold(E, 4389, 4389.22); E.ev('acctTick(true, true)'); assert.equal(S.positions.length, 0);
  p.live(); assert.equal(p.open(), false, 'closed by its stop: the window goes with it'); assert.equal(p.log.closed, 1);
});

test('a refused edit keeps what was typed, and what is no price removes no stop (94, 208, 209)', () => {
  const p = page(), { E, fields } = p; gold(E, 4400, 4400.22);
  const o = E.openPosition('buy', .4, { sl: 4390 });
  p.api.openPosDetail(o.id);
  fields['pd-sl'].value = '4405'; fields['pd-tp'].value = '4450'; fields['pd-mod'].onclick();
  assert.deepEqual([fields['pd-sl'].value, fields['pd-tp'].value], ['4405', '4450']); assert.deepEqual([o.sl, o.tp], [4390, null]);
  fields['pd-sl'].value = '-'; fields['pd-tp'].value = ''; const n = E.log.toasts.length; fields['pd-mod'].onclick();
  assert.equal(o.sl, 4390, 'the stop is still there'); assert.match(E.log.toasts.at(-1)[1], /Неверная цена: -/); assert.equal(E.log.toasts.length, n + 1);
  fields['pd-sl'].value = ''; fields['pd-mod'].onclick(); assert.equal(o.sl, null, 'an empty field takes it off, as before');
  fields['pd-sl'].value = '4,391,5'; fields['pd-mod'].onclick(); assert.equal(o.sl, 4391.5); assert.equal(fields['pd-sl'].value, '4391.50');
});

test('the order\'s window goes when its order has filled, and says one is already set off (11, 12)', () => {
  const p = page(), { E, S, fields } = p; gold(E, 4400, 4400.22);
  const o = E.addPending({ type: 'buy_stop_limit', volume: .1, price: 4401, lim: 0, sl: 4380 });
  p.api.openOrderModify(o.id); assert.equal(fields['mo-px'].value, '4401.00'); assert.equal(fields['mo-armed'].hidden, true);
  gold(E, 4402, 4402.22); E.ev('acctTick(true, true)'); p.live(); assert.equal(fields['mo-armed'].hidden, false);
  fields['mo-sl'].value = 'x'; fields['mo-go'].onclick(); assert.equal(o.sl, 4380); assert.equal(p.open(), true);
  gold(E, 4400.7, 4400.92); E.ev('acctTick(true, true)'); assert.equal(S.pendings.length, 0); p.live(); assert.equal(p.open(), false);
});

test('the ticket on Boom offers distances the spread fits in, and steps of use (87, 96)', () => {
  const p = page(), { E, G } = p; other(E, 'BOOM1000', 14885.3322, 14887.0507); gold(E, 4400, 4400.22);
  E.ev("S.ui.sym = 'BOOM1000'"); assert.equal(E.ev('curSym()'), 'BOOM1000');
  E.S.ui.lot = .2; G.OT = p.api.otNew(); const T = G.OT;
  for (const type of ['market', 'limit', 'stop', 'stoplimit']) for (const side of ['buy', 'sell']) {
    Object.assign(T, { type, side, entry: null, entryUser: false }); for (const k of ['tp1', 'sl']) T[k].on = true; T.tp2.on = T.tpSeen = false;
    const R = p.api.otCalc(); assert.ok(R.ok, `${type} ${side}: ${JSON.stringify(R.E)}`);
  }
  Object.assign(T, { type: 'market', side: 'buy' }); p.api.otCalc(); near(T.sl.price, 14887.0507 - 10, 1e-6);
  p.api.otStep('slp', 1); near(T.sl.price, 14887.0507 - 10.1, 1e-6);
  // gold's stay a hundred points and steps of one
  E.ev("S.ui.sym = 'XAUUSD'"); G.OT = p.api.otNew(); G.OT.sl.on = true; p.api.otCalc(); assert.equal(G.OT.sl.pips, 100); p.api.otStep('slp', 1); assert.equal(G.OT.sl.pips, 101);
});

test('the ticket: the price shown is the price placed, no level under zero, no NaN, the half follows the volume (87, 207, 211, 214)', () => {
  const p = page(), { E, G } = p; gold(E, 4400, 4400.22); E.S.ui.lot = 1; G.OT = p.api.otNew(); const T = G.OT;
  T.type = 'limit'; p.api.otCalc(); near(T.entry, 4399.22, 1e-6);
  T.entHeld = true; gold(E, 4402, 4402.22); near(p.api.otCalc().ent, 4399.22, 1e-6);          // the finger is in the field
  T.entHeld = false; near(p.api.otCalc().ent, 4401.22, 1e-6);
  T.entHeld = true; T.entry = null; near(p.api.otCalc().ent, 4401.22, 1e-6);                  // another side meanwhile: a price, not an error
  T.entHeld = false; T.type = 'market'; T.side = 'sell'; T.tp1.on = true; T.tp1.pips = 500000; assert.match(p.api.otCalc().E.tp1, /больше нуля/);
  T.tp1.on = false; T.side = 'buy'; T.sl.on = true; T.sl.pips = 500000; assert.match(p.api.otCalc().E.sl, /больше нуля/);
  // a pending order's stop inside the spread
  T.type = 'limit'; T.sl.pips = 10; assert.match(p.api.otCalc().E.sl, /чем спред/); T.sl.pips = 100; assert.ok(p.api.otCalc().ok);
  // take profit 1's half
  T.type = 'market'; T.sl.on = false; T.tpSeen = T.tp1.on = T.tp2.on = true; T.tp1.pips = 100; T.tp1.vol = null; T.volTxt = '1.00'; p.api.otCalc(); assert.equal(T.tp1.vol, .5);
  T.volTxt = ''; T.tp1.vol = null; p.api.otCalc(); assert.equal(T.tp1.vol, null, 'no volume, no half: never «NaN»');
  T.volTxt = '0.40'; p.api.otCalc(); assert.equal(T.tp1.vol, .2);
  // the handlers: the volume typed, or another from the drum, resets it; the same one does not
  assert.match(source, /vi\.oninput = \(\) => \{ if\(!OT\) return; OT\.volTxt = vi\.value; OT\.tp1\.vol = null; otSync\(\); \};/);
  assert.match(source, /if\(fmt\(v, 2\) !== OT\.volTxt\) OT\.tp1\.vol = null; OT\.volTxt = fmt\(v, 2\);/);
});

test('«Закрыть все» says one line for all of them, with their sum', () => {
  const E = still(), S = E.S; gold(E, 4400, 4400.22);
  for (let i = 0; i < 12; i++) E.openPosition(i % 2 ? 'buy' : 'sell', .1, {});
  E.log.toasts.length = 0; const b = S.account.balance; E.ev('closeAllTrading(false, S)');
  assert.equal(S.positions.length, 0); assert.equal(E.log.toasts.length, 1, JSON.stringify(said(E))); assert.match(said(E)[0], /Закрыто позиций: 12/);
  assert.ok(S.account.balance < b);
});

test('what was changed for this audit is in the four languages', () => {
  for (const k of ['Закрыто позиций: {0}', 'Неверная цена: {0}', 'Цена срабатывания достигнута: ордер ждёт цену в своём диапазоне', 'Отклонено ордеров', 'Цена уровня должна быть больше нуля', 'Стоп-лосс ближе к цене входа, чем спред ({0})', 'Ордера #{0} больше нет: он исполнен или отменён'])
    assert.ok(source.includes(`"${k}":[`), k);
});
