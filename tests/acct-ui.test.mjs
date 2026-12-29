// TWO TRADING ACCOUNTS PER LOGIN (2026-12-15): the account screens on top of the data layer. The engine core of
// public/index.html runs in a vm with the real UI pieces cut out beside it - «Мой cTrader»'s account menu, «Новый счёт»,
// «Сведения о счёте», the pill and the drawer's name, the settings «Счёт» card, the long P/L figures - over a stub screen
// (a sheet is the markup it was given, its fields the ones that markup names). It checks the menu's rows, the create
// sheet's checks and round sums per currency, the display rule (the balance's figures carry the mark, a trade's do not),
// the read-only currency row and that every new word is translated.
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
const line = start => section(start, '\n');
const core = section('const LS_LEGACY =', '/* =========================================================================\n   UI');
const ui = [
  line('function escHtml(s){'),
  section('const CUR_IC = {', '/* open positions on XAUUSD'),
  section('function mcMenu(key, anchor, items, w){', 'function mcSoonToast(){'),
  section('function mcAcctItems(){', '// «Поделиться статистикой»: the original makes'),
  section('function openAccInfo(){', '/* ---------- THE DEAL'),
  section('const mcBalCls =', 'function mcWalletRow(){'),
  section('function screenMore(){', '// a menu poured out of one of the card'),
  section('function appMenuMarkup(){', '/* THE DRAWER COMES IN'),
  section('function plTxt(x){', 'function posRow(p){'),
  section('function posRow(p){', '\n}\n') + '\n}\n',
  section('function sortedPositions(){', '\n}\n') + '\n}\n',
  section('function listPositions(){', '\n}\n') + '\n}\n',
  section('function accountFunds(action, amount){', "// the watchlist's top bar"),
  section('function tjSummary(r, stopped){', '/* SIMULATION ACCELERATOR'),
  section('const _xcPtrs = new Map();', '{ const up = e =>'),
  section('function openPosDetail(id){', '\nfunction modifyPending('),
].join('\n');
// the settings card «Счёт», as screenSettings writes it (its own F helper and its account)
const setCard = section('    <div class="card"><h3>${L("Счёт")}', '    <div class="card"><h3>${L("Инструмент — XAUUSD")}');
const setF = line('  const F = (id,label,val,hint)=>');
const mcLive = section('  const mb = document.getElementById("mcBal");', '  setTxt("chBid"');
const T0 = Date.UTC(2026, 9, 22, 12);                                  // a Thursday noon
const UAH = 45.24;

/* a stub element: what the sheets' code reads and writes */
function el(props = {}) {
  const cls = new Set(props.cls || []);
  const e = {
    value: '', textContent: '', dataset: {}, onclick: null, attrs: {}, listeners: {}, focus() {},
    classList: {
      add: c => cls.add(c), remove: (...c) => c.forEach(x => cls.delete(x)), contains: c => cls.has(c),
      toggle: (c, on) => { if (on === undefined ? !cls.has(c) : on) cls.add(c); else cls.delete(c); },
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
    fire(t, ev = {}) { for (const f of this.listeners[t] || []) f(ev); },
    click() { if (this.onclick) this.onclick({ currentTarget: this }); },
  };
  delete props.cls;
  Object.assign(e, props); e.cls = cls;
  return e;
}
const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/* a sheet from its markup: the fields by id, the currency chips, the round sums */
function sheetOf(html) {
  const ids = {};
  for (const m of html.matchAll(/<(\w+)([^>]*?)\bid="([^"]+)"([^>]*)>([^<]*)/g)) {
    const attrs = m[2] + m[4], v = /value="([^"]*)"/.exec(attrs);
    ids[m[3]] = el({ id: m[3], tag: m[1], value: v ? unesc(v[1]) : '', textContent: m[5] });
  }
  const chips = [...html.matchAll(/<button[^>]*data-acccur="(\w+)"([^>]*)>/g)].map(m => el({ dataset: { acccur: m[1] }, cls: /class="on"/.test(m[0]) ? ['on'] : [] }));
  const quick = [...html.matchAll(/<button type="button" data-afq="([^"]+)"([^>]*)>([^<]*)<\/button>/g)].map(m => el({ dataset: { afq: m[1] }, textContent: m[3], cls: /class="on"/.test(m[2]) ? ['on'] : [] }));
  const quickBox = el({ querySelectorAll: s => s === '[data-afq]' ? quick : [] });
  const m = el({
    html, ids, chips, quick,
    querySelector: s => s === '.acn-quick' ? quickBox : null,
    querySelectorAll: s => s === '[data-acccur]' ? chips : s === '[data-afq]' ? quick : [],
  });
  return m;
}

function harness({ uid = 'user-42', follower = false } = {}) {
  let seed = 0x5eed1234;
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const toasts = [], sheets = [], closed = [], menus = [], storage = new Map(), posted = [];
  const ctx = {
    Math: math, console, window: {}, location: { hostname: 'localhost' }, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1,
    clearInterval() {}, requestAnimationFrame: () => 1, performance, innerWidth: 412, innerHeight: 915,
    localStorage: { getItem: k => storage.has(k) ? storage.get(k) : null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    XC: { token: 't', follower, uid, sid: 'device-' + uid, email: 'denis@example.test' }, modalEl: null, sheetArmed: () => true, setTxt() {},
    L: (m, ...a) => String(m).replace(/\{(\d+)\}/g, (_, n) => a[n]),
    toast: (k, m) => toasts.push([k, m]), ordTypeName: v => v, render() {}, xcPushState() {},
    xcSession: () => ({}), xcSessionCurrent: () => true, alertAdd() {}, alertDel() {},
    xcApi: (method, url, body) => { posted.push(JSON.parse(JSON.stringify(body))); return Promise.resolve({ queued: true }); },
    SYMS: ['XAUUSD', 'EURUSD', 'BOOM1000'], LANG: 'en', DUR_U: { ru: ['д', 'ч', 'м', 'с'], en: ['d', 'h', 'm', 's'] },
    fetch() { throw new Error('no network in these tests'); },
    // the screen: a sheet is its markup, its fields the ones it names
    openSheet(html) { const m = sheetOf(html); sheets.push(m); ctx.modalEl = m; ctx.document._ids = m.ids; },
    closeModal(now) { closed.push(now === true); ctx.modalEl = null; },
    confirmSheet(o, yes) { sheets.push({ confirm: o, yes }); },
    lqMenu(key, anchor, o) { menus.push({ key, anchor, o }); }, lqTick: on => `<i class="lq-ck">${on ? 'V' : ''}</i>`,
    lqMenuClose(key, now, then) { menus.push({ close: key, now, then }); },
    document: { _ids: {}, body: { classList: { toggle() {} } }, getElementById(id) { return this._ids[id] || null; } },
    xcLogoSVG: () => '<svg class="logo"></svg>', mcIc: () => '', mcSoon: () => '', MC_TILE: { copy: '', algo: '', plug: '' }, MC_GEAR: '',
    WALLET_SOON: true, walletFmt: String, mcWalletRow: () => '', amRow: () => '', AM_PROF: '', X_ICON: 'x', symCell: s => `<span>${s}</span>`,
    sideArrow: s => s, lotsTxt: v => v + ' лота', MC_NAME: 'Denis Goldman', mcInitials: () => 'DG', symIconSVG: () => '<svg></svg>',
  };
  vm.createContext(ctx);
  vm.runInContext(core + '\n' + ui + `
    save = () => {}; saveNow = () => {};
    slippage = () => 0;
    globalThis.E = {
      init(){
        const real = Date.now; Date.now = () => ${T0};
        try{ S = DEFAULTS(); seedMarket(); } finally { Date.now = real; }
        delete S.genTo; S.market.forceOpen = true; S.trading.slippageOn = false;
        S.simClock = ${T0}; S.lastSimDay = simDateStr(S.simClock);
        Object.assign(S.price, { bid: 4700, ask: 4700.22, mid: 4700.11, spread: .22 });
        S.ins.EURUSD.price = Object.assign(S.ins.EURUSD.price || {}, { bid: 1.1, ask: 1.1002, mid: 1.1001, spread: .0002 });
        acctMigrate(); recalcAccount(S);
        return S;
      },
      S: () => S, openPosition, closePosition, acctCreate, acctList, acctMeta, acctView, setAcctView, B, curOf, accMoney, curScale,
      mcAcctItems, mcMenu, openAccNew, acnMarkup, acnPresets, acnShort, openAccInfo, screenMore, appMenuMarkup, posRow, plTxt, plFit, plWide, listPositions, dlCls,
      curIconSVG, CUR_ORDER, ACCT_NAME0, ACCT_NAME_MAX, PRIMARY_ACCT,
      set: v => { S = v; }, stateJSON, migrateState, acctFundsModal, accountFunds, acctShownCheck, tjSummary, simBefore, simSummary, acctTick, xcSafeRender,
      openPosDetail, posMetrics, accSigned,
      setCard(){ const F = ${setF.trim().replace(/^const F = /, '').replace(/;\s*\/\/.*$/, '')}; const A = B().account; return \`${setCard.replaceAll('`', '\\`')}\`; },
      mcLive(){ ${mcLive} },
    };`, ctx);
  ctx.E.init();
  return { E: ctx.E, ctx, toasts, sheets, closed, menus, storage, posted };
}
// a second account in hryvnias, shown on this device
function withUAH(h, balance = 10000 * 100, name = 'Гривневый') {
  const meta = h.E.acctCreate({ name, cur: 'UAH', balance });
  assert.ok(meta, 'made');
  h.toasts.length = 0;
  return meta;
}

/* ---------------- «Мой cTrader»'s account menu ---------------- */
test('the account menu: one row per account - coin, name, «№… · Live · code», its own balance with its mark, the shown one ticked', () => {
  const h = harness(), { E } = h;
  let items = E.mcAcctItems();
  assert.equal(items.length, 4, 'one account, a separator, «Сведения о счёте», «Добавить счёт»');
  const p = E.acctMeta('1');
  assert.equal(items[0].t, 'Denis Goldman');
  assert.equal(items[0].s, `№${p.no} · Live · USD`);
  assert.equal(items[0].b, '$10,000.00');
  assert.ok(items[0].on && items[0].ck === true && items[0].later, 'the shown one ticked; a pick waits for the drop');
  assert.match(items[0].ic, /<svg[^>]*><circle[^>]*fill="#26397c"\/><text[^>]*>\$<\/text><\/svg>/, 'the dollar coin');
  assert.equal(items[1], '-');
  assert.equal(items[2].t, 'Сведения о счёте');
  assert.equal(items[3].t, 'Добавить счёт'); assert.equal(items[3].b, '+'); assert.ok(!items[3].off, '«Добавить счёт» is live with one account (no «Скоро»)');
  assert.ok(!JSON.stringify(items).includes('Скоро'));

  const uah = withUAH(h, 452400);
  items = E.mcAcctItems();
  assert.equal(items.length, 5, 'two rows now');
  assert.deepEqual([items[0].ck, items[1].ck], [false, true], 'the new account is the one shown');
  assert.equal(items[1].t, 'Гривневый');
  assert.equal(items[1].s, `№${uah.no} · Live · UAH`);
  assert.equal(items[1].b, '₴452,400.00', 'its balance in ITS currency');
  assert.equal(items[0].b, '$10,000.00', 'the other keeps its own');
  assert.match(items[1].ic, /fill="#0057b7".*fill="#ffd700">₴</, 'the hryvnia coin');
  const add = items[4];
  assert.equal(add.b, '2/2'); assert.ok(add.off, 'with two accounts it is dimmed');
  add.go();
  assert.deepEqual(h.toasts.pop(), ['o', 'Можно не больше двух счетов']);
  // the other row switches this device to it; the shown one does nothing
  items[1].go(); assert.equal(E.acctView(), uah.id);
  items[0].go(); assert.equal(E.acctView(), '1');
  assert.deepEqual(h.toasts.pop(), ['', 'Переключено на счёт №' + E.acctMeta('1').no]);
});

test('the account menu\'s markup: the small line under the name, the figure beside it, the tick; typed names stay text', () => {
  const h = harness(), { E } = h;
  withUAH(h, 1000, '<img src=x onerror=1>');
  E.mcMenu('mcacct', { dataset: { act: 'mcacct' }, querySelector: () => null }, E.mcAcctItems(), 320);
  const M = h.menus.pop();
  assert.equal(M.key, 'mcacct'); assert.equal(M.o.cls, 'mc-pop');
  const rows = [];
  const pop = { style: {}, offsetHeight: 180, set innerHTML(v) { this.html = v; }, querySelectorAll: () => rows };
  M.o.build(pop);
  const html = pop.html;
  assert.ok(!/<img/i.test(html), 'the typed name is text: ' + html);
  assert.ok(html.includes('&lt;img src=x onerror=1&gt;'));
  const btns = html.split('<button').slice(1);
  assert.equal(btns.length, 4, 'two accounts, «Сведения о счёте», «Добавить счёт» (and a separator)');
  assert.ok(html.includes('<div class="lq-sep" role="separator"></div>'));
  assert.match(btns[0], /role="menuitemradio" aria-checked="false"/);
  assert.match(btns[1], /role="menuitemradio" aria-checked="true" data-mci="1" class="on two"/);
  assert.match(btns[1], /<span class="mc-pic" aria-hidden="true"><svg/);
  assert.match(btns[1], /<span class="mc-pt"><span class="mc-pl"><span class="mc-pn">&lt;img[^<]*<\/span><b>₴1,000.00<\/b><\/span><small>№\d{7} · Live · UAH<\/small><\/span>/);
  assert.match(btns[1], /<i class="mc-ck lq-rt" aria-hidden="true">✓<\/i>/);
  assert.match(btns[0], /<i class="mc-ck lq-rt" aria-hidden="true"><\/i>/, 'the tick column is there, empty');
  // in the menu of glass the tick stands before the row, and every row keeps its place for it (2026-12-29)
  assert.match(btns[1], /class="on two"><i class="lq-ck">V<\/i><span class="mc-pic"/); assert.match(btns[0], /><i class="lq-ck"><\/i><span class="mc-pic"/); assert.equal(html.split('class="lq-ck"').length, 5); assert.equal(M.o.w, 320);
  assert.match(btns[3], /class="off"/);
  assert.match(btns[2], /role="menuitem" data-mci="3"><i class="lq-ck"><\/i><span class="mc-pt"><span class="mc-pn">Сведения о счёте<\/span><\/span><b><\/b><\/button>/, 'a plain row as before');
  // its width, and the pick of an account after the drop is home
  M.o.place(pop, { left: 100, width: 200, top: 120, bottom: 164 });
  assert.equal(pop.style.width, '320px');
  rows.push(...[0, 1, 3, 4].map(i => el({ dataset: { mci: String(i) } })));
  M.o.build(pop);
  rows[0].onclick();
  const c = h.menus.pop();
  assert.equal(c.close, 'mcacct'); assert.equal(c.now, false, 'the drop goes back first');
  assert.equal(E.acctView() === '1', false, 'not yet switched');
  c.then(); assert.equal(E.acctView(), '1', 'then the switch');
  // the sheets' items wait for the drop too (opened in the tap, the tap's own click closed them)
  rows[2].onclick(); assert.equal(h.menus.pop().now, false);
  // «Ещё»'s menu stays as it was: width 248, closed at once
  E.mcMenu('mcmore', { dataset: { act: 'mcmore' }, querySelector: () => null }, [{ t: 'A', go() { h.went = 1; } }]);
  const M2 = h.menus.pop(), rows2 = [el({ dataset: { mci: '0' } })], pop2 = { style: {}, offsetHeight: 60, set innerHTML(v) { this.html = v; }, querySelectorAll: () => rows2 };
  M2.o.build(pop2); M2.o.place(pop2, { left: 0, width: 50, top: 0, bottom: 40 });
  assert.equal(pop2.style.width, '248px');
  rows2[0].onclick(); assert.equal(h.menus.pop().now, true); assert.equal(h.went, 1);
});

/* ---------------- «Новый счёт» ---------------- */
test('«Новый счёт»: the fifteen currencies, the round sums sized to each, 10 000 × the scale by default', () => {
  const { E } = harness();
  const want = { USD: 1, EUR: 1, GBP: 1, CHF: 1, AUD: 1, PLN: 10, ZAR: 10, MYR: 10, JPY: 100, RUB: 100, UAH: 100, THB: 100, NGN: 1000, VND: 10000, IDR: 10000 };
  for (const c of E.CUR_ORDER) assert.deepEqual([...E.acnPresets(c)], [1000, 5000, 10000, 50000, 100000].map(v => v * want[c]), c);
  assert.deepEqual([...E.acnPresets('USD')].map(E.acnShort), ['1K', '5K', '10K', '50K', '100K']);
  assert.deepEqual([...E.acnPresets('UAH')].map(E.acnShort), ['100K', '500K', '1M', '5M', '10M']);
  assert.deepEqual([...E.acnPresets('VND')].map(E.acnShort), ['10M', '50M', '100M', '500M', '1B']);
  assert.equal(E.acnShort(1234.5), '1,235');
  const html = E.acnMarkup('UAH');
  assert.deepEqual([...html.matchAll(/data-acccur="(\w+)"/g)].map(m => m[1]), [...E.CUR_ORDER], 'the chips in the spec\'s order');
  assert.match(html, /aria-checked="true" data-acccur="UAH" class="on"/);
  assert.equal((html.match(/class="on"/g) || []).length, 2, 'one chip and one round sum chosen');
  assert.match(html, /<input id="acnBal" inputmode="decimal" value="1,000,000.00"/);
  assert.match(html, /<div class="af-quick acn-quick"><button type="button" data-afq="100000">100K<\/button>/, 'the quick-pick lens\'s row (.af-quick, data-afq)');
  assert.match(html, /data-afq="1000000" class="on">1M</);
  assert.match(html, /Начальный баланс \(UAH\)/);
  assert.match(html, new RegExp(`<input id="acnName" value="${E.ACCT_NAME0}" maxlength="${E.ACCT_NAME_MAX}"`));
  assert.match(html, /Украинская гривна · ₴/);
  assert.match(html, /Тип счёта<\/span><span class="v">Хеджинг/);
  assert.match(html, /id="acnGo">Создать счёт</);
  for (const c of E.CUR_ORDER) assert.match(E.curIconSVG(c), /^<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="#[0-9a-f]{6}"\/><text [^>]+>[^<]+<\/text><\/svg>$/, c);
});

test('«Новый счёт»: a currency re-sizes the sums (a typed sum stays), refusals go under the fields, «Создать счёт» makes and shows it', () => {
  const h = harness(), { E } = h;
  E.openAccNew();
  const m = h.sheets.pop(), $ = id => m.ids[id], chip = c => m.chips.find(x => x.dataset.acccur === c);
  assert.equal($('acnBal').value, '10,000.00', 'dollars by default');
  assert.deepEqual(m.quick.map(b => b.textContent), ['1K', '5K', '10K', '50K', '100K']);
  chip('UAH').click();
  assert.ok(chip('UAH').classList.contains('on') && !chip('USD').classList.contains('on'));
  assert.equal(chip('UAH').attrs['aria-checked'], 'true');
  assert.equal($('acnBal').value, '1,000,000.00', 'the default sum went to the same round sum in hryvnias');
  assert.deepEqual(m.quick.map(b => [b.textContent, b.dataset.afq]), [['100K', '100000'], ['500K', '500000'], ['1M', '1000000'], ['5M', '5000000'], ['10M', '10000000']]);
  assert.ok(m.quick[2].classList.contains('on'), 'the sum in the field is the chosen one');
  assert.equal($('acnBalL').textContent, 'Начальный баланс (UAH)');
  assert.equal($('acnCurName').textContent, 'Украинская гривна · ₴');
  m.quick[4].click();
  assert.equal($('acnBal').value, '10,000,000.00');
  assert.ok(m.quick[4].classList.contains('on') && !m.quick[2].classList.contains('on'));
  // a typed sum stays when the currency changes
  $('acnBal').value = '1234'; $('acnBal').fire('input');
  assert.ok(m.quick.every(b => !b.classList.contains('on')));
  chip('VND').click();
  assert.equal($('acnBal').value, '1234');
  assert.equal(m.quick[0].textContent, '10M');
  // refusals
  for (const [typed, msg] of [['', /Введите сумму/], ['abc', /Введите сумму/], ['0', /больше 0 и не больше ₫1,000,000,000,000.00/], ['2e12', /больше 0/]]) {
    $('acnBal').value = typed; $('acnGo').click();
    assert.match($('acnErr').textContent, msg, JSON.stringify(typed));
    assert.equal(E.acctList().length, 1, 'nothing made');
  }
  $('acnBal').fire('input'); assert.equal($('acnErr').textContent, '', 'typing clears it');
  // made: «2,500.50» hryvnias under a typed name, shown on this device, the sheet closed
  chip('UAH').click();
  $('acnName').value = '  Мой гривневый счёт, очень длинное имя  '; $('acnBal').value = '2,500.50';
  $('acnGo').click();
  assert.equal(E.acctList().length, 2);
  const a = E.acctList()[1];
  assert.equal(a.cur, 'UAH'); assert.equal(a.name, 'Мой гривневый счёт, очень'.slice(0, E.ACCT_NAME_MAX));
  assert.equal(E.acctView(), a.id, 'this device shows it');
  assert.equal(E.B().account.balance, 2500.5);
  assert.ok(h.closed.length >= 1 && h.ctx.modalEl === null, 'the sheet is gone');
  assert.ok(h.toasts.some(t => t[0] === 'g' && t[1] === 'Счёт №' + a.no + ' создан'));
  // a second «Добавить счёт» with two accounts opens nothing
  h.toasts.length = 0;
  E.openAccNew();
  assert.equal(h.sheets.length, 0);
  assert.deepEqual(h.toasts, [['o', 'Можно не больше двух счетов']]);
});

/* ---------------- the display rule ---------------- */
test('the display rule: the balance\'s figures carry the account\'s mark, a trade\'s figures are plain numbers', () => {
  const h = harness(), { E } = h;
  const uah = withUAH(h, 1000000);
  const id = E.openPosition('buy', 1, { sym: 'XAUUSD' }).id;
  // «Сведения о счёте»: its name, number and currency; balance, equity, margin, free margin with ₴
  E.openAccInfo();
  const s = h.sheets.pop().html;
  assert.match(s, /<h2 class="acc-ttl">Гривневый<\/h2>/);
  assert.match(s, new RegExp(`Номер счёта</span><span class="v mono" id="pNo">${uah.no} · Live<`));
  assert.match(s, /Валюта<\/span><span class="v" id="pCur">UAH · Украинская гривна</);
  for (const k of ['pBal', 'pEq', 'pMar', 'pFree']) assert.match(s, new RegExp(`id="${k}">-?₴[\\d,]+\\.\\d\\d<`), k);
  assert.match(s, /id="pML">[\d,.]+%</);
  assert.match(s, /<button class="btn red" id="accDel">Удалить счёт<\/button>/, 'the added account can be removed');
  // a position's row: the P/L plain (no mark, no code), in hryvnias
  const pos = E.B().positions.find(p => p.id === id);
  const row = E.posRow(pos);
  const net = /id="pr-\d+-net">([^<]+)</.exec(row)[1];
  assert.match(net, /^-?[\d,]+\.\d\d$/, 'plain: ' + net);
  assert.ok(!/[₴$]|UAH/.test(row), 'no mark in the row');
  // the pill and the big balance of «Мой cTrader», the drawer: the account's name and mark
  const more = E.screenMore();
  assert.match(more, /<span class="mc-acname">Гривневый<\/span><span class="mc-live">Live<\/span>/);
  assert.match(more, /id="mcBal"><span class="bal-value"><span class="mc-cur">₴<\/span>999,\d{3}\.\d\d</, 'the balance less the open commission, in hryvnias');
  assert.match(E.appMenuMarkup(), /<span class="am-live">Live<\/span><span class="am-acn">Гривневый<\/span>/);
  // the primary: no «Удалить счёт», its name «Denis Goldman», dollars
  E.setAcctView('1', true);
  E.openAccInfo();
  const s1 = h.sheets.pop().html;
  assert.ok(!s1.includes('accDel'), 'the first account cannot be removed');
  assert.match(s1, /<h2 class="acc-ttl">Denis Goldman<\/h2>/);
  assert.match(s1, /id="pBal">\$10,000.00</);
  assert.match(E.screenMore(), /<span class="mc-acname">Denis Goldman</);
});

test('«Удалить счёт»: refused with a position open (said under the button), after the red confirm once it is closed', () => {
  const h = harness(), { E } = h;
  const uah = withUAH(h, 50000);
  const id = E.openPosition('sell', .5, { sym: 'XAUUSD' }).id;
  E.openAccInfo();
  const m = h.sheets.pop();
  m.ids.accDel.click();
  assert.equal(m.ids.accDelErr.textContent, '⚠ Сначала закройте позиции и ордера этого счёта');
  assert.equal(h.sheets.length, 0, 'no confirm');
  E.closePosition(id);
  m.ids.accDel.click();
  const c = h.sheets.pop();
  assert.ok(c.confirm.danger, 'a red confirm');
  assert.equal(c.confirm.title, 'Удалить счёт №' + uah.no + '?');
  assert.match(c.confirm.text, /удалены навсегда/);
  assert.equal(c.confirm.yes, 'Удалить');
  assert.equal(E.acctList().length, 2, 'nothing removed before the yes');
  c.yes();
  assert.equal(E.acctList().length, 1);
  assert.equal(E.acctView(), '1', 'back on the first account');
  assert.ok(h.toasts.some(t => t[1] === 'Счёт №' + uah.no + ' удалён'));
});

test('long figures: a smaller size by their width against the column (positions and history rows), never cut', () => {
  const h = harness(), { E } = h;
  // at a 412 px page (no window in the test): the 80 px positions column, the 108 px wide one, the 93 px history one -
  // the steps the review measured, by the figure's width in Inter's tabular digits (17 characters a step smaller now)
  assert.deepEqual(['-7,826.52', '-11,671.23', '-123,456.78', '9,999,999.99', '-1,234,567.89', '10,000.00', '-10,000.00', '100,000.00',
    '-99,999,999.99', '-999,999,999.99', '9,999,999,999.99', '-9,999,999,999.99', '-99,999,999,999.99'].map(t => E.plFit(t)),
    ['', ' pl-s1', ' pl-s2', ' pl-s3', ' pl-s4', '', ' pl-s1', ' pl-s1', ' pl-s5', ' pl-s5', ' pl-s6', ' pl-s7', ' pl-s7']);
  assert.equal(E.plWide(['-123,456.78', '5.00']), false); assert.equal(E.plWide(['5.00', '9,999,999.99']), true);
  assert.deepEqual(['-21,036.60', '-123,456.78', '-1,234,567.89', '-99,999,999.99', '-9,999,999,999.99'].map(t => E.plFit(t, true)),
    ['', ' pl-s2', ' pl-s4', ' pl-s5', ' pl-s7'], 'the history column');
  // the user's 360 px phone (2026-12-15: «21,036.60» was cut at 375 with steps fixed at 412): a column of 70 px, 95 wide, 81 history
  h.ctx.innerWidth = 360;
  assert.deepEqual(['-7,826.52', '21,036.60', '-21,036.60', '-1,234,567.89', '-9,999,999,999.99'].map(t => E.plFit(t)),
    [' pl-s2', ' pl-s2', ' pl-s3', ' pl-s5', ' pl-s8']);
  assert.equal(E.plWide(['21,036.60']), false); assert.equal(E.plWide(['-21,036.60']), true, 'drawn wide sooner');
  assert.deepEqual(['21,036.60', '-21,036.60', '-9,999,999,999.99'].map(t => E.plFit(t, true)), ['', ' pl-s2', ' pl-s8']);
  h.ctx.innerWidth = 1280;                                                        // a desktop: the page stays 520 px
  assert.deepEqual(['-123,456.78', '-1,234,567.89'].map(t => E.plFit(t)), ['', ' pl-s1']);
  delete h.ctx.innerWidth;
  const p = E.openPosition('buy', 1, { sym: 'XAUUSD' }); p.entry = 5000;          // a gold lot 300 $ under water: «-30,0xx.xx»
  assert.match(E.posRow(p), new RegExp(`class="r neg pl-s1" id="pr-${p.id}-net">-30,0\\d\\d\\.\\d\\d<`));
  assert.ok(source.includes('.ptbl-row .r.pl-s1{font-size:14px}'));
  assert.ok(source.includes('.ptbl.hist .ptbl-row .r.pl-s8{font-size:8px}') && source.includes('.ptbl-row .r.pl-s8{font-size:9px}'));
  assert.ok(source.includes('${plFit(plTxt(t.net), true)}">${plTxt(t.net)}</span>'), 'the history rows too, by their own column');
  assert.ok(source.includes('pe.classList.remove(...PL_FIT)'), 'and the live update keeps the size with the figure');
  assert.ok(source.includes('if(tb.classList.contains("pl-wide") !== w) tb.classList.toggle("pl-wide", w)'), '…and the table\'s width');
  for (const css of ['.ptbl-row .r.pl-s3{font-size:11.5px}', '.ptbl-row .r.pl-s4{font-size:10.5px}',
    '.ptbl.pl-wide:not(.hist) .ptbl-row{grid-template-columns:minmax(0,1fr) 9% minmax(0,20%) minmax(0,27%) 12%}', '.ptbl.hist .ptbl-row .r.pl-s6{font-size:10px}'])
    assert.ok(source.includes(css), css);
  // the positions table with such a figure is drawn wide: 30 lots 3,700 $ in profit, in hryvnias (14 characters)
  assert.match(E.listPositions(), /^<div class="ptbl">/, 'not with «-30,0xx.xx»');
  withUAH(h, 1e9);
  const q = E.openPosition('buy', 30, { sym: 'XAUUSD' }); q.entry = 1000;
  assert.match(E.listPositions(), /^<div class="ptbl pl-wide">/);
  assert.match(E.posRow(q), / pl-s5" id="pr-\d+-net">502,\d{3},\d{3}\.\d\d</);
});

/* ---------------- «Мой cTrader»'s live balance ---------------- */
test('«Мой cTrader»\'s big balance follows a switch: keyed on the account and its currency, not on the figure alone', () => {
  const h = harness(), { E } = h;
  const value = { innerHTML: '' }, classes = new Set(['mc-bal']);
  const box = { classList: { contains: c => classes.has(c), toggle: (c, on) => on ? classes.add(c) : classes.delete(c) }, querySelector: () => value };
  h.ctx.document._ids = { mcBal: box };
  E.mcLive();
  assert.equal(value.innerHTML, '<span class="mc-cur">$</span>10,000.00');
  withUAH(h, 10000);                                                   // the same figure, another currency
  h.ctx.document._ids = { mcBal: box };
  E.mcLive();
  assert.equal(value.innerHTML, '<span class="mc-cur">₴</span>10,000.00');
  assert.equal(box._mk, E.acctView() + '/UAH/₴');
  E.setAcctView('1', true);
  E.mcLive();
  assert.equal(value.innerHTML, '<span class="mc-cur">$</span>10,000.00');
  assert.equal(box._mk, '1/USD/$', 'the key: the account, its currency, its mark');
});

/* ---------------- the settings card ---------------- */
test('settings «Счёт»: the balance labelled with the code, the currency a read-only row (code and name), the number', () => {
  const h = harness(), { E } = h;
  let card = E.setCard();
  assert.match(card, /<h3>Счёт <span class="mono">№\d{7}<\/span><\/h3>/);
  assert.match(card, /<label>Баланс \(USD\)<\/label><input id="set_bal" data-acct="1" value="10,000.00">/, 'the field knows its account (review 2026-12-15)');
  assert.ok(!card.includes('set_cur'), 'no currency field to type into');
  assert.match(card, /<span class="k">Валюта<\/span><span class="v" id="setCur">USD · Доллар США<\/span>/);
  const uah = withUAH(h, 2500);
  card = E.setCard();
  assert.match(card, new RegExp(`№${uah.no}<`));
  assert.match(card, new RegExp(`Баланс \\(UAH\\)</label><input id="set_bal" data-acct="${uah.id}" value="2,500.00">`));
  assert.match(card, /id="setCur">UAH · Украинская гривна</);
  // the reset confirm names the account that goes
  assert.ok(source.includes('L("Добавленный счёт №{0} будет удалён — останется один счёт.", acctList()[1].no)'));
});

/* ---------------- words ---------------- */
test('every new word of the account screens is translated (4 columns), the currency names too; no Bid / Ask on screen', () => {
  const i18n = section('const I18N = {', '\n};\n');
  const keys = new Map([...i18n.matchAll(/^"((?:[^"\\]|\\.)*)":\[(.*)\],?$/gm)].map(m => [m[1], m[2]]));
  const cols = v => vm.runInNewContext('[' + v + ']');
  const used = new Set();
  for (const part of [ui, setCard, section('function openAccNew(){', '// «Поделиться статистикой»')])
    for (const m of part.matchAll(/\bL\("((?:[^"\\]|\\.)*)"/g)) used.add(m[1]);
  for (const k of ['Новый счёт', 'Создать счёт', 'Название счёта', 'Валюта счёта', 'Начальный баланс ({0})', 'Номер счёта', 'Удалить счёт',
    'Удалить счёт №{0}?', 'Тот же рынок — свой баланс, позиции и история', 'Тип счёта', 'Хеджинг', 'Сведения о счёте', 'Добавить счёт',
    'Можно не больше двух счетов', 'Валюта выбирается при создании счёта и не меняется.', 'Добавленный счёт №{0} будет удалён — останется один счёт.'])
    assert.ok(used.has(k) || source.includes(`L("${k}"`), 'used: ' + k);
  const { E } = harness();
  for (const c of E.CUR_ORDER) used.add(source.match(new RegExp(`  ${c}: \\{ mark: "[^"]*",\\s+name: "([^"]+)"`))[1]);
  for (const k of used) {
    assert.ok(keys.has(k), 'translated: ' + k);
    const v = cols(keys.get(k));
    assert.equal(v.length, 4, k);
    assert.ok(v.every(x => typeof x === 'string' && x.trim()), k);
    assert.ok(!/\b(bid|ask)\b/i.test(k + ' ' + v.join(' ')), 'no Bid / Ask: ' + k);
  }
  assert.ok(!keys.has('Второй счёт будет удалён.'), 'the old reset line is gone with its use');
});

/* ---------------- the 2026-12-15 review's findings on the screens: one regression test each ---------------- */
const tick = () => new Promise(r => setImmediate(r));
// «Пополнить» / «Снять» as it is drawn: type a sum, tap the button
function fundsSheet(h, kind) {
  h.E.acctFundsModal(kind);
  const m = h.sheets.at(-1), go = m.ids['af-go'], amt = m.ids['af-amt'];
  return { m, go, amt, tap: v => { amt.value = String(v); go.click(); } };
}

test('review M3/F2: a funds sheet acts on the account it was opened for as it is NOW - a takeover or a full pull never eats the deposit', () => {
  const h = harness(), { E } = h;
  const f = fundsSheet(h, 'deposit');
  // the state replaced under the open sheet (this device takes the market over: S = the server's)
  E.set(JSON.parse(E.stateJSON())); E.migrateState();
  f.tap(5000);
  assert.equal(E.S().account.balance, 15000, 'credited to the live state');
  assert.deepEqual(h.toasts.at(-1), ['g', 'Счёт пополнен на $5,000.00'], 'and no «№… ·» of a stranger');
  // the figures run on the live book too
  const g = fundsSheet(h, 'withdraw');
  E.set(JSON.parse(E.stateJSON())); E.migrateState(); E.S().account.balance = 25000;
  h.ctx.modalEl._live();
  assert.equal(g.m.ids.afBal.textContent, '$25,000.00');
  g.tap(20000);
  assert.equal(E.S().account.balance, 5000, 'a withdrawal by the live free margin');
});

test('review M4/F3/ui-F1: a sheet of an account that is gone or no longer shown sends nothing - never into the other account', async () => {
  // a mirror showing the UAH account with «Пополнить» open; that account is deleted on another device
  const h = harness({ follower: true }), { E } = h;
  const S = E.S();
  S.books = { a1: { account: { balance: 6e5, initialBalance: 6e5, currency: 'UAH' }, positions: [], pendings: [], history: [], _acc: null } };
  S.accts = S.accts.concat([{ id: 'a1', no: '7000001', name: 'Гривна', cur: 'UAH', createdAt: 1 }]);
  E.setAcctView('a1', true); E.acctShownCheck();
  const f = fundsSheet(h, 'deposit');
  assert.match(f.m.html, /Сумма \(UAH\)/);
  delete S.books; S.accts = S.accts.slice(0, 1);                       // the frame without its book
  assert.equal(E.acctShownCheck(), true, 'seen: the sheet closes');
  assert.equal(h.ctx.modalEl, null);
  f.tap(100000);                                                       // a tap that came first all the same
  await tick();
  assert.equal(h.posted.length, 0, 'nothing sent - above all not ₴100,000 as $100,000 into the first account');
  assert.deepEqual(h.toasts.at(-1), ['r', 'Счёт не найден']);
  // the same sheet, the account still there but another one shown since: nothing sent either
  S.books = { a1: { account: { balance: 6e5, initialBalance: 6e5, currency: 'UAH' }, positions: [], pendings: [], history: [], _acc: null } };
  S.accts = S.accts.concat([{ id: 'a1', no: '7000001', name: 'Гривна', cur: 'UAH', createdAt: 1 }]);
  E.setAcctView('a1', true);
  const g = fundsSheet(h, 'deposit');
  E.setAcctView('1', true);
  g.tap(100000);
  await tick();
  assert.equal(h.posted.length, 0);
  // and the right one goes where it was made for
  const k = fundsSheet(h, 'deposit');
  k.tap(250);
  await tick();
  assert.deepEqual(h.posted.map(b => [b.order.kind, b.order.amount, b.acct]), [['accountFunds', 250, '1']]);
});

test('review F5/ui-F2: «Перемотка времени» tells what the jump did to the account not shown (the toasts are silent in a jump)', () => {
  const h = harness(), { E } = h, S = E.S();
  const uah = withUAH(h, 1e6);
  E.openPosition('buy', 8, { sym: 'XAUUSD' });
  E.setAcctView('1', true);
  const before = E.simBefore();
  Object.assign(S.price, { bid: 4400, ask: 4400.22, mid: 4400.11 });   // the market falls inside the jump
  E.acctTick(true, true);
  const sum = E.simSummary(before);
  assert.equal(sum.acct, '1');
  E.tjSummary(sum, false);
  const html = h.sheets.at(-1).html;
  assert.ok(html.includes(`<h3>№${uah.no} · UAH</h3>`), 'the other account\'s card');
  assert.match(html, /Стоп-аут<\/span><span class="v mono neg">1</);
  assert.match(html, /Баланс<\/span><span class="v mono neg">-?₴[\d,]+\.\d\d \(-₴[\d,]+\.\d\d\)</);
  assert.ok(html.includes(`<h3>№${E.acctMeta('1').no} · USD</h3>`), 'and the shown one is named beside it');
  // nothing done to it: no card
  const b2 = E.simBefore(); E.tjSummary(E.simSummary(b2), false);
  assert.ok(!h.sheets.at(-1).html.includes('<h3>№'));
});

test('review ui-F6: a mirror\'s render asked for under a sheet is kept for when it closes, not dropped', () => {
  const h = harness(), { E } = h;
  let renders = 0; h.ctx.render = () => { renders++; };
  h.ctx.modalEl = { sheet: true };
  E.xcSafeRender();
  assert.equal(renders, 0); assert.equal(E.S()._needRender, true, 'uiFrame draws it once the sheet is gone');
  h.ctx.modalEl = null; E.S()._needRender = false;
  E.xcSafeRender();
  assert.equal(renders, 1);
});

test('review ui-F8: the account number and the round sums in the language\'s own way', () => {
  const h = harness(), { E } = h;
  assert.ok(source.includes('const acctLabel = m => m ? L("№{0}", m.no) : "";'));
  const i18n = section('const I18N = {', '\n};\n');
  assert.ok(i18n.includes('"№{0}":["#{0}","№{0}","n° {0}","No. {0}"],'));
  for (const [lang, want] of [['en', ['1K', '10M', '1B']], ['ru', ['1 тыс.', '10 млн', '1 млрд']], ['uk', ['1 тис.', '10 млн', '1 млрд']],
    ['fr', ['1 k', '10 M', '1 Md']], ['tr', ['1 B', '10 Mn', '1 Mr']]]) {
    h.ctx.LANG = lang;
    assert.deepEqual([1000, 1e7, 1e9].map(E.acnShort).map(s => s.replace(/\u00a0/g, ' ')), want, lang);
  }
  h.ctx.LANG = 'en';
  assert.equal(E.acnShort(1234.5), '1,235', 'a sum that is not round: in full');
});

test('review ui-F5: a withdrawal\'s round sums in a long money are short (the row of four was cut), the amounts kept in full', () => {
  const h = harness(), { E } = h;
  const usd = fundsSheet(h, 'withdraw');
  assert.deepEqual(usd.m.quick.map(b => [b.textContent, b.dataset.afq]), [['+1,000', '1000'], ['+10,000', '10000'], ['+100,000', '100000'], ['Всё', 'all']]);
  const meta = h.E.acctCreate({ cur: 'IDR', balance: 1e9 });
  assert.ok(meta);
  const idr = fundsSheet(h, 'withdraw');
  assert.deepEqual(idr.m.quick.map(b => [b.textContent, b.dataset.afq]), [['+10M', '10000000'], ['+100M', '100000000'], ['+1B', '1000000000'], ['Всё', 'all']]);
  const dep = fundsSheet(h, 'deposit');                                // (three buttons: room for the full sums)
  assert.deepEqual(dep.m.quick.map(b => b.textContent), ['+10,000,000', '+100,000,000', '+1,000,000,000']);
});

test('review ui-F3: the deal screen\'s figures get smaller by their width against the tile (131 px at 412, 114 at 360)', () => {
  const h = harness(), { E } = h;
  // (no canvas in the test: the figure's tabular width, a little wider than the tile's proportional digits)
  assert.deepEqual(['-99,999.99', '-999,999.99', '9,999,999.99', '-9,999,999.99', '-99,999,999.99', '-999,999,999.99', '9,999,999,999.99'].map(E.dlCls),
    ['', 's1', 's1', 's2', 's2', 's3', 's3']);
  h.ctx.innerWidth = 360;     // the user's phone: «-123,456.78» was cut at 21 px (in the browser, measured: '' / s1 / s2 / s4)
  assert.deepEqual(['-15,381.60', '-123,456.78', '-1,234,567.89', '-12,345,678,901.23'].map(E.dlCls), ['s1', 's2', 's2', 's4']);
  delete h.ctx.innerWidth;
  assert.ok(source.includes('.dl-v.s1{font-size:18px}.dl-v.s2{font-size:15.5px}.dl-v.s3{font-size:13px}.dl-v.s4{font-size:11px}'));
  assert.ok(source.includes('const dlFit = v => (c => c ? " " + c : "")(dlCls(v));'));
  assert.ok(source.includes('<span class="dl-v ${cls || ""}${dlFit(v)}">'));
});

test('review ui-F9: «Создать счёт» made - a tap right after lands on nothing for a moment (not on the row under the button)', () => {
  const h = harness(), { E } = h, added = [];
  const doc = h.ctx.document;
  doc.createElement = tag => { const e = el({ tag }); e.remove = () => { e.removed = true; }; return e; };
  doc.body.appendChild = e => added.push(e);
  let later = null; h.ctx.setTimeout = (f, ms) => { later = [f, ms]; return 1; };
  E.openAccNew();
  const m = h.sheets.pop();
  m.ids.acnGo.click();
  assert.equal(E.acctList().length, 2);
  assert.equal(added.length, 1); assert.equal(added[0].className, 'lg-pop-catch');
  let stopped = 0; const ev = { preventDefault() { stopped++; }, stopPropagation() { stopped++; } };
  added[0].fire('pointerdown', ev); added[0].fire('click', ev);
  assert.equal(stopped, 4, 'swallowed');
  assert.equal(later[1], 450); later[0](); assert.ok(added[0].removed, 'and gone after it');
  // refused: no shield
  E.openAccNew();
  assert.equal(added.length, 1);
});

test('review F2: the position sheet reads its position from the live state (a full pull), and the tickets keep the account they opened on', () => {
  const h = harness(), { E } = h;
  withUAH(h, 1e6);
  const p = E.openPosition('buy', 1, { sym: 'XAUUSD' });
  E.openPosDetail(p.id);
  const m = h.sheets.at(-1);
  // a mirror's full pull: S is a new object, its copy of the position has moved on (a swap booked on the driver)
  const next = JSON.parse(E.stateJSON()); next.books[E.acctView()].positions[0].swap = -12345; E.set(next); E.migrateState();
  h.ctx.modalEl._live();
  const net = E.posMetrics(E.B().positions[0], E.B()).net;
  // (a night's swap changes the rows themselves: the two cards are written again, the fields are not - 2026-12-24)
  assert.ok(m.ids['pd-cards'].innerHTML.includes('<b>' + E.accSigned(net) + '</b>'), 'the live copy, not the one kept from the opening');
  h.ctx.modalEl._live();
  assert.equal(m.ids['pd-net'].innerHTML, '<b>' + E.accSigned(net) + '</b>', 'and its figures go on living');
  // the position gone in the live state: the sheet closes on its next draw
  E.B().positions.length = 0;
  m.ids['pd-mod'].click();
  assert.equal(h.ctx.modalEl, null);
  // the ticket, the confirm sheet and the quick trade hold the account they were opened / tapped on
  for (const s of ['OT.acct = typeof acctView === "function" ? acctView() : null;',
    'if(OT.acct != null && typeof acctView === "function" && OT.acct !== acctView()){ closeModal(); render(); return; }',
    'const session = xcSession(), acct = typeof acctView === "function" ? acctView() : undefined;',
    'const opts = { sym, acct: aid };',
    'if(!guardMirror("closeAll", {}, aid)) closeAllTrading(false, k);'])
    assert.ok(source.includes(s), s);
});
