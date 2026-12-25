// 2026-12-14 audit, the interaction fixes: «Сохранить настройки» (stale balance, validation, currency, mirrors),
// the TPS / accelerator controls on a mirror, and a tap on «Мой cTrader» while its calendar is open.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end, from) {
  const f = from ? source.indexOf(from) : 0, a = source.indexOf(start, f), b = source.indexOf(end, a + start.length);
  assert.ok(f >= 0 && a >= 0 && b > a, `Source section exists: ${start}`);
  if(!from) assert.equal(source.indexOf(start, a + 1), -1, `Source section is unique: ${start}`);
  return source.slice(a, b);
}
// a top-level function, up to its closing brace
const fn = start => { const a = source.indexOf(start), b = source.indexOf('\n}\n', a); assert.ok(a >= 0 && b > a, start); return source.slice(a, b + 3); };
const saveSettings = section('function saveSettingsFromForm(silent){', 'function applyNewBalance(){');
const settingsBind = section('act("savesettings", ()=> saveSettingsFromForm());', 'if(document.getElementById("lockCard"))');
const tpsBind = section('// ---- ticks-per-second: live control', 'act("runnewstests"');
const timeScale = fn('function setTimeScale(v, quiet){');
const navEnd = section('const end = (e, go) => {', 'bar.onpointerdown = e => {', 'function navBind(bar){');
const navFns = fn('function nav(tab, subtab){') + source.slice(source.indexOf('function navTo(tab){'), source.indexOf('\n', source.indexOf('function navTo(tab){')) + 1);
const L = (m, ...v) => v.length ? String(m).replace(/\{(\d)\}/g, (_, n) => v[n]) : m;
const plain = v => JSON.parse(JSON.stringify(v));

function el(value) { return { value: String(value), dataset: {}, classList: { toggle() {} } }; }
// the settings form as screenSettings draws it, after bindScreen stamped the balance field
function form(S, over = {}) {
  const T = S.trading, M = S.market, sym = S.symbol, A = S.account;
  const v = {
    set_bal: A.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), set_cur: A.currency,
    set_cs: sym.contractSize, set_lev: sym.leverage, set_ctype: T.commissionType, set_comm: T.commission, set_slon: String(T.slippageOn),
    set_swl: T.swapLong, set_sws: T.swapShort, set_3day: T.tripleSwapDay, set_so: T.stopOutLevel, set_mc: T.marginCallLevel,
    set_ddur: M.dayDurationMin, set_inoise: M.intradayNoise, set_rds: M.regimeDriftScale, set_mb: M.macroBull, set_vcp: M.volClusterPersist,
    set_tps: M.ticksPerSecond, set_ts: M.timeScale, set_nsl: M.normalSlippage, set_fo: String(M.forceOpen), set_god: 'false',
    set_nbr: S.newsEngine.newsBreaksRegimeProb, set_nhmin: S.newsEngine.tickHzNewsMin, set_nhmax: S.newsEngine.tickHzNewsMax,
  };
  const els = {};
  for(const k in v) els[k] = el(v[k]);
  els.set_bal.dataset.orig = els.set_bal.value;
  for(const k in over) els[k].value = String(over[k]);
  return els;
}
function settingsCtx({ follower = false } = {}) {
  const toasts = [], calls = [];
  const S = {
    account: { balance: 10000, initialBalance: 10000, currency: 'USD' },
    symbol: { contractSize: 100, leverage: 2000 },
    trading: { commissionType: 'usd_per_lot', commission: 3.5, slippageOn: true, swapLong: -1, swapShort: .5, tripleSwapDay: 3, stopOutLevel: 50, marginCallLevel: 100 },
    market: { dayDurationMin: 60, intradayNoise: 1, regimeDriftScale: 1, macroBull: 1, volClusterPersist: .95, ticksPerSecond: 8, timeScale: 1, normalSlippage: .5, forceOpen: false, dayVolProbs: { calm: .5 } },
    newsEngine: { newsBreaksRegimeProb: .3, tickHzNewsMin: 20, tickHzNewsMax: 60, perEvent: {} },
    manual: { enabled: false, frozen: false }, ui: {},
  };
  const ctx = {
    S, XC: { follower }, els: {}, console,
    document: { getElementById: id => ctx.els[id] || null },
    num(id, def) { const e = ctx.els[id]; const v = parseFloat(((e && e.value) || '').replace(/[\s,]/g, '')); return isFinite(v) ? v : def; },
    parseNumInput: s => parseFloat(String(s).replace(/[\s,]/g, '')), fieldName: id => id,
    L, toast: (k, m) => toasts.push([k, m]), fmt: (v, d) => Number(v).toFixed(d), simSpeed: () => 1,
    roundTo: (v, d) => Math.round(v * 10 ** d) / 10 ** d, clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    recalcAccount() {}, lockLotLimits() {}, restartLoop() {}, render() {},
    saveNow: () => calls.push('saveNow'), xcPushState: () => calls.push('push'),
    TIME_SCALES: [1, 2, 5, 10], DAYVOL_ORDER: ['calm'], dayVolProbDefaults: () => ({ calm: .5 }), NEWS_TYPES: [],
  };
  vm.createContext(ctx);
  vm.runInContext(saveSettings, ctx);
  return { ctx, S, toasts, calls };
}
const click = {};   // the button's MouseEvent, as act("savesettings", saveSettingsFromForm) passes it

test('a plain save keeps a balance that a TP / SL / commission moved while the settings screen was open', () => {
  const { ctx, S } = settingsCtx();
  ctx.els = form(S, { set_tps: 12 });          // drawn at 10,000.00
  S.account.balance = 10250;                    // a TP closes +$250 while the screen stays open
  ctx.saveSettingsFromForm(click);
  assert.equal(S.account.balance, 10250, 'the realised P/L survives');
  assert.equal(S.account.initialBalance, 10000, 'the stats baseline is not reset');
  assert.equal(S.market.ticksPerSecond, 12, 'the setting that was changed is saved');
});

test('a balance the user typed is still applied, and a second save after a TP keeps the new balance', () => {
  const { ctx, S } = settingsCtx();
  ctx.els = form(S, { set_bal: '12000' });
  ctx.saveSettingsFromForm(click);
  assert.equal(S.account.balance, 12000);
  assert.equal(S.account.initialBalance, 12000);
  S.account.balance = 12500;                    // a TP after the first save, the screen not redrawn
  ctx.saveSettingsFromForm(click);
  assert.equal(S.account.balance, 12500, 'the same typed text is no new edit');
});

test('without the bindScreen stamp the old comparison with the live balance is kept', () => {
  const { ctx, S } = settingsCtx();
  ctx.els = form(S, { set_bal: '9000' });
  delete ctx.els.set_bal.dataset.orig;
  ctx.saveSettingsFromForm(click);
  assert.equal(S.account.balance, 9000);
});

test('bindScreen stamps the balance field with the value it was drawn with', () => {
  const handlers = {}, calls = [];
  const bal = el('10,000.00');
  const ctx = { XC: { follower: false }, document: { getElementById: id => id === 'set_bal' ? bal : null },
    act: (name, f) => { handlers[name] = f; }, saveSettingsFromForm: s => calls.push(['save', s]), applyNewBalance: () => calls.push(['apply']) };
  vm.createContext(ctx);
  vm.runInContext(settingsBind, ctx);
  assert.equal(bal.dataset.orig, '10,000.00');
  handlers.applybalance();
  assert.deepEqual(calls, [['save', true], ['apply']], 'the leader saves the form, then applies the balance');
  calls.length = 0; ctx.XC.follower = true;
  handlers.applybalance();
  assert.deepEqual(calls, [['apply']], 'a mirror sends only the balance (an accountFunds op)');
});

test('contract size, commission and stop-out / margin-call levels: invalid values are refused, the old ones kept', () => {
  for(const [over, field] of [
    [{ set_cs: 0 }, 'contractSize'], [{ set_cs: -100 }, 'contractSize'], [{ set_comm: -5 }, 'commission'],
    [{ set_so: 500, set_mc: 20 }, 'levels'], [{ set_so: 0 }, 'levels'], [{ set_so: -10, set_mc: -5 }, 'levels'], [{ set_so: 100, set_mc: 100 }, 'levels'],
  ]){
    const { ctx, S, toasts } = settingsCtx();
    ctx.els = form(S, { ...over, set_swl: -2 });
    ctx.saveSettingsFromForm(click);
    assert.equal(S.symbol.contractSize, 100, JSON.stringify(over));
    assert.equal(S.trading.commission, 3.5, JSON.stringify(over));
    assert.equal(S.trading.stopOutLevel, 50, JSON.stringify(over));
    assert.equal(S.trading.marginCallLevel, 100, JSON.stringify(over));
    assert.equal(S.trading.swapLong, -2, 'the valid fields of the same save are applied');
    const r = toasts.filter(t => t[0] === 'r');
    assert.equal(r.length, 1, 'one refusal toast, even on a silent save: ' + JSON.stringify(over));
    assert.match(r[0][1], /^Не сохранено: /);
    assert.match(r[0][1], field === 'contractSize' ? /размер контракта/ : field === 'commission' ? /комиссия/ : /Stop Out/);
  }
  const { ctx, S, toasts } = settingsCtx();
  ctx.els = form(S, { set_cs: 50, set_comm: 0, set_so: 30, set_mc: 80 });
  ctx.saveSettingsFromForm(click);
  assert.deepEqual([S.symbol.contractSize, S.trading.commission, S.trading.stopOutLevel, S.trading.marginCallLevel], [50, 0, 30, 80]);
  assert.equal(toasts.length, 0);
});

// 2026-12-15 (two accounts, their currencies): an account's currency is chosen when it is made and never changes - the
// settings card shows it read-only, and a save never takes one typed (the free-text field of 2026-12-14 is gone)
test('the currency is fixed at the account\'s creation: a settings save never changes it', () => {
  for(const typed of ['EUR', '₴', 'грн', 'USDT', '  GBP ', '', '"><img src=x onerror=alert(1)>', 'US D', 'VERYLONGCODE']){
    const { ctx, S, toasts } = settingsCtx();
    S.account.currency = 'UAH';
    ctx.els = form(S, { set_cur: typed, set_tps: 11 });
    ctx.saveSettingsFromForm(click);
    assert.equal(S.account.currency, 'UAH', JSON.stringify(typed));
    assert.equal(S.market.ticksPerSecond, 11, 'the rest of the form is saved');
    assert.equal(toasts.filter(t => t[0] === 'r').length, 0, 'nothing refused for a field that is not read');
  }
  // the card without any currency field (the read-only row): the save runs as before
  const { ctx, S, toasts } = settingsCtx();
  ctx.els = form(S, { set_tps: 9, set_bal: '12000' }); delete ctx.els.set_cur;
  ctx.saveSettingsFromForm(click);
  assert.equal(S.market.ticksPerSecond, 9);
  assert.equal(S.account.balance, 12000, 'the balance field still applies');
  assert.equal(S.account.currency, 'USD');
  assert.equal(toasts.length, 0);
});

// review 2026-12-15 (ui-F1): the field knows the account it was drawn for (data-acct); one removed on another device meanwhile
// made the sum typed for it the first account's balance
test('a balance typed for an account removed meanwhile is not applied to the one shown now', () => {
  const { ctx, S } = settingsCtx();
  ctx.acctView = () => '1'; ctx.B = () => S;
  ctx.els = form(S, { set_bal: '5000000', set_tps: 9 }); ctx.els.set_bal.dataset.acct = 'a-gone';
  ctx.saveSettingsFromForm(click);
  assert.equal(S.account.balance, 10000, 'not taken');
  assert.equal(S.market.ticksPerSecond, 9, 'the rest of the form is saved');
  ctx.els = form(S, { set_bal: '12000' }); ctx.els.set_bal.dataset.acct = '1';
  ctx.saveSettingsFromForm(click);
  assert.equal(S.account.balance, 12000, 'its own account: applied');
});

test('on a mirror the simulator settings are refused and nothing changes locally', () => {
  const { ctx, S, toasts, calls } = settingsCtx({ follower: true });
  ctx.els = form(S, { set_bal: '50000', set_lev: 100, set_comm: 7, set_tps: 3, set_cur: 'EUR' });
  const before = plain(S);
  ctx.saveSettingsFromForm(click);
  assert.deepEqual(plain(S), before);
  assert.deepEqual(calls, [], 'nothing saved or pushed');
  assert.deepEqual(toasts, [['o', 'Рынок ведёт другое устройство']]);
});

test('the accelerator on a mirror is refused; on the leader it still switches', () => {
  const toasts = [], ticks = [];
  const ctx = { S: { market: { timeScale: 1 } }, XC: { follower: true }, TIME_SCALES: [1, 2, 5, 10], L, toast: (k, m) => toasts.push([k, m]),
    restartNormalTicks: () => ticks.push(1), saveNow() {}, xcPushState() {},
    document: { getElementById: () => null, querySelectorAll: () => [] } };
  vm.createContext(ctx);
  vm.runInContext(timeScale, ctx);
  ctx.setTimeScale('5');
  assert.equal(ctx.S.market.timeScale, 1);
  assert.deepEqual(ticks, []);
  assert.deepEqual(toasts, [['o', 'Рынок ведёт другое устройство']]);
  ctx.XC.follower = false; toasts.length = 0;
  ctx.setTimeScale('5');
  assert.equal(ctx.S.market.timeScale, 5);
  assert.equal(ticks.length, 1);
  assert.equal(toasts[0][0], 'o');
  assert.notEqual(toasts[0][1], 'Рынок ведёт другое устройство');
});

test('the TPS slider and presets on a mirror put the controls back, with one toast a gesture', () => {
  const toasts = [], saves = [];
  const numI = el(8), sld = Object.assign(el(8), { setAttribute(k, v) { assert.equal(k, 'aria-valuetext'); sld.told = v; } }), valEl = { textContent: '8.0' }, preset = { dataset: { tps: '15' }, classList: { toggle() {} } };
  let now = 1000;
  const ctx = { S: { market: { ticksPerSecond: 8 } }, XC: { follower: true }, L, toast: (k, m) => toasts.push([k, m]),
    fmt: (v, d) => Number(v).toFixed(d), clamp: (v, a, b) => Math.min(b, Math.max(a, v)), restartNormalTicks() {}, save: () => saves.push(1),
    performance: { now: () => now }, lgsBind: (e, v0, live, kept, n) => { assert.equal(n, 199); Object.assign(e, { at: Math.round(v0), live, kept, _put: v => { e.at = Math.round(v); } }); },   // (steps of 0.1 from 0.1)
    root: { querySelectorAll: q => q === '[data-tps]' ? [preset] : [] },
    document: { activeElement: null, getElementById: id => ({ set_tps: numI, set_tps_slider: sld, tpsVal: valEl })[id] || null } };
  vm.createContext(ctx);
  vm.runInContext(fn('function parseNumInput(s, mode, sym){') + tpsBind, ctx);
  assert.equal(sld.at, 79); sld.at = 149; sld.live(149);
  now += 16; sld.at = 159; sld.kept(159);
  assert.equal(ctx.S.market.ticksPerSecond, 8);
  assert.equal(sld.at, 79, 'the slider is put back');
  assert.equal(String(numI.value), '8');
  assert.equal(saves.length, 0);
  assert.deepEqual(toasts, [['o', 'Рынок ведёт другое устройство']], 'one toast for the whole drag');
  now += 2000; preset.onclick();
  assert.equal(ctx.S.market.ticksPerSecond, 8);
  assert.deepEqual(toasts.map(t => t[1]), ['Рынок ведёт другое устройство', 'Рынок ведёт другое устройство'], 'no «Частота тиков» toast');
  ctx.XC.follower = false; toasts.length = 0;
  preset.onclick();
  assert.equal(ctx.S.market.ticksPerSecond, 15);
  assert.equal(saves.length, 1);
  assert.match(toasts[0][1], /Частота тиков/);
  numI.value = '2,5'; numI.onchange();                                 // a typed decimal comma (2026-12-14: it was read as 2)
  assert.equal(ctx.S.market.ticksPerSecond, 2.5); assert.equal(sld.at, 24, 'the slider follows it'); assert.equal(sld.told, '2.5', 'and says the value, not the number of its step'); sld.live(199); assert.equal(ctx.S.market.ticksPerSecond, 20); sld.kept(0); assert.equal(ctx.S.market.ticksPerSecond, .1);
});

function navCtx(ui) {
  const navs = [];
  const ctx = {
    S: { ui }, NB: { drag: null }, NAV_TABS: ['markets', 'chart', 'positions', 'more', 'prefs'], NAV_N: 5, NAV_ORDER: ['markets', 'chart', 'positions', 'more', 'prefs'],
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)), navIndexOf: t => ctx.NAV_TABS.indexOf(t), navGo() {}, tapTick() {},
    performance: { now: () => 5 }, document: { querySelector: () => null }, _navByDrop: 0, _navDir: 0,
    closeModal() {}, render: () => navs.push(ctx.S.ui.tab), save() {},
  };
  vm.createContext(ctx);
  vm.runInContext(navFns + navEnd + '\nglobalThis.end = end;', ctx);
  const tap = i => { ctx.NB.drag = { id: 1, u: i }; ctx.end({ pointerId: 1 }, true); };
  return { ctx, navs, tap };
}

test('a tap on «Мой cTrader» while its calendar is open goes back to its page', () => {
  const { ctx, navs, tap } = navCtx({ tab: 'more', moreView: 'calendar' });
  tap(3);
  assert.equal(ctx.S.ui.tab, 'more');
  assert.equal(ctx.S.ui.moreView, null);
  assert.deepEqual(navs, ['more']);
  tap(3);                                        // on its own page: nothing to rebuild
  assert.deepEqual(navs, ['more']);
});

test('the other same-tab taps are unchanged', () => {
  const m = navCtx({ tab: 'markets', marketOpen: true });
  m.tap(0);
  assert.equal(m.ctx.S.ui.marketOpen, false, '«Рынки» on an instrument → the watchlist');
  assert.deepEqual(m.navs, ['markets']);
  m.tap(0);
  assert.deepEqual(m.navs, ['markets']);
  const c = navCtx({ tab: 'chart', moreView: 'calendar' });
  c.tap(1);
  assert.deepEqual(c.navs, [], 'the calendar left open under «Мой cTrader» does not make other tabs rebuild');
  c.tap(3);
  assert.deepEqual(c.navs, ['more']);
  assert.equal(c.ctx.S.ui.moreView, null);
});

test('every new settings message has its four translations', () => {
  for(const k of ['Не сохранено: {0}', 'валюта — только буквы, цифры или знак валюты', 'размер контракта должен быть больше 0',
    'комиссия не может быть отрицательной', 'Stop Out должен быть больше 0 и ниже Margin Call', 'Рынок ведёт другое устройство']){
    const m = new RegExp('\\n' + JSON.stringify(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\[("[^"\\n]*",){3}"[^"\\n]*"\\],?\\n').exec(source);
    assert.ok(m, 'I18N entry: ' + k);
  }
});
