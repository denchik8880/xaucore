// UI fixes of the 2026-12-14 audit: the depth book per instrument, alerts from a mirror, escaped user text, the
// drawer's instruments toast, EURUSD order distance in pips, the «Торговый день» card and «Мой cTrader»'s live balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Source section exists: ${start}`);
  return source.slice(a, b);
}
const line = start => section(start, '\n');

// the real helpers the screens use: numbers, prices, the instruments
const base = [
  line('const clamp = (x,a,b)=>'), line('const rnd = (a,b)=>'), line('function roundTo(x,d){'),
  section('const _numFmt = {};', 'function walletFmt(x){'),
  section('function pxfmt(x, sym){', 'function pad2(n){'),
  section('const INS = Object.freeze({', '// bars kept per timeframe'),
  section('const GOLD = "XAUUSD";', 'function candlesOf(sym, tf){'),
  line('const VQ = () =>'), line('const symOf = x =>'),
  line('function symPip(sym){'),
  section('function escHtml(s){', '\n'),
].join('\n');

function context(code, extra = {}) {
  let seed = 0x2468ace1;
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const ctx = {
    Math: math, console, Intl, L: (m, ...v) => String(m).replace(/\{(\d+)\}/g, (_, n) => v[n]),
    S: {
      symbol: { name: 'XAUUSD', digits: 2, leverage: 2000, contractSize: 100 },
      price: { bid: 4300.12, ask: 4300.34, mid: 4300.23, spread: .22 },
      ins: {
        EURUSD: { price: { bid: 1.10050, ask: 1.10056, mid: 1.10053, spread: .00006 } },
        BOOM1000: { price: { bid: 14885.3322, ask: 14887.0507, mid: 14886.19145, spread: 1.7185 } },
      },
      ui: { sym: 'XAUUSD' }, alerts: [], account: { balance: 10000 },
    },
    ...extra,
  };
  vm.createContext(ctx);
  vm.runInContext(base + '\n' + code, ctx);
  return ctx;
}

/* ---------- ui-2 / trading-4: market depth ---------- */
const depth = section('const DOM_LEVELS = 10;', '/* which side is heavier right now') + section('function ovDepthRows(){', '/* «Экономический календарь»')
  + '\nObject.defineProperty(globalThis, "_book", { get: () => _book });';
const ladder = html => [...html.matchAll(/class="dom-px mono"[^>]*>([^<]*)</g)].map(m => m[1]);
const depthPx = html => [...html.matchAll(/class="dp-p">([^<]*)</g)].map(m => m[1]);

test('depth: gold\'s book is drawn exactly as before (gaps $0.02-0.25 at 2 digits, factor 1)', () => {
  const ctx = context(depth);
  assert.equal(ctx.domK('XAUUSD'), 1);
  const rows = ladder(ctx.domRows()), B = ctx._book;
  assert.equal(B.sym, 'XAUUSD');
  // the old formula: roundTo(acc ± g, 2) from the quote
  const asks = [], bids = [];
  let acc = B.ask; for (let i = 0; i < 10; i++) { if (i) acc = ctx.roundTo(acc + B.a[i].g, 2); asks.push(acc); }
  acc = B.bid; for (let i = 0; i < 10; i++) { if (i) acc = ctx.roundTo(acc - B.b[i].g, 2); bids.push(acc); }
  const want = [...asks.reverse().map(x => ctx.fmt(x, 2)), ctx.fmt(.22, 2), ...bids.map(x => ctx.fmt(x, 2))];
  assert.deepEqual(rows, want);
  for (const l of [...B.a, ...B.b]) assert.ok(l.g >= .02 && l.g <= .25, `gold gap ${l.g}`);
});

test('depth: EURUSD ladder sits in pips around its quote, at 5 digits, and reacts to a 1-pip move', () => {
  const ctx = context(depth);
  ctx.S.ui.sym = 'EURUSD';
  const rows = ladder(ctx.domRows());
  assert.equal(ctx._book.sym, 'EURUSD');
  const px = rows.filter((_, i) => i !== 10).map(Number);              // row 10 is the spread
  for (const r of rows) assert.match(r, /^\d\.\d{5}$/, `5 digits: ${r}`);
  assert.ok(Math.max(...px) - 1.10056 < .003 && 1.10050 - Math.min(...px) < .003, `within 30 pips: ${rows.join(' ')}`);
  for (let i = 1; i < px.length; i++) assert.ok(px[i] < px[i - 1], `strictly falling: ${rows.join(' ')}`);
  const top = depthPx(ctx.ovDepthRows()).map(Number);
  for (const p of top) assert.ok(Math.abs(p - 1.10053) < .002, `overview depth in pips: ${top.join(' ')}`);
  // the quote goes up a pip: the touched ask levels are taken and fresh bids step up behind
  const a0 = ctx._book.a[0], b0 = ctx._book.b[0];
  const q = ctx.S.ins.EURUSD.price; q.bid += .0001; q.ask += .0001; q.mid += .0001;
  ctx.domStep();
  assert.notEqual(ctx._book.a[0], a0, 'the touched ask level was taken');
  assert.notEqual(ctx._book.b[0], b0, 'a fresh bid stepped up');
  assert.equal(ctx._book.b[0].f, 2);
});

test('depth: BOOM1000 ladder at 4 digits with gaps against its own spread, and the book resets per instrument', () => {
  const ctx = context(depth);
  ctx.S.ui.sym = 'EURUSD'; ctx.domRows();
  const eur = ctx._book;
  ctx.S.ui.sym = 'BOOM1000';
  const rows = ladder(ctx.domRows());
  assert.notEqual(ctx._book, eur, 'a new book for the new instrument');
  assert.equal(ctx._book.sym, 'BOOM1000');
  for (const r of rows) assert.match(r, /^[\d,]+\.\d{4}$/, `4 digits: ${r}`);
  const px = rows.filter((_, i) => i !== 10).map(r => Number(r.replace(/,/g, '')));
  const gaps = px.slice(1).map((x, i) => px[i] - x).filter((_, i) => i !== 8);   // skip the bid/ask step across the spread
  for (const g of gaps) assert.ok(g > .1 && g < 2.5, `Boom gap ${g}`);
  assert.equal(ctx.domPassed(ctx._book.a, .01, ctx.domK('BOOM1000')), 0, 'a hundredth of a point moves nothing');
});

/* ---------- ui-3 / backend-8 (a): alerts on a mirror ---------- */
test('alerts: a mirror queues add and delete for the leader instead of editing its own copy', () => {
  const calls = [];
  let follower = true;
  const ctx = context(section('function alertsOf(sym){', 'function alertsCheck(){'), {
    guardMirror: (kind, payload) => { calls.push([kind, JSON.parse(JSON.stringify(payload))]); return follower; },
    toast() {}, save() {}, render() {},
  });
  ctx.alertAdd('EURUSD', 1.1012);
  assert.deepEqual(calls[0], ['alertAdd', { sym: 'EURUSD', price: 1.1012 }]);
  assert.equal(ctx.S.alerts.length, 0, 'the mirror keeps no local alert');
  ctx.S.alerts = [{ id: 7, sym: 'XAUUSD', price: 4400, up: true }];
  ctx.alertDel('7');
  assert.deepEqual(calls[1], ['alertDel', { id: '7' }]);
  assert.equal(ctx.S.alerts.length, 1);
  follower = false;                                                    // the leader runs them
  ctx.alertDel('7');
  assert.equal(ctx.S.alerts.length, 0);
  ctx.alertAdd('EURUSD', 1.1012);
  assert.equal(ctx.S.alerts.length, 1); assert.equal(ctx.S.alerts[0].sym, 'EURUSD');
  // both delete buttons (the instrument's «Все» and «Мой cTrader»'s list) go through alertDel, then drop the row from a
  // mirror's open list at once (alertGoneHere, review fix 2026-12-14)
  assert.equal((source.match(/data-padel\]"\)\.forEach\(b => b\.onclick = \(\) => \{ alertDel\(b\.dataset\.padel\); alertGoneHere\(b\.dataset\.padel\); draw\(\); \}\)/g) || []).length, 2);
  assert.equal((source.match(/S\.alerts = \(S\.alerts \|\| \[\]\)\.filter/g) || []).length, 2, 'only alertDel and alertGoneHere edit the list');
});

test('alerts: a mirror\'s ✕ drops the row from its own list; one run for a mirror does not rebuild the leader\'s screen', () => {
  let renders = 0;
  const XC = { follower: true };
  const ctx = context(section('function alertsOf(sym){', 'function alertsCheck(){'), {
    guardMirror: () => XC.follower, toast() {}, save() {}, render() { renders++; }, XC,
  });
  ctx.S.alerts = [{ id: 7, sym: 'XAUUSD', price: 4400, up: true }, { id: 8, sym: 'XAUUSD', price: 4500, up: true }];
  assert.equal(ctx.alertDel('7'), true, 'queued');
  ctx.alertGoneHere('7');
  assert.deepEqual(ctx.S.alerts.map(a => a.id), [8], 'gone from the mirror\'s open list at once');
  XC.follower = false;
  ctx.alertGoneHere('8');
  assert.equal(ctx.S.alerts.length, 1, 'the leader\'s list is only edited by alertDel');
  ctx.alertAdd('EURUSD', 1.1012, true);                                // run by execRemoteOps for a mirror
  assert.equal(renders, 0, 'no render under the leader\'s own user');
  assert.equal(ctx.S._needRender, true, 'uiFrame renders it once nothing is focused');
  ctx.alertAdd('EURUSD', 1.1013);                                      // the leader's own tap
  assert.equal(renders, 1);
  assert.match(source, /o\.kind === "alertAdd"\)\s+alertAdd\(o\.sym, o\.price, true\)/);
  assert.match(source, /o\.kind === "alertDel"\)\s+alertDel\(o\.id, true\)/);
});

/* ---------- ui-5 / ui-6 / interaction-8: user text is escaped ---------- */
const evil = '<img src=x onerror=alert(1)>';
const noTag = (html, what) => assert.ok(!/<img/i.test(html), `${what} has no live tag: ${html}`);

test('escape: the account e-mail in the drawer, «Мой cTrader» and «Настройки»', () => {
  const mail = '<img/src=x/onerror=alert(document.domain)>@a.bc';
  const stub = () => '';
  const ctx = context(section('function appMenuMarkup(){', '/* THE DRAWER COMES IN') + section('const mcBalCls =', '// a menu poured out of one of the card')
    + section('function screenPrefs(){', '/* ================= BROKER WALLET'), {
    XC: { email: mail, token: 't' }, MC_GEAR: '', xcLogoSVG: stub, amRow: stub, AM_PROF: '', MC_NAME: 'Denis Goldman', mcName: () => 'Denis Goldman', mcIc: stub, mcInitials: () => 'DG', R7_NAME: 'R7 Masta', r7On: () => false, cxOn: () => false,
    mcSoon: stub, MC_TILE: { copy: '', algo: '', plug: '' }, WALLET_SOON: true, walletFmt: String, recalcAccount() {},
    glassOn: () => false, currentTheme: () => 'light', themeSwitchMarkup: stub, TH_NAME: { light: 'Светлая' }, langName: String, LANG: 'ru',
    DISP: { on: false }, pfIc: stub, PF_CHEV: '', appbar: stub, newsButtonsMarkup: stub, lgNewOn: () => false,
  });
  ctx.S.wallet = { balance: 0 };
  for (const [name, html] of [['drawer', ctx.appMenuMarkup()], ['Мой cTrader', ctx.screenMore()], ['Настройки', ctx.screenPrefs()]]) {
    noTag(html, name);
    assert.ok(html.includes('&lt;img/src=x/onerror=alert(document.domain)&gt;'), `${name} shows the address as text`);
  }
});

test('escape: a Synthetic News name and unit in the calendar and the overview card', () => {
  const ev = { id: 1, name: evil, unit: '<i>', previous: 3.1, forecast: 3, actual: 3.2, impact: 2, time: 2e12 + 600000, released: false, manual: true };
  const ctx = context(section('function ovCalEvent(){', '\nfunction fmtClock') + section('function upcomingEventsMarkup(n){', '/* ---------- POSITIONS') + section('function evLeft(t){', 'function screenCalendar(){') + section('function screenCalendar(){', '/* ---------- DOM'), {
    appbar: () => '', pad2: n => String(n).padStart(2, '0'), fmtHM: () => '12:00', FLAG_US: '', EV_DESC: [], LANGS: ['ru'], LANG: 'ru',
  });
  ctx.S.events = [ev]; ctx.S.simClock = 2e12;
  for (const [name, html] of [['calendar', ctx.screenCalendar()], ['overview card', ctx.ovCalBody()], ['upcoming list', ctx.upcomingEventsMarkup(3)]]) {
    noTag(html, name);
    assert.ok(!html.includes('<i>'), `${name}: the unit is text`);
    assert.ok(html.includes('&lt;i&gt;'), `${name} shows the unit`);
  }
});

test('escape: the settings fields write their value as text (the typed currency cannot leave value="…")', () => {
  const F = line('  const F = (id,label,val,hint)=>');
  const ctx = context(F.replace('const F =', 'globalThis.F ='));
  const html = ctx.F('set_cur', 'Валюта', `"><img src=x onerror=alert(1)>`);
  noTag(html, 'currency field');
  assert.ok(html.includes('value="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"'));
  assert.ok(ctx.F('set_bal', 'Баланс (USD)', '10,000.00').includes('value="10,000.00"'), 'plain values unchanged');
});

/* ---------- ui-7: the drawer's «Найти и добавить инструменты» ---------- */
test('the drawer\'s «Найти и добавить инструменты» names all three instruments, as the watchlist does', () => {
  const instr = line('    instr:    () =>');
  assert.ok(instr.includes('L("Доступны XAUUSD, EURUSD и BOOM1000")'), instr);
  assert.ok(source.includes('"Доступны XAUUSD, EURUSD и BOOM1000":["Available: XAUUSD, EURUSD and BOOM1000"'), 'the key is translated');
});

/* ---------- ui-8: the order distance in pips ---------- */
test('order distance: EURUSD in pips like the deal screen, gold and Boom as before', () => {
  const ctx = context(section('function pipsTxt(d, sym){', '/* the order-type glyph'));
  assert.equal(ctx.pipsTxt(.0010, 'EURUSD'), '10.0');
  assert.equal(ctx.pipsTxt(-.00125, 'EURUSD'), '12.5');
  assert.equal(ctx.pipsTxt(324.46, 'XAUUSD'), '32\u00a0446.0');
  assert.equal(ctx.pipsTxt(1.5, 'BOOM1000'), '15\u00a0000.0');
});

/* ---------- ui-9: «Торговый день» ---------- */
test('«Торговый день»: the prices of the instrument on screen; gold reads exactly as before', () => {
  const d1 = { EURUSD: [{ o: 1.0990, h: 1.1020, l: 1.0985, c: 1.1005 }], BOOM1000: [{ o: 14880, h: 14895.5, l: 14870.25, c: 14886 }] };
  const ctx = context(line('function manualUnit(sym){') + '\n' + line('function manualAmt(sym, v){') + '\n'
    + section('function dayStatsOf(sym){', '// an instrument\'s line under its name') + section('function dayCardNums(){', 'function dayCardMarkup(){'),
    { candlesOf: sym => d1[sym] || [] });
  ctx.S.day = { open: 4290.11, high: 4310.5, low: 4282.05 };
  const g = ctx.dayCardNums();
  const chg = ctx.S.price.mid - 4290.11;
  assert.deepEqual(JSON.parse(JSON.stringify(g)), { open: '4,290.11', hi: '4,310.50', lo: '4,282.05', range: '$' + ctx.fmt(4310.5 - 4282.05, 2),
    chg: ctx.signMoney(chg) + ' (+' + ctx.fmt(chg / 4290.11 * 100, 2) + '%)', cls: 'pos' });
  ctx.S.ui.sym = 'EURUSD';
  const e = ctx.dayCardNums();
  assert.equal(e.open, '1.09900'); assert.equal(e.hi, '1.10200'); assert.equal(e.lo, '1.09850');
  assert.equal(e.range, '35.0 пипсов');
  assert.match(e.chg, /^\+15\.3 пипсов \(\+0\.14%\)$/);
  ctx.S.ui.sym = 'BOOM1000';
  const b = ctx.dayCardNums();
  assert.equal(b.open, '14,880.0000'); assert.equal(b.range, '25.25 пунктов');
  assert.ok(!/4,2\d\d/.test(JSON.stringify(b)) && !/4,2\d\d/.test(JSON.stringify(e)), 'no gold figure on another instrument');
});

/* ---------- ui-10: «Мой cTrader»'s balance ---------- */
test('«Мой cTrader»: the big balance follows the account while the screen is open, the glass box kept', () => {
  const block = section('  const mb = document.getElementById("mcBal");', '  setTxt("chBid"');
  const classes = new Set(['mc-bal', 'mono', 'lg-parallax', 'pressing']);
  const value = { innerHTML: '<span class="mc-cur">$</span>10,000.00' };
  const box = { classList: { contains: c => classes.has(c), toggle: (c, on) => on ? classes.add(c) : classes.delete(c) }, querySelector: () => value };
  const ctx = context(section('const mcBalCls =', 'function mcWalletRow(){') + `\nfunction mcLive(){\n${block}}`,
    { document: { getElementById: id => id === 'mcBal' ? box : null } });
  ctx.mcLive();
  assert.equal(value.innerHTML, '<span class="mc-cur">$</span>10,000.00');
  ctx.S.account.balance = 12345678.9;                                   // a TP filled: the figure grows a size class
  ctx.mcLive();
  assert.equal(value.innerHTML, '<span class="mc-cur">$</span>12,345,678.90');
  assert.ok(classes.has('s1'), 'size class follows the length');
  assert.ok(classes.has('lg-parallax') && classes.has('pressing'), 'the glass classes stay');
  ctx.S.account.balance = -250;
  ctx.mcLive();
  assert.equal(value.innerHTML, '−<span class="mc-cur">$</span>250.00');
  assert.ok(!classes.has('s1'));
  assert.ok(source.includes('class="mc-bal mono${mcBalCls(num)}" id="mcBal"'), 'the figure carries the id the live update finds');
});
