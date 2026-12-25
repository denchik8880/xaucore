// THE SETTINGS (2026-12-25, the audit's sixth group; its numbers in brackets): what is chosen stays chosen, nought is a number, every field of a news card
// does what it says, a wrong number is refused or brought to its bound aloud, and what is typed and not saved yet outlives a redraw of the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { source as html, section, engine, device, plain } from './lib/engine.mjs';

const fn = a => section(a, '\n}\n') + '\n}\n', L = (m, ...v) => String(m).replace(/\{(\d)\}/g, (_, n) => v[n]);
const runs = (E, ty, n) => { const r = [], f = E.ev('simulateNewsOffline'); for (let i = 0; i < n; i++) r.push(f(ty)); return r; };

test('leverage 1:100 chosen in the settings is 1:100 after the app is opened again; only an account of before the change of the default is moved, once (50, 75)', () => {
  const E = engine({ crowd: false }); E.migrateState(); E.S.symbol.leverage = 100;
  const D = device(E.S); assert.equal(D.S.symbol.leverage, 100, 'the next opening, another device'); D.migrateState(); assert.equal(D.S.symbol.leverage, 100);
  for (const l of [50, 200, 500, 3000]) { const e = engine({ crowd: false }); e.migrateState(); e.S.symbol.leverage = l; assert.equal(device(e.S).S.symbol.leverage, l); }
  const old = plain(engine({ crowd: false }).S); delete old.market.dayRev; old.symbol.leverage = 100; old.market.dayDurationMin = 45;
  assert.equal(device(old).S.symbol.leverage, 2000, 'not opened since the autumn: the old default is the new one');
});

test('0 is 0: no drift, no lean of gold, no regime broken by a release - and it is still 0 after a reload (82, 146)', () => {
  // (the same dice: a drift of nought and one of next to nothing walk the same way, and not that of 1)
  const walk = k => { const E = engine({ crowd: false, seed: 9 }), S = E.S; delete S.genTo; S.events = []; S.market.regimeDriftScale = k; S.market.macroBull = k; E.play(36e5 * 6); return S.price.mid; };
  const zero = walk(0), dust = walk(1e-9), one = walk(1); assert.ok(Math.abs(zero - dust) < .02, `${zero} ${dust}`); assert.ok(Math.abs(zero - one) > .05, `${zero} against ${one} with the drift`);
  const E = engine({ crowd: false }), S = E.S; S.newsEngine.newsBreaksRegimeProb = 0; assert.equal(device(S).S.newsEngine.newsBreaksRegimeProb, 0);
  S.news.active = false; let broke = 0;
  for (let i = 0; i < 60; i++) { const g = S.regime; E.ev('startNews')('NFP'); const N = S.news; S.price.mid = N.startPrice + N.scenario.mainDir * N.scenario.R; N.high = Math.max(N.startPrice, S.price.mid); N.low = Math.min(N.startPrice, S.price.mid); E.ev('endNews')(); if (S.regime !== g) broke++; }
  assert.equal(broke, 0, 'sixty strong releases, the regime stands');
  const back = engine({ crowd: false }).S; delete back.newsEngine.newsBreaksRegimeProb; assert.equal(device(back).S.newsEngine.newsBreaksRegimeProb, .4, 'missing: the default');
  assert.equal(E.ev('newsUp')({ upProb: 0, downProb: 0 }), .5, 'no chance given to either way: even, not always down');
});

test('the Fed\'s card: its least and most, its two ways, the jab, the reversal and the length are followed (107, 198)', () => {
  const E = engine({ crowd: false, seed: 4 }), c = E.S.newsEngine.perEvent.FOMC, base = { ...c }; E.S.price.mid = 4400;
  Object.assign(c, { minMove: 1, maxMove: 5, allowExtreme: false, upProb: 1, downProb: 0, fakeoutProb: 0, twoWayProb: 0, reversalProb: 0, duration: 5 });
  let r = runs(E, 'FOMC', 150); assert.ok(r.every(x => x.plannedR <= 5 && x.totalRange < 8), 'five dollars at most: ' + Math.max(...r.map(x => x.totalRange)).toFixed(1));
  assert.ok(r.every(x => x.mainDir === 1), 'only up'); assert.ok(r.every(x => !x.fakeout && !x.reversal && !x.twoWay));
  const sc = E.ev('generateFOMCScenario')(E.ev('fomcDecide')(4.5, 4.75), 4); assert.ok(sc.endMin <= 6, 'five minutes of the game: ' + sc.endMin); assert.ok(sc.dec.ch <= 0, 'gold up is a cut, or a hold');
  Object.assign(c, base, { upProb: 0, downProb: 1, reversalProb: 1, fakeoutProb: 1 }); r = runs(E, 'FOMC', 100);
  assert.ok(r.every(x => x.mainDir === -1 && x.reversal && x.fakeout)); assert.ok(r.filter(x => x.finalMove > 0).length > 85, 'down, and all of it given back');
  // (the word for it, in the language on the screen; the press conference's «частичный разворот» is a phrase of its own)
  const rv = E.ev('generateFOMCScenario')(E.ev('fomcDecide')(4.5, 4.5), 4).pattern; assert.match(rv, / волны · разворот/);
  const en = vm.createContext({ trPattern: p => p, L: s => ({ 'разворот': 'reversal', 'частичный разворот': 'partly given back', 'волны': 'waves', 'золото': 'gold' })[s] || s }); vm.runInContext(section('const FED_PAT = ', '\n') + '\n' + section('const MOVE_PAT = ', '\n') + '\n' + fn('function newsPatL(p){'), en);
  assert.match(en.newsPatL(rv), /waves · reversal/); assert.match(en.newsPatL('ПРЕСС-КОНФЕРЕНЦИЯ · частичный разворот · золото ВНИЗ ~9$'), /partly given back · gold/);
  Object.assign(c, base, { upProb: .9, downProb: .1 }); const up = runs(E, 'FOMC', 500).filter(x => x.mainDir > 0).length / 5; assert.ok(up > 84 && up < 95, 'nine in ten: ' + up);
  assert.equal(E.ev('fomcDecide')(4.5, 4.5, .5).ch, .5, 'a decision typed by hand stays the one typed');
});

test('NFP\'s card is followed as well: the most, the share of two-way ones, the jab and the reversal', () => {
  const E = engine({ crowd: false, seed: 6 }), c = E.S.newsEngine.perEvent.NFP, base = { ...c }; E.S.price.mid = 4400;
  Object.assign(c, { minMove: 1, maxMove: 5, allowExtreme: true, twoWayProb: 0 });
  let r = runs(E, 'NFP', 300); assert.ok(r.filter(x => x.plannedR > 5).length < 60 && Math.max(...r.map(x => x.plannedR)) <= 5 * 1.7 + 1e-9, 'extremes allowed: one in ten passes the most, and not by far'); assert.ok(r.every(x => !x.twoWay));
  c.allowExtreme = false; assert.ok(runs(E, 'NFP', 200).every(x => x.plannedR <= 5 + 1e-9));
  Object.assign(c, base, { fakeoutProb: 1 }); r = runs(E, 'NFP', 120); assert.ok(r.filter(x => x.fakeout).length > 105);
  Object.assign(c, base, { reversalProb: 1, twoWayProb: 0 }); r = runs(E, 'NFP', 120); assert.ok(r.every(x => x.reversal && Math.sign(x.finalMove) === -x.mainDir), 'the impulse is given back, past the start');
  Object.assign(c, base, { minMove: 60 }); assert.ok(runs(E, 'NFP', 200).every(x => x.plannedR >= 60 - 1e-9), 'and the least');
});

test('whoever never touched the cards has the releases he had: the old defaults become what the engine did, a field set by hand stays', () => {
  const E = engine({ crowd: false, seed: 5 }); E.S.price.mid = 4457.13; const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * a.length)];
  const nfp = runs(E, 'NFP', 900), fed = runs(E, 'FOMC', 500);
  assert.ok(q(nfp.map(x => x.totalRange), .5) > 21 && q(nfp.map(x => x.totalRange), .5) < 30, 'NFP: some 25 $'); assert.ok(nfp.filter(x => x.twoWay).length < 80); assert.ok(nfp.every(x => !x.fakeout));
  assert.ok(q(fed.map(x => x.totalRange), .5) > 12 && q(fed.map(x => x.totalRange), .9) > 180, 'the Fed: small holds, big moves'); const f = fed.filter(x => x.fakeout).length / 5; assert.ok(f > 50 && f < 70, 'the knee-jerk six times in ten: ' + f); assert.ok(fed.every(x => !x.reversal));
  const was = plain(E.S); delete was.newsEngine.rev;
  Object.assign(was.newsEngine.perEvent.NFP, { maxMove: 110, twoWayProb: .55, fakeoutProb: .3, reversalProb: .35 }); Object.assign(was.newsEngine.perEvent.FOMC, { minMove: 1, maxMove: 40, twoWayProb: .6, fakeoutProb: .4, reversalProb: .45, spreadMul: 8, duration: 20 });
  const D = device(was).S.newsEngine; assert.equal(D.rev, 1); assert.deepEqual(plain(D.perEvent.NFP), plain(E.S.newsEngine.perEvent.NFP)); assert.equal(D.perEvent.FOMC.maxMove, 40, 'set by hand'); assert.deepEqual([D.perEvent.FOMC.minMove, D.perEvent.FOMC.fakeoutProb, D.perEvent.FOMC.reversalProb, D.perEvent.FOMC.spreadMul, D.perEvent.FOMC.duration], [2, .6, 0, 9.5, 25]);
  D.perEvent.NFP.twoWayProb = .55; const S2 = device({ ...was, newsEngine: plain(D) }).S; assert.equal(S2.newsEngine.perEvent.NFP.twoWayProb, .55, 'chosen after that: kept');
});

// the page's form on a stand-in of the document: fields with their captions
function form(over = {}, { silent } = {}) {
  const S = { account: { balance: 10000, initialBalance: 10000, currency: 'USD' }, symbol: { contractSize: 100, leverage: 2000 }, ui: {}, manual: { enabled: false }, day: { elapsedMs: 6e6 }, regime: { ageMs: 9e6 },
    trading: { commissionType: 'usd_per_lot', commission: 6, slippageOn: true, swapLong: -25, swapShort: 5, tripleSwapDay: 3, stopOutLevel: 50, marginCallLevel: 100 },
    market: { dayDurationMin: 240, intradayNoise: 1, regimeDriftScale: 1, macroBull: 1, volClusterPersist: .992, ticksPerSecond: 2, timeScale: 1, normalSlippage: .03, forceOpen: false, dayVolProbs: { LOW: .5 } },
    newsEngine: { newsBreaksRegimeProb: .4, tickHzNewsMin: 20, tickHzNewsMax: 50, perEvent: { FOMC: { minMove: 2, maxMove: 600, upProb: .45, downProb: .45, twoWayProb: .55, fakeoutProb: .6, reversalProb: 0, duration: 25, spreadMul: 9.5, slipMul: 5, allowExtreme: true } } } };
  const T = S.trading, M = S.market, NE = S.newsEngine, c = NE.perEvent.FOMC, v = { set_bal: '10,000.00', set_cs: 100, set_lev: 2000, set_ctype: T.commissionType, set_comm: 6, set_slon: 'true', set_swl: -25, set_sws: 5, set_3day: 3, set_so: 50, set_mc: 100, set_ddur: 240, set_inoise: 1, set_rds: 1, set_mb: 1,
    set_vcp: .992, set_tps: 2, set_ts: 1, set_nsl: .03, set_fo: 'false', set_dv_LOW: .5, set_god: 'false', set_nbr: .4, set_nhmin: 20, set_nhmax: 50 };
  for (const k in c) v['ne_FOMC_' + k] = c[k];
  const els = {}, toasts = [], done = []; for (const k in v) { const e = els[k] = { value: String(over[k] ?? v[k]), dataset: {} }; e.closest = () => ({ querySelector: () => ({ textContent: 'поле ' + k }) }); } els.set_bal.dataset.orig = '10,000.00';
  const ctx = vm.createContext({ S, XC: {}, document: { getElementById: id => els[id] || null }, L, toast: (k, m) => toasts.push(k + ' ' + m), fmt: (x, d) => Number(x).toFixed(d), simSpeed: () => 1, roundTo: (x, d) => Math.round(x * 10 ** d) / 10 ** d, clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
    recalcAccount() {}, lockLotLimits() {}, restartLoop() {}, saveNow() {}, render: () => done.push('render'), nav: x => done.push('nav ' + x), TIME_SCALES: [1, 2, 5, 10], DAYVOL_ORDER: ['LOW'], dayVolProbDefaults: () => ({ LOW: .5 }), NEWS_TYPES: ['FOMC'], NEWS_LABEL: { FOMC: 'FOMC' }, B: () => S, acctView: () => '1',
    accountFunds: (a, x) => { done.push(a + ' ' + x); S.account.balance = x; return { ok: true }; } });
  vm.runInContext(fn('function parseNumInput(s, mode, sym){') + section('function num(id, def){', 'function forceRollover(){'), ctx);
  return { S, toasts, done, els, save: () => ctx.saveSettingsFromForm(silent), apply() { ctx.saveSettingsFromForm(true); ctx.applyNewBalance(); } };
}

test('a negative balance, or one that is no number, is refused with a word: nothing is taken, no position closed (81, 212)', () => {
  for (const [typed, say] of [['-500', /отрицательным/], ['abc', /неверный баланс/], ['', /неверный баланс/]]) {
    const a = form({ set_bal: typed }); a.apply(); assert.equal(a.S.account.balance, 10000, typed); assert.deepEqual(a.done, []); assert.equal(a.toasts.filter(t => /^r Не сохранено/.test(t)).length, 1, 'said once'); assert.match(a.toasts.at(-1), say);
    const s = form({ set_bal: typed }); s.save(); assert.equal(s.S.account.balance, 10000); assert.ok(s.toasts.some(t => /^r Не сохранено/.test(t) && say.test(t)), 'by «Сохранить» as well');
  }
  const ok = form({ set_bal: '2500' }); ok.apply(); assert.deepEqual(ok.done, ['set 2500', 'nav markets']);
  const zero = form({ set_bal: '0' }); zero.apply(); assert.deepEqual(zero.done, ['set 0', 'nav markets'], 'nought by one\'s own hand');
  const as = form(); as.S.account.balance = 10250; as.apply(); assert.deepEqual(as.done, ['set 10250', 'nav markets'], 'the field untouched: the balance of now, not of when the page was drawn');
});

test('a number out of its bounds becomes the nearest one and is named; what cannot be read is refused and named (199)', () => {
  const f = form({ set_vcp: '5', set_mb: '99', set_nsl: '-3', set_nhmax: '900', set_dv_LOW: '45', set_comm: 'abc', ne_FOMC_duration: '90', ne_FOMC_upProb: '7' }); f.save(); const M = f.S.market;
  assert.deepEqual([M.volClusterPersist, M.macroBull, M.normalSlippage, f.S.newsEngine.tickHzNewsMax, M.dayVolProbs.LOW, f.S.trading.commission, f.S.newsEngine.perEvent.FOMC.duration, f.S.newsEngine.perEvent.FOMC.upProb], [.999, 5, 0, 120, 1, 6, 28, 1]);
  const cut = f.toasts.find(t => /Вне границ/.test(t)); assert.match(cut, /поле set_mb 5 · поле set_vcp 0\.999 · поле set_nsl 0 · \+4$/); assert.match(f.toasts.find(t => /Не сохранено/.test(t)), /поле set_comm: не число/);
  const ok = form({ set_rds: '0', set_mb: '0', set_nbr: '0' }); ok.save(); assert.deepEqual([ok.S.market.regimeDriftScale, ok.S.market.macroBull, ok.S.newsEngine.newsBreaksRegimeProb], [0, 0, 0]); assert.ok(!ok.toasts.some(t => /Вне границ|Не сохранено/.test(t)));
  const one = form({ ne_FOMC_slipMul: '99' }); one.save(); assert.match(one.toasts.at(-1), /^o Вне границ, взято ближайшее: FOMC: поле ne_FOMC_slipMul 40$/, 'a card\'s field with its event');
});

test('another length of the trading day: the day and the regime keep the share of theirs they have run (77, 147)', () => {
  const f = form({ set_ddur: '60' }); f.save(); assert.deepEqual([f.S.market.dayDurationMin, f.S.day.elapsedMs, f.S.regime.ageMs], [60, 1.5e6, 2.25e6]);
  const g = form({ set_ddur: '600' }); g.save(); assert.equal(g.S.day.elapsedMs / 60000 / 600, 6e6 / 60000 / 240); const same = form(); same.save(); assert.equal(same.S.day.elapsedMs, 6e6);
});

test('typed and not saved: the numbers, the open card and the owner\'s key outlive a redraw; a balance typed for one account is not another\'s (76)', () => {
  const page = () => { const mk = (id, v, o = {}) => ({ id, tagName: 'INPUT', type: 'text', value: v, defaultValue: v, dataset: {}, closest: s => (o.lock && s === '#lockCard' ? {} : null), ...o });
    const f = [mk('set_bal', '10,000.00', { dataset: { acct: '1' } }), mk('ne_CPI_minMove', '3'), mk('set_tps', '2'), mk('ownerKey', '', { lock: true }), { id: 'set_lev', tagName: 'SELECT', type: 'select-one', value: '2000', dataset: {}, closest: () => null, options: [{ selected: true, defaultSelected: true }, { selected: false, defaultSelected: false }] }];
    const p = { f, d: [{ open: false }, { open: false }], lock: { id: 'lockCard', firstChild: null, replaceWith(x) { p.lock = x; } } }; p.querySelectorAll = q => (q === 'details' ? p.d : f); return p; };
  let cur = page(); const c = vm.createContext({ app: () => cur, document: { getElementById: id => (id === 'lockCard' ? cur.lock : cur.f.find(e => e.id === id) || null) } }); vm.runInContext(fn('function formTake(){') + fn('function formGive(k){'), c);
  const old = cur; old.f[0].value = '12000'; old.f[1].value = '70'; old.f[2].value = '55'; old.f[4].options[0].selected = false; old.f[4].options[1].selected = true; old.f[4].value = '100'; old.d[1].open = true; old.lock.firstChild = {}; const lock = old.lock;
  const k = c.formTake(); cur = page(); c.formGive(k);
  assert.deepEqual(cur.f.map(e => e.value), ['12000', '70', '2', '', '100'], 'the tick rate is the engine\'s: it acts at once'); assert.deepEqual(cur.d.map(d => d.open), [false, true]); assert.equal(cur.lock, lock, 'the site\'s card itself, its key in it');
  cur = page(); cur.f[0].dataset.acct = '2'; c.formGive(k); assert.equal(cur.f[0].value, '10,000.00');
  const r = section('function render(){', '\n}\n'); assert.match(r, /const form = t === "settings" && _renderKey === screenKey/); assert.ok(r.indexOf('if(form) formGive(form);') > 0 && r.indexOf('if(form) formGive(form);') < r.indexOf('\n  bindScreen();'), 'given back before the page is bound');
  assert.match(html, /sb\.dataset\.orig = sb\.defaultValue === undefined \? sb\.value : sb\.defaultValue;/, 'a balance typed before is still an edit');
});
