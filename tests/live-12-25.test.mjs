// WHAT IS ON THE SCREEN IS NOW (2026-12-25, the audit's «ranking, traders, R7, wallet»; its numbers in brackets): a price alert rings on the quote that reaches
// it, the margin call's line lives, the figures of one page agree with each other, what the account is worth is what it is worth.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { source as html, section, engine, launched, plain } from './lib/engine.mjs';

const fn = a => section(a, '\n}\n') + '\n}\n', L = (m, ...v) => String(m).replace(/\{(\d)\}/g, (_, n) => v[n]);

test('a price alert rings on the first quote that reaches its level, whatever is open on the screen; one touch and back is enough (66)', () => {
  const E = engine({ crowd: false, seed: 3 }), S = E.S; delete S.genTo; S.events = []; let rung = [];
  E.ev('globalThis.alertsCheck = () => consumePriceAlerts(a => globalThis._rung.push(a))'); E.ev('globalThis._rung = []'); rung = E.ev('_rung');
  // every quote of a stretch of the market, then the same stretch with an alert on its highest one
  const quotes = [], tick = E.ev('normalTickFire'); E.ev('globalThis._q = []; { const p = pushTick; pushTick = () => { p(); _q.push(S.price.bid); }; }');
  for (let i = 0; i < 400; i++) tick(); const q = E.ev('_q'); assert.ok(q.length > 300);
  const F = engine({ crowd: false, seed: 3 }), T = F.S; delete T.genTo; T.events = []; F.ev('globalThis._rung = []; globalThis.alertsCheck = () => consumePriceAlerts(a => _rung.push(a))');
  const top = Math.max(...q), at = q.indexOf(top); T.alerts = [{ id: 1, sym: 'XAUUSD', price: top, up: true }]; F.ev('globalThis._n = 0; { const p = pushTick; pushTick = () => { p(); _n++; }; }');
  const go = F.ev('normalTickFire'); while (F.ev('_n') <= at) go(); assert.equal(F.ev('_rung').length, 1, 'the peak of one quote'); assert.equal(T.alerts.length, 0); assert.equal(F.ev('_rung')[0].bid, top);
  // the spread that breathes between the ticks is a quote as well; the fast market keeps its own list
  T.price.bid = 4000; T.alerts = [{ id: 2, sym: 'XAUUSD', price: 3999, up: false }]; T.price.bid = 3998; F.ev('acctTick')(true, false); assert.equal(F.ev('_rung').length, 2);
  T.alerts = [{ id: 3, sym: 'XAUUSD', price: 1, up: true }]; F.ev('_sim = { hits: [] }'); F.ev('acctTick')(true, false); assert.equal(F.ev('_rung').length, 2); F.ev('_sim = null');
  assert.match(section('function updateLive(){', '\n}\n'), /if\(XC\.follower && !XC\._drvRings\) alertsCheck\(\);[\s\S]*?A SHEET OVER THE PAGE/, 'a mirror of an older driving device: on every quote it is told, a window open or not (else the frame says it: tests/two-phones-12-25.test.mjs)');
});

test('the MARGIN CALL line shows the level of now, comes and goes with the account, and does not flap at the edge (63)', () => {
  const S = { trading: { marginCallLevel: 100, stopOutLevel: 50 } }, A = { _acc: { marginLevel: 300 } }, line = { textContent: '' }; let shut = false;
  const c = vm.createContext({ S, B: () => A, bkId: () => '1', L, fmt: (x, d) => Number(x).toFixed(d), curSym: () => 'XAUUSD', instrumentClosed: () => shut, recalcAccount() {}, document: { querySelector: () => line } });
  vm.runInContext(section('let _banNow = ', 'function topBanner(){') + fn('function topBanner(){'), c);
  assert.equal(c.topBanner(), ''); c.bannerLive(); assert.ok(!S._needRender);
  A._acc.marginLevel = 80; c.bannerLive(); assert.equal(S._needRender, true, 'the page one is on is drawn again with it'); S._needRender = false; line.textContent = /<div class="err-banner">(.*?)<\/div>/.exec(c.topBanner())[1]; assert.match(line.textContent, /80\.0%/);
  A._acc.marginLevel = 67.2; c.bannerLive(); assert.match(line.textContent, /67\.2% \(Stop Out 50%\)/); assert.ok(!S._needRender, 'only its words');
  A._acc.marginLevel = 101; c.bannerLive(); assert.match(line.textContent, /101\.0%/, 'at the edge it stays'); assert.ok(!S._needRender);
  A._acc.marginLevel = 308; c.bannerLive(); assert.equal(S._needRender, true, 'over: gone'); S._needRender = false; assert.equal(c.topBanner(), ''); A._acc.marginLevel = 101; c.bannerLive(); assert.ok(!S._needRender, 'and 101 % does not bring it back');
  A._acc.marginLevel = NaN; assert.equal(c.topBanner(), ''); shut = true; c.bannerLive(); assert.equal(S._needRender, true, 'the market shut: its line as well');
  // a page that draws no line asks for one render, not for one on every beat
  S._needRender = false; c.bannerLive(); assert.ok(!S._needRender);
});

// the page's arithmetic of the ranking, on plain figures
const rank = (o = {}) => { const c = vm.createContext({ L, fmt: (x, d) => Number(x).toFixed(d), clamp: (x, a, b) => Math.min(b, Math.max(a, x)), innerWidth: 360, S: { dayLog: [], crowd: {}, cap: {} }, B: () => ({ _acc: { equity: o.eq } }), bkId: () => '1', bookRate: () => 1, accMoney: x => '$' + x.toFixed(2), money: x => '$' + x.toFixed(2), ...o });
  vm.runInContext(section('const ownMark = o =>', "// the system's own ledger rows") + section('const crSign = ', '// the period as it is said') + section('// the equity of the period only', '/* HOW THE TRADER TRADES') + fn('function crOwnSums(m, per){') + '\nthis.F = { crSums, crCalc, crDays, crFall, crRing, crTrSums, crOwnSums };', c); return c; };

test('«Сейчас» is what the account is worth now: the start, the result and the money that came or went add up to it (30, 71)', () => {
  const c = rank(), { crSums, crCalc } = c.F, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ' + b);
  // the kernel's own formula of the return (retOf): (equity − start − flow) / (start + max(0, flow)); all time: (equity + out − in) / in
  let k = 7; const rnd = () => (k = (k * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) { const start = 50 + rnd() * 5000, flow = rnd() < .3 ? 0 : (rnd() - .6) * start * .9, eq = rnd() * 9000, r = (eq - start - flow) / (start + Math.max(0, flow)), x = crSums(i % 2, r, start, flow, 0, 0); near(x.now, eq); near(x.a + x.g + x.io, x.now); near(x.a, start);
    const dep = 100 + rnd() * 9000, wd = rnd() * 9000, y = crSums(2, (eq + wd - dep) / dep, 0, 0, dep, wd); near(y.now, eq); near(y.a, dep); near(y.a + y.g + y.io, eq); }
  const h = crCalc(2, crSums(2, (8.25 + 832.59 - 622.51) / 622.51, 0, 0, 622.51, 832.59), x => (x < 0 ? '-' : '') + '$' + Math.abs(x).toFixed(2), ['a', 'b']);
  assert.match(h, /id="a">\$8\.25</, 'the trader of the audit has $8.25, not $840.84'); assert.match(h, /id="b">\+\$218\.33</); assert.match(h, /cr-io">Выведено за это время: \$832\.59\./);
  assert.ok(!/cr-io/.test(crCalc(0, crSums(0, .1, 100, 0, 0, 0), x => '$' + x.toFixed(2), ['a', 'b'])), 'nothing came or went: nothing said'); assert.match(crCalc(0, crSums(0, .1, 100, 50, 0, 0), x => '$' + x.toFixed(2), ['a', 'b']), /Пополнено/);
  assert.match(crCalc(0, crSums(0, .1, 1e8, 0, 0, 0), x => 'Rp ' + x.toLocaleString('en-US'), ['a', 'b']), /class="cr-calc col"/, 'fifteen characters each: one under another (73)'); assert.match(html, /\n\.cr-calc\.col\{flex-direction:column/);
  const own = rank({ eq: 1000, S: { dayLog: [], crowd: { own: { 1: [{ e: 100000, f: 50000 }] } }, cap: { own: { 1: { d: 90000, w: 60000 } } } } }).F.crOwnSums;
  assert.deepEqual(plain(own({ r: .2 }, 0)), plain(crSums(0, .2, 1000, -200, 0, 0)), 'mine: $200 taken out since Monday'); assert.deepEqual(plain(own({ r: 0 }, 2)), { a: 900, now: 1000, g: 700, io: -600 });
});

test('the trader\'s fall and his curve are his trading\'s: money taken out is no loss, money paid in hides none (196)', () => {
  const D = 864e5, S = { dayLog: [5, 4, 3, 2, 1].map(d => ({ endedAt: d * D })), crowd: {}, cap: {} }, F = rank({ S }).F, near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, (m || '') + ' ' + a + ' ' + b);
  const p = { ring: [1000, 1200, 700, 720, 720], eq: 740, money: [{ t: 2.5 * D, k: 3, a: 500 }, { t: .2 * D, k: 1, a: 1000 }], b0: [1000, 1000, 1000], dy: [4, 5, 5], fw: [-500, -500, -500] };
  assert.deepEqual(plain(F.crDays(p)).map(x => x.f), [0, 0, -500, 0, 0, 0]); near(F.crFall(p), 0, 'every day up, $500 taken out: no fall');
  const up = { ...p, ring: [1000, 500, 1100, 1100, 1100], eq: 1100, money: [{ t: 2.5 * D, k: 2, a: 700 }], fw: [700, 700, 700] }; assert.ok(F.crFall(up) > .5, 'half lost, then $700 paid in: the fall is told, ' + F.crFall(up)); near(F.crFall({ ring: [100, 0, 100], eq: 100, money: [{ t: 4.5 * D, k: 2, a: 100 }] }), 1, 'wiped out');
  near(F.crFall({ ring: [100, 80], eq: 90, money: [] }), .2);
  const c = plain(F.crRing(p, 1)); assert.deepEqual(c, [1000, 1000, 1200, 1200, 1220, 1220, 1240], 'the line ends at the start and the result together'); assert.equal(plain(F.crRing({ ...p, money: [] }, 1)).at(-1), 1240, 'a move his page does not list any more: at the start');
});

test('the ranking\'s words: nobody but the first is better than 100 %, a gap is never 0.0 %, no trader stands twice above me (190, 191)', () => {
  const said = m => { const c = vm.createContext({ L, clamp: (x, a, b) => Math.min(b, Math.max(a, x)), crTop: () => 'Топ', fmt: x => String(x), CR_IN: [], LP: () => '', crowdCur: () => ({ K: { rank: () => ({ rows: [[1, m.r + .0001, 0, 0, 1]] }) } }) });
    vm.runInContext(section('const crPct = ', '\n').replace('fmt(Math.abs(r) * 100, Math.abs(r) >= 10 ? 0 : 1)', '(Math.abs(r) * 100).toFixed(1)') + '\n' + fn('function crSay(m, per, f, left){'), c); return c.crSay(m, 0, 0, 0); };
  for (const place of [2, 3, 4]) assert.match(said({ place, n: 822, r: .3 }), /Лучше, чем 99%/); assert.match(said({ place: 51, n: 822, r: .3 }), /До топ-50 не хватает 0\.1%/); assert.match(said({ place: 822, n: 822, r: -1 }), /чем 0%/);
  const src = section('  let near = "";', '\n  }else if(!put && !m.place'), near = (place, shown) => { const all = Array.from({ length: 60 }, (_, k) => [k + 1, 1 - k / 100, 0, 0, 1]), c = vm.createContext({ put: false, worst: false, per: 0, f: 0, n: shown, mine: '[ME]', row: (r, k) => '[' + r[0] + '@' + k + ']', m: { place, r: 1 - (place - 1.5) / 100 }, list: { rows: all.slice(0, shown) },
    crowdRankList: (p, f, w, lim, off) => ({ rows: all.slice(off, off + lim) }) }); vm.runInContext(src + '\n}\nthis.near = near;', c); return c.near; };
  assert.equal(said({ place: 1, n: 1, r: -.002 }), 'Пока место есть только у вас.'); assert.match(said({ place: 1, n: 5, r: .3 }), /^Вы первый среди всех/);
  // no live traders here (another device drives, or they are still being read): an account the stored list does not have yet has traded all the same
  const me = (board, ret, deals) => { const c = vm.createContext({ PRIMARY_ACCT: '1', acctView: () => 'b', crowdCur: () => null, bookOf: () => ({}), crowdOwnRet: () => ret, crOwnDeals: () => deals, r7Ret: () => null }); vm.runInContext(fn('function crMe(b, per, f){'), c); return plain(c.crMe({ n: 356, need: 5, me: board }, 0, 0)); };
  assert.deepEqual(me([null, { id: '1', r: .1, place: 7, d: 9 }], -.002, 9), { place: null, n: 357, r: -.002, d: 9, need: 5 }); assert.equal(said({ place: null, n: 357, r: -.002 }), 'Место появится, когда обновится рейтинг.');
  assert.deepEqual(me([{ id: 'b', r: .1, place: 7, d: 9 }], .2, 11), { place: 7, n: 357, r: .2, d: 11, need: 5 }, 'the place of the list, the result of now'); assert.equal(me([], null, 0), null, 'not a deal yet: «Закройте первую сделку»'); assert.equal(me([], .1, 2).place, null);
  // a market so young that nobody has a place yet: I stand in the list once
  const T = m => { const c = vm.createContext({ L, LP: (n, f) => f.split('|')[0], S: { ui: {}, crowd: { boards: [{}] } }, crMe: () => m, crowdRankList: () => ({ n: 0, m: 0, need: 1, rows: [] }), acctView: () => '1', acctMeta: () => ({}), acctPrimaryMeta: () => ({}), acctLabel: () => '№1', escHtml: s => s, fmt: x => String(x), crPct: x => String(x), CR_IN: [] }); vm.runInContext(fn('function crTable(){'), c); return c.crTable().h.split('cr-row me').length - 1; };
  assert.equal(T({ place: 1, n: 1, r: -.002, d: 11, need: 1 }), 1); assert.equal(T({ place: null, n: 0, r: .1, d: 0, need: 1 }), 1);
  assert.equal(near(51, 50), '[ME][51@52][52@53]', 'right under the last row shown'); assert.equal(near(52, 50), '[51@51][ME][52@53][53@54]'); assert.equal(near(55, 50).replace(/<[^>]*>/g, ''), '…[53@53][54@54][ME][55@56][56@57]');
});

test('the traders themselves: nobody takes out a dollar, a news trader does not «rest», and his page names only what he does (166, f18-8)', () => {
  const E = launched({ seed: 5, n0: 500 }); E.S.events = []; E.play(864e5 * 6); const K = E.ev('crowdCur')().K; let out = 0, rest = 0, news = 0;
  for (let i = 0; i < K.top; i++) { const p = K.profile(i); if (!p) continue; for (const m of p.money) if (m.k === 3) { out++; assert.ok(m.a >= 9.99, 'a withdrawal of $' + m.a); } if (p.arch === 4) { news++; if (p.wait && p.wait[0] === 'rest') rest++; } }
  assert.ok(out > 3, 'winners do take money: ' + out); assert.ok(news > 5); assert.equal(rest, 0);
  const how = section('const how = !text.length', 'const lvl = '); assert.match(how, /p\.a === 8 \|\| p\.a === 4 \? "" : fact\(L\("Обычно торгует"\)/); assert.match(how, /h\[1\] && p\.a !== 6 \? L\(p\.a === 4 \? "ставит всегда"/); assert.match(how, /p\.a === 6 \|\| p\.a === 4 \? "" : fact\(L\("После убытка"\)/);
});

test('after a jump «за день» is against the day before, placed by the Worker that played it; with the traders off there is none (60)', async () => {
  const E = launched({ seed: 8, n0: 400, cost: .01 }), S = E.S; S.events = []; E.play(864e5 * 3);
  for (let i = 0; i < 12; i++) { const id = E.openPosition(i % 2 ? 'sell' : 'buy', .05, {}); E.play(6e5); E.closePosition(S.positions[0].id, 'x'); } E.play(864e5 * 2);
  const own = () => S.crowd.own['1']; assert.ok(own() && own().pl && own().pl[2] > 0, 'a place of a day that ended live: ' + JSON.stringify(own() && own().pl)); own().pl = [777, 777, 777];
  let done = false; E.simJump(S.simClock + 864e5 * 4, null, {}).then(() => { done = true; }); await E.world.run(() => done);
  const pl = plain(S.crowd.own['1'].pl); assert.ok(pl && !pl.includes(777), 'not the place from before the jump: ' + pl); const K = E.ev('crowdCur')().K; assert.ok(pl[2] >= 1 && pl[2] <= K.top + 1); const now = K.above(2, 0, E.ev('crowdOwnRet')(S, 2)).above + 1; assert.ok(Math.abs(now - pl[2]) < 60, `yesterday ${pl[2]}, now ${now}`);
  E.ev('crowdNewDay0 = crowdNewDay0'); S.crowd.on = false; if (!E.ev('crowdCur')()) { E.ev('crowdNewDay')(); assert.equal(S.crowd.own['1'].pl, null); }
});

test('R7\'s feed: a post is told when it comes out, whatever its number; nothing of the stop after the trade is over (72, 164)', () => {
  const E = engine({ crowd: false, seed: 4 }), S = E.S, M = 60000; delete S.genTo; S.sig = E.ev('r7Defaults')(); S.sig.on = true; const g = S.sig, t0 = S.simClock, tell = E.ev('globalThis.r7Text = p => p.k + " " + p.a.join(); r7Notify'), said = () => E.log.toasts.filter(t => /R7/.test(t[1])).length;
  g.posts = [{ id: 1, t: t0 - M, k: 'zone0', a: [1, 4000, 3995, 0], s: 1, n: 1 }, { id: 2, t: t0 + 4 * M, k: 'sl', a: [3990], s: 1, n: 1 }, { id: 3, t: t0 + M, k: 'fill', a: [4000, 0], s: 1, n: 1 }]; g.seen = 0; g.seq = 4;
  tell(); assert.equal(said(), 1); S.simClock = t0 + 1.5 * M; tell(); assert.equal(said(), 2, '«Цена в зоне»'); tell(); assert.equal(said(), 2);
  S.simClock = t0 + 4.2 * M; tell(); assert.equal(said(), 3, 'and the stop, though its number is lower'); assert.match(E.log.toasts.at(-1)[1], /3990/); tell(); assert.equal(said(), 3);
  S.ui.tab = 'channel'; S._needRender = false; S.simClock += M; g.posts.push({ id: 2.5, t: S.simClock, k: 'morning', a: [], s: 1, n: 1 }); tell(); assert.equal(S._needRender, true, 'on the open page: it is drawn');
  E.ev('r7Shift')(-864e5); S.simClock -= 864e5; const n = said(); S.ui.tab = 'markets'; tell(); assert.equal(said(), n, 'the clock sent back a day: nothing is told twice');
  const end = (posts, seenT, how) => { const at = S.simClock; g.posts = posts.map(([id, k, dt]) => ({ id, k, t: at + dt, a: [4000], s: 1, n: 1 })); g.seq = 50; g.seenT = seenT == null ? 0 : at + seenT; g.day = null; g.st = E.ev('r7Defaults')().st;
    g.cur = { hid: 10, zid: 11, kind: 'mkt', side: 1, lv: [4000], f: [1], nF: 1, best: 4000, avg: 4000, peak: 4012, sl: 4000.3, sl0: 3990, be: true, now: null, shotAt: 1e9, risk: 0, t0: at - 30 * M, exp: at + 9e6, id: 10 }; E.ev('r7End')(g.cur, how, at, 4010); return g.posts.map(p => [p.k, p.t - at]); };
  let p = end([[10, 'head', -30 * M], [11, 'mkt', -29 * M], [20, 'be', 12000], [21, 'trail', 25000]], null, 'ex'); assert.ok(!p.some(x => x[0] === 'be' || x[0] === 'trail'), 'not out yet: never'); assert.ok(p.some(x => x[0] === 'ex'));
  p = end([[10, 'head', -30 * M], [20, 'be', 6000]], 8000, 'ex'); const be = p.find(x => x[0] === 'be'), ex = p.find(x => x[0] === 'ex'); assert.ok(be && ex[1] > be[1], 'read already: the end is written after it');
  p = end([[9, 'be', 5000], [10, 'head', -30 * M]], null, 'cut'); assert.ok(p.some(x => x[0] === 'be'), 'another signal\'s words are its own');
});

test('the wallet is of one moment: «Сегодня» and «Итого», the open positions and the last operations go together (70)', () => {
  const els = {}, el = id => els[id] || (els[id] = { innerHTML: '', dataset: {} }), V = { c: 5e8, d0: 5e8, fl: -100, av: 4e8, cli: 3e8, tally: 1e8, n: 446, tot: { all: 9 }, day: { all: -19136 }, ins: null }; let rows = 'one'; const held = { size: 0 }, S = { ui: {} };
  const c = vm.createContext({ S, L, document: { getElementById: el }, capView: () => V, walletBalHTML: x => String(x), g3dTick() {}, fitText() {}, capIncome: d => ({ cm: 1, sw: 2, pl: 3, all: d.all }), capSgn: x => String(x), capPct: () => '0%', capUsd: x => String(x), walletBig: x => String(x), fmt: x => String(x), capCurveSVG: () => ({ key: 1, svg: '', d: 0, dd: 0 }),
    capOpenRows: () => rows, walletRows: () => [rows], walletLedgerRow: x => '<p>' + x + '</p>', _xcPtrs: held });
  vm.runInContext(section('function walletIncome(V){', 'function screenWallet(){') + section('let _walLiveAt = 0', '\n') + '\n' + fn('function walletLive(force){'), c);
  c.walletLive(true); V.day.all = -21758; rows = 'two'; c.walletLive(true); assert.match(els.wiToday.innerHTML, /-21758/); assert.match(els.wInc.innerHTML, /Итого<\/span><span class="mono neg">-21758</); assert.match(els.wOpenBox.innerHTML, /two/); assert.equal(els.wLed.innerHTML, '<p>two</p>');
  held.size = 1; rows = 'three'; c.walletLive(true); assert.match(els.wLed.innerHTML, /two/, 'rows do not move under a finger'); held.size = 0; c.walletLive(true); assert.match(els.wLed.innerHTML, /three/);
  V.ins = { t: 1 }; c.walletLive(true); assert.equal(S._needRender, true, 'insolvent: the page is drawn with its line');
});

test('the ranking: my row goes with my card, the list is brought up to date when nobody touches it, a class does not grow (192, 193)', () => {
  let m = { place: 143, n: 354, r: .004, d: 5, need: 1 }, list = 'A', now = 1e5, bound = 0; const S = { ui: { tab: 'crowd' }, crowd: { boards: { 0: {} } } }, els = {}, el = id => els[id] || (els[id] = { textContent: '', className: 'mono', innerHTML: '', tagName: 'B', querySelector: () => null }), ptr = { size: 0 };
  const c = vm.createContext({ S, L, LP: (n, f) => f.split('|')[0], document: { getElementById: el }, addEventListener() {}, performance: { now: () => now }, crMe: () => m, crOwnSums: () => ({ now: 101, g: 1 }), curOf: () => 'USD', B: () => ({}), accMoney: x => '$' + x, crSign: x => '+$' + x, fmt: x => String(x), crPct: x => (x * 100).toFixed(1) + '%', crSay: () => '', crTable: () => ({ h: list }), crMeta: () => 'meta', modalEl: null, _xcPtrs: ptr, crowdProfile: () => null });
  vm.runInContext(fn('function setTxt(id, txt, cls){') + section('let _crDrawn = "", ', 'function crowdLive(){') + fn('function crowdLive(){') + '\ncrBind = () => { globalThis._b = (globalThis._b || 0) + 1; };', c);
  c.crowdLive(); assert.equal(els.crPlace.textContent, '№143 из 354'); assert.equal(els.crMyN.textContent, '143'); assert.equal(els.crMyR.textContent, els.crRet.textContent);
  for (let i = 0; i < 9; i++) { m = { ...m, r: i % 2 ? .01 : -.01 }; c.crowdLive(); } assert.ok(['mono pos', 'mono neg'].includes(els.crRet.className), els.crRet.className); assert.equal(els.crMyR.className, els.crRet.className);
  assert.equal(els.crList.innerHTML, 'A'); list = 'B'; now += 2000; c.crowdLive(); assert.equal(els.crList.innerHTML, 'A', 'not every second'); ptr.size = 1; now += 5000; c.crowdLive(); assert.equal(els.crList.innerHTML, 'A', 'a finger is down'); ptr.size = 0; c.crowdLive(); assert.equal(els.crList.innerHTML, 'B'); assert.ok(c._b >= 2, 'its rows open their traders');
  assert.match(section('  }else if(S.ui.tab === "trader")'.slice(0, 0) + 'function crowdLive(){', '\n}\n'), /setTxt\("trAll", signMoney\(all\)/); assert.match(html, /id="trAll">\$\{signMoney\(p\.eq \+ p\.wd - p\.dep\)\}/);
  assert.match(section('  act("back", ()=>{', '\n  });'), /nav\(S\.ui\.traderFrom === "channel" \? "channel" : "crowd"\)/, '«‹» from R7\'s trades: his channel (179, 194)');
});

test('a tab opens with the page laid out once: figures already fitted are not measured again, sizes are read before anything is written, the other tabs are laid out ahead (124)', () => {
  // a figure's size is remembered by its name, its length and its box; a word is measured every time
  let reads = 0; const root = { dataset: { glass: 'on' } }, mk = (id, text, w = 100, need = 150) => { const e = { id, className: 'mono', textContent: text, style: { fontSize: '' }, clientWidth: w, classList: { contains: () => false } }; Object.defineProperty(e, 'scrollWidth', { get() { reads++; return Math.round(need * (parseFloat(e.style.fontSize || 20) / 20)); } }); return e; };
  const c = vm.createContext({ document: { documentElement: root }, getComputedStyle: e => ({ fontSize: e.style.fontSize || '20px' }) }); vm.runInContext('let _fitGen = 1;\n' + section('const _fitMemo = new Map()', '/* everything a live redraw') + '\nthis.F = { fitText, fitAll, gen(){ _fitGen++; } };', c);
  const a = mk('wlBid-X', '15,116.33'); c.F.fitText(a, 9); assert.equal(a.style.fontSize, '13px'); assert.ok(reads > 3); reads = 0;
  const b = mk('wlBid-X', '14,009.71'); c.F.fitText(b, 9); assert.equal(b.style.fontSize, '13px', 'the next page\'s element has it at once'); assert.equal(reads, 0);
  const big = mk('wlBid-X', '115,116.33', 100, 170); c.F.fitText(big, 9); assert.ok(reads > 0, 'another length: measured'); reads = 0; const name = mk('pfName', 'Шщжмю'); c.F.fitText(name, 9); reads = 0; c.F.fitText(mk('pfName', 'Иллли'), 9); assert.ok(reads > 0, 'a name: measured');
  reads = 0; root.dataset.glass = 'off'; c.F.fitText(mk('wlBid-X', '15,116.33'), 9); assert.ok(reads > 0, 'another look, other sizes'); reads = 0; c.F.gen(); c.F.fitText(mk('wlBid-X', '15,116.33'), 9); assert.ok(reads > 0, 'a new width or font');
  // the chart's buttons: every size, then the glass; and the glass once the chart is drawn
  const log = [], btn = k => ({ isConnected: true, classList: { contains: () => false }, get offsetWidth() { log.push('read'); return 30 + k; }, get offsetHeight() { return 30; } }), bs = [btn(0), btn(1), btn(2)], box = { getBoundingClientRect: () => ({ left: 0, top: 0 }), parentElement: { querySelector: () => null, querySelectorAll: () => bs } };
  const z = vm.createContext({ chart: {}, lgGlass: () => log.push('glass') }); vm.runInContext(fn('function chartZones(c, after){'), z); const lay = z.chartZones(box, true); assert.deepEqual(log, ['read', 'read', 'read']); lay(); assert.deepEqual(log.slice(3), ['glass', 'glass', 'glass']);
  assert.match(section('function setupChartCanvas(){', '\n}\n'), /const glass = chartZones\(c, true\);[\s\S]*\n  drawChart\(\);\n  glass\(\);$/);
  // the tabs laid out ahead: unseen, without a name or an act, one a calm moment, taken away at once
  const seen = [], jobs = []; let pruned = 0; const body = { append(d) { seen.push(d); } }, S = { ui: { tab: 'markets', theme: 'light' } };
  const w = vm.createContext({ S, LANG: 'ru', vpW: () => 412, LG_LENS: false, glassOn: () => true, modalEl: null, OT: null, otNew: () => ({ G: 0 }), otMarkup: () => '', appMenuMarkup: () => '', getComputedStyle: () => ({ borderTopLeftRadius: '0' }), console, pageGlass() {}, lgGlass() {}, lgPrune() { pruned++; }, otGhost() { seen.push({ ghost: true, gone: true, style: { cssText: '' } }); },
    document: { body, querySelector: () => null, createElement: () => ({ style: {}, setAttribute() {}, remove() { this.gone = true; }, querySelectorAll: () => [], firstChild: { offsetWidth: 1, offsetHeight: 1 } }) }, calmDo: (k, f) => jobs.push(f), screenChart: () => '<b id="chBid" data-act="quickbuy" class="mono">1</b>', screenTrades: t => '<i data-sub="' + t + '">p</i>', screenMore: () => 'more', screenPrefs: () => 'prefs' });
  vm.runInContext('let _sheetWarm = "", _tabsDrawn = "";\n' + fn('function sheetWarm(){') + 'this.warm = sheetWarm;', w); w.warm(); assert.equal(jobs.length, 1); while (jobs[0]()); const pages = seen.filter(d => /visibility:hidden/.test(d.style.cssText) && /position:fixed;left:0/.test(d.style.cssText)); assert.deepEqual(pages.map(d => d.innerHTML), ['<b class="mono">1</b>', '<i>p</i>', 'more', 'prefs']); assert.ok(seen.every(d => d.gone)); assert.equal(pruned, 4); assert.equal(seen.filter(d => d.ghost).length, 1, 'the order\'s window is drawn once too (2026-12-31)');
  // (the opening has drawn them all: only the big windows are left to lay out - 2026-12-30)
  seen.length = 0; vm.runInContext('_sheetWarm = ""; _tabsDrawn = "ru|light|412"; this.warm();', w); while (jobs[1]()); assert.equal(seen.filter(d => /position:fixed;left:0/.test(d.style.cssText)).length, 0);
});
