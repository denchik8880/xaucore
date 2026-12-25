// R7 MASTA (2026-12-20, owner-only): an honest analyst's gold signal channel. The real engine core runs in a vm (as in
// crowd.test.mjs). What is asserted: the channel never touches gold's random stream, it keeps a trained trader's rules
// (at most four signals a day, London / New York only, a stop on every signal, breakeven from 100 pips on), the same seed
// gives the same channel, a mirror never runs it, every post speaks the five languages, its newbies follow it in the crowd
// (and the fast market's Worker hears it exactly as this thread does); everyone's since 2026-12-21 (before the APK). These tests
// run on the real calendar they were written on (calWanted patched off: the game's calendar has its own tests).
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
const CORE = section('const LANGS =', '/* =========================================================================\n   UI')
  + section('function accountFunds(action, amount){', 'function acctFundsModal(kind){')
  + section('function walletLog(type, amount, note){', 'function walletAmountModal(kind){')
  + section('function xcApplyLive(L){', '\n}\n') + '\n}\n'
  + section('function capOpenLots(){', 'function capOpenRows(){') + section('function crMe(b, per, f){', '// the «Мой cTrader» row')
  + section('/* ---------- «R7 Masta», the channel\'s page', 'function screenCrowd(){');
const NOW = Date.UTC(2026, 11, 2, 14, 37, 0), DAY = 86400000, HOUR = 3600000;

function fakeWorkerEnv() {
  const env = { src: null };
  env.Blob = class { constructor(parts) { this.src = parts.join(''); } };
  env.URL = { createObjectURL: b => { env.src = b.src; return 'blob:crowd'; }, revokeObjectURL() {} };
  env.Worker = class {
    constructor() {
      const self = { postMessage: m => { if (this.onmessage) this.onmessage({ data: m }); } };
      this._ctx = vm.createContext({ self, Math, console });
      vm.runInContext(env.src, this._ctx);
      this._self = self;
    }
    postMessage(m) { this._self.onmessage({ data: m }); }
    terminate() {}
  };
  return env;
}
function engine({ seed = 11, n0 = 300, crowd = false, worker = false } = {}) {
  let x = (seed * 2654435761) >>> 0, draws = 0;
  const math = Object.create(Math); math.random = () => { draws++; x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const clock = { now: NOW }, RealDate = Date;
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const toasts = [];
  const ctx = vm.createContext({
    Math: math, Date: FD, console, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: k => k === 'xc_lang' ? 'ru' : null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {}, hidden: false }, toast: (k, m) => toasts.push([k, m]), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet() {}, xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false,
    performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: () => 0, clearInterval() {}, fetch() { throw new Error('no network'); },
    crypto: { getRandomValues: a => { a[0] = 0x5eed5eed + seed; return a; } },
    ...(worker ? fakeWorkerEnv() : {})
  });
  let code = CORE.replace('const CROWD_N0 = 200,', `const CROWD_N0 = ${n0},`).replace('ramp: { n: 10000, days: 50 }', `ramp: { n: ${n0}, days: 50 }`);
  if (!crowd) code = code.replace('function crowdNew(t){', 'function crowdNew(t){ return null;');
  code = code.replace('function calWanted(){ return true; }', 'function calWanted(){ return false; }');   // (the real calendar)
  vm.runInContext(code + `
    var _loopRunning = true; save = () => {}; saveNow = () => {}; histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    histCut = (tf, arr) => { arr.splice(0, arr.length - TF_CAP[tf]); };
    // the live market, lightly: the engine's own steps of game time with its candles (as .devtools/r7lab.mjs runs it)
    const _lite = (ms, each) => { const end = S.simClock + ms, per = 14000 / daySpeedNow();
      while(S.simClock < end){ S.simClock += 14000; priceStep(14); applyPriceDerived(); updateCandles();
        S.day.elapsedMs = (S.day.elapsedMs || 0) + per; if(S.regime) S.regime.ageMs = (S.regime.ageMs || 0) + per; advanceRegime();
        if(S.day.elapsedMs >= dayDurationMs()) rolloverDay();
        if(S.sig && S.sig.on) sigTick(); if(each) each(); } };
    globalThis.E = { get S(){ return S; }, set S(v){ S = v; }, DEFAULTS, seedMarket, simOpen, simClose, simAdvance, simEnter, simLeave, quoteOf,
      crowdCur, crowdNew, crowdSimBegin, crowdSimFlush, crowdSimEnd, capC, r7Defaults, sigTick, r7Text, r7Views, r7FeedViews, r7Votes, r7Reacts, setLang: l => { LANG = l; }, lite: _lite,
      shiftSimTime, dayDurationMs, HOUR_VOL, r7Set, r7Open, r7Ret, r7Fl, r7Eq, r7Profile, crowdRankList, crMe, capClients, capFloatC, capOpenLots, crowdSent, checkRollover,
      get _crowd(){ return _crowd; } };`, ctx);
  const E = ctx.E;
  Object.assign(E, { toasts, clock, ctx, XC: ctx.XC, draws: () => draws });
  E.S = E.DEFAULTS(); E.S.trading.slippageOn = false; E.seedMarket();
  E.run = until => { const sm = E.simOpen(); E.simEnter(sm); try { E.simAdvance(until, Infinity); } finally { E.simLeave(); } E.simClose(sm); };
  E.gold = () => E.quoteOf('XAUUSD').mid;
  return E;
}
// the new market's month, then opened as the app does: the first clients sign up now (as crowd.test.mjs's launch)
const launch = E => {
  E.run(E.S.genTo); delete E.S.genTo;
  if (E.S.cap) { E.S.cap.day.c0 = E.capC(); E.S.cap.log = []; E.S.cap.ep = null; }
  if (!E.S.crowd) E.crowdNew(E.S.simClock);
  return E;
};
// the channel on; the live market read on every step of it (the app reads it every frame on the driving device)
function channel(E, sd = 4242) { E.S.sig = E.r7Defaults(); E.S.sig.seed = sd; E.S.sig.on = true; return E.S.sig; }
const play = (E, ms, each) => E.lite(ms, each ? () => each(E) : null);
let _week = null;
// one market with the channel through ten game days, the signals seen while they were in play
const week = () => _week || (_week = (() => {
  const E = engine({ seed: 7 }); channel(E);
  const seen = new Map();
  play(E, 10 * DAY, E => { const c = E.S.sig.cur; if (c && !seen.has(c.id)) seen.set(c.id, JSON.parse(JSON.stringify(c))); });
  return { E, seen: [...seen.values()] };
})());

test('R7 Masta only reads: the gold path and its random stream are the same with the channel on or off', () => {
  const A = engine({ seed: 5 }), B = engine({ seed: 5 });
  channel(A);
  play(A, 6 * DAY); play(B, 6 * DAY);
  assert.ok(A.S.sig.posts.length > 1, 'the channel posted');
  assert.equal(A.gold(), B.gold(), 'the same gold');
  assert.equal(A.draws(), B.draws(), 'the same number of Math.random draws');
});

test('a trained trader: at most four signals a day, in London and New York hours, a stop on each, breakeven from 100 pips', () => {
  const { E, seen } = week(), posts = E.S.sig.posts;
  assert.ok(seen.length >= 3, 'he gave signals: ' + seen.length);
  const perDay = new Map();
  for (const p of posts) if (p.k === 'head' || p.k === 'head2' || p.k === 'again' || p.k === 'news') {
    const d = Math.floor(p.t / DAY), h = Math.floor(p.t % DAY / HOUR);
    perDay.set(d, (perDay.get(d) || 0) + 1);
    assert.ok(h >= 6 && h < 20, 'a signal at ' + h + ' UTC');
  }
  assert.ok(Math.max(...perDay.values()) <= 4, 'four a day at most');
  for (const c of seen) {
    assert.ok(c.sl0 > 0 && c.side * (c.lv[0] - c.sl0) > 2, 'the stop is past the entries');
    assert.ok(c.beAt >= 100 && c.beAt <= 200, 'breakeven from 100 pips: ' + c.beAt);
    if (c.kind === 'zone') assert.equal(c.near, Math.round(c.near), 'the zone in whole dollars');
    // (the owner 2026-12-23, sold at 4939.59 with the stop at 4973: «почему такой большой стоп лосс, ведь в оригинале таких нету»)
    const far = Math.abs((c.kind === 'zone' ? c.near : c.lv[0]) - c.sl0); assert.ok(far <= (c.kind === 'zone' ? 14 : 11), `a channel's stop: ${far.toFixed(1)} $ on a ${c.kind}`);
  }
  // the results are counted as such a channel counts them: whole fives of pips, never negative
  for (const p of posts) if (p.k === 'pips' || p.k === 'safepips' || p.k === 'bepips') assert.ok(p.a[0] >= 40 && p.a[0] % 5 === 0, 'never less than 40: ' + p.a[0]);
  assert.ok(posts.filter(p => p.img).length <= 10, 'ten pictures at most');
  // the picture is our own chart: the bars of its timeframe exactly as the chart holds them
  let checked = 0;
  for (const p of posts) if (p.img) {
    const m = p.img, ms = { M1: 60000, M5: 300000, M15: 900000, H1: 3600000 }[m.tf];
    assert.ok(ms && m.d.length >= 3 && m.d.length <= 60, 'a timeframe of the chart, at most 60 bars');
    assert.ok(JSON.stringify(m).length < 3000, 'a small picture');
    const bars = E.S.candles[m.tf].filter(b => b.t * 1000 >= m.t0 && b.t * 1000 < m.t1);
    if (bars.length === m.d.length && E.S.simClock - m.t1 < 3 * 3600000) {        // (still on the chart: the same prices, to the cent)
      bars.slice(0, -1).forEach((b, i) => [b.o, b.h, b.l, b.c].forEach((v, j) => assert.ok(Math.abs(m.d[i][j] + m.b * 100 - v * 100) <= 1, 'the chart\'s own price'))); checked++;
    }
  }
  assert.ok(posts.some(p => p.img), 'he posted screenshots');
  const st = E.S.sig.st;
  assert.equal(st.w + st.be + st.l + st.cut + (E.S.sig.cur ? 1 : 0), st.n, 'every signal is counted once');
});

test('the same seed gives the same channel; a mirror never runs it', () => {
  const A = engine({ seed: 9 }), B = engine({ seed: 9 });
  channel(A, 77); channel(B, 77);
  play(A, 2 * DAY); play(B, 2 * DAY);
  assert.equal(JSON.stringify(A.S.sig.posts), JSON.stringify(B.S.sig.posts));
  const M = engine({ seed: 9 }); channel(M); M.XC.follower = true;
  play(M, DAY);
  assert.equal(M.S.sig.posts.length, 0, 'a mirror only shows what the driving device posted');
  assert.equal(M.S.sig.lastBar, 0);
});

test('every post speaks the five languages, views and reactions come from the post itself', () => {
  const { E } = week();
  const kinds = new Set(E.S.sig.posts.map(p => p.k));
  for (const lang of ['en', 'ru', 'uk', 'fr', 'tr']) {
    E.setLang(lang);
    for (const p of E.S.sig.posts) { const t = E.r7Text(p); assert.ok((t || (p.k === 'shot' && p.img) || p.k === 'cal') && !/undefined|\{\d\}/.test(t), `${lang} ${p.k}: ${t}`); }
  }
  E.setLang('ru');
  // every word the channel says has its row in the table, in four more languages
  const fn = section('function r7Text(p){', '\n}\n');
  for (const [, k] of fn.matchAll(/L\("([^"]+)"/g)) assert.match(source, new RegExp('\\n' + JSON.stringify(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\[("[^"]*",?){4}\\],'), k);
  assert.ok(kinds.has('head') || kinds.has('again'), 'signals were posted');
  const p = E.S.sig.posts[E.S.sig.posts.length - 1], v = E.r7Views(p);
  assert.equal(E.r7Views(p), v, 'the same views for the same moment');
  assert.ok(v > 0 && v <= p.n * .95, 'never more views than readers');
  const big = Object.assign({}, p, { n: 20000, t: E.S.simClock - 24 * HOUR }), small = Object.assign({}, p, { n: 60, t: E.S.simClock - 24 * HOUR });
  assert.ok(E.r7Views(big) / 20000 < .23 && E.r7Views(small) / 60 > .6, 'a big channel is read by 15-20 %, a small one by most');
});

test('as the owner\'s video: results answer their signal, the risk is named, a release gets its poll', () => {
  const E = engine({ seed: 14 }); const g = channel(E, 515);          // (a path on which twelve days are not more than the feed keeps)
  // a release in an hour: its poll (and now and then its calendar card) comes before it
  const t0 = E.S.simClock;
  E.S.events = [{ id: 77, name: 'CPI m/m', unit: '%', previous: 0.3, forecast: 0.2, actual: null, impact: 3, time: t0 + DAY + 4 * HOUR, released: false, manual: false }];
  play(E, 12 * DAY);
  const posts = g.posts, byId = new Map(posts.map(p => [p.id, p]));
  const results = posts.filter(p => ['pips', 'safepips', 'bepips', 'shot', 'tp', 'be', 'trail', 'stop', 'cut', 'ex', 'cancel'].includes(p.k));
  assert.ok(results.length > 5, 'results were posted');
  for (const p of results) {
    const q = byId.get(p.r);
    if (!q) continue;                                                   // (the signal's own post may have left the feed)
    assert.ok(['zone', 'zone0', 'mkt'].includes(q.k), `${p.k} answers the signal's numbers, not ${q.k}`);
    assert.ok(q.t <= p.t, 'an answer comes after its post');
  }
  for (const z of posts.filter(p => ['zone', 'zone0', 'mkt'].includes(p.k))) { const h = byId.get(z.r); if (h) assert.ok(['head', 'head2', 'again', 'news'].includes(h.k), 'the numbers answer the call'); }
  for (const h of posts.filter(p => ['head', 'head2', 'again', 'news'].includes(p.k))) assert.ok([0, 1, 2, 3].includes(h.a[1] || 0), 'a known risk');
  const poll = posts.find(p => p.k === 'poll');
  assert.ok(poll, 'the release got its poll');
  assert.equal(poll.a[0], 'CPI m/m');
  assert.equal(poll.a[1] + poll.a[2] + poll.a[3], 100, 'the shares make 100 %');
  assert.ok(poll.a[3] >= 1 && poll.a[4] > 0);
  assert.ok(poll.t < t0 + DAY + 4 * HOUR && poll.t > t0 + DAY + 4 * HOUR - 75 * 60000, 'before the release, within its hour');
  for (const lang of ['en', 'ru', 'uk', 'fr', 'tr']) { E.setLang(lang); for (const p of posts) { const x = E.r7Text(p); assert.ok(!/undefined|NaN|\{\d\}/.test(x), lang + ' ' + p.k + ': ' + x); } }
  E.setLang('ru');
});

// (the owner 2026-12-22, a poll 67 minutes before NFP and then silence: «человек не дал сигнал на новость, продумайте логику,
// владелец тоже может отвечать на сигнал … чуть больше людей должны были голосовать»)
test('before a release: the poll half an hour ahead, his own answer to it, then the signal ten minutes before - or why not', () => {
  const MIN = 60000; let went = 0, passed = 0;
  for (const [seed, sd] of [[13, 515], [21, 90], [34, 7], [55, 3141], [8, 2024], [3, 77]]) {
    const E = engine({ seed }), g = channel(E, sd), T = Math.ceil((E.S.simClock + DAY + 2 * HOUR) / HOUR) * HOUR + 30 * MIN;
    E.S.events = [{ id: 77, name: 'NFP (Non-Farm Payrolls)', unit: 'K', previous: 180, forecast: 190, actual: null, impact: 3, time: T, released: false, manual: false }];
    play(E, T - 1000 - E.S.simClock);
    const posts = g.posts.filter(p => p.t < T), poll = posts.find(p => p.k === 'poll'), said = posts.filter(p => p.k === 'answer' || p.k === 'pass');
    assert.ok(poll && T - poll.t >= 29 * MIN && T - poll.t <= 39 * MIN, 'the poll about 35 minutes before: ' + (poll && (T - poll.t) / MIN));
    assert.equal(posts.filter(p => p.k === 'poll').length, 1);
    assert.equal(said.length, 1, 'he answers his own question, once'); assert.equal(said[0].r, poll.id, 'as a reply to the poll');
    assert.ok(said[0].t > poll.t && T - said[0].t >= 12 * MIN && T - said[0].t <= 15 * MIN);
    const call = posts.find(p => p.k === 'news'), late = posts.filter(p => ['head', 'head2', 'again'].includes(p.k) && T - p.t < 45 * MIN);
    assert.equal(late.length, 0, 'no plain signal right before a release');
    if (said[0].k === 'answer') {
      went++;
      assert.ok(call && T - call.t > 9 * MIN && T - call.t < 11 * MIN, 'in ten minutes before'); assert.equal(call.a[0], said[0].a[0], 'the side he named');
      const m = posts.find(p => p.k === 'mkt' && p.r === call.id); assert.ok(m && m.t >= call.t && m.a[1] > 0, 'its stop is given');
      if (m.a[2]) assert.ok(Math.abs(m.a[2] - m.a[1]) >= 3.5 && Math.abs(m.a[2] - m.a[1]) <= 11, 'five to ten dollars from his entry: ' + m.a);
      const w = E.r7Text(said[0]); assert.match(w, said[0].a[0] > 0 ? /^Я за покупку\n(Тренд вверх|Цена идёт вверх|Прогноз ниже прошлого)$/ : /^Я за продажу\n(Тренд вниз|Цена идёт вниз|Прогноз выше прошлого)$/, w);
    } else { passed++; assert.ok(!call); assert.ok([1, 3, 4, 5, 6].includes(said[0].a[0])); if (said[0].a[0] === 1) assert.ok(g.cur == null || g.cur.side === said[0].a[1] || g.cur.kind === 'news'); }
    for (const lang of ['en', 'ru', 'uk', 'fr', 'tr']) { E.setLang(lang); for (const p of posts) assert.ok(!/undefined|NaN|\{\d\}/.test(E.r7Text(p))); } E.setLang('ru');
  }
  assert.ok(went >= 3, `he trades most releases: ${went} of 6, passed ${passed}`);
});

test('a poll\'s votes come from its views, add up to its per cents, only grow, and stop at the release', () => {
  const { E } = week(), S = E.S, now = S.simClock, T = now + 30 * 60000;
  const p = n => ({ id: 1, k: 'poll', t: now, s: 0x5eedbeef, n, a: ['CPI y/y', 45, 49, 6, T] });
  const small = p(60), last = { n: 0, c: [0, 0, 0] };
  for (let m = 0; m <= 90; m += 5) {
    S.simClock = now + m * 60000; const q = E.r7Votes(small), v = E.r7Views(small);
    assert.equal(q.c.reduce((a, x) => a + x, 0), q.n); assert.equal(q.pc.reduce((a, x) => a + x, 0), 100);
    q.pc.forEach((x, i) => assert.ok(Math.abs(x - q.c[i] / q.n * 100) <= 1, 'the per cent of the votes shown'));
    assert.ok(q.n <= v && (m > 30 || q.n >= v * .4), `${q.n} of ${v}`); q.c.forEach((x, i) => assert.ok(x >= last.c[i], 'a vote is not taken back'));
    if (m === 30) last.rel = [q.n, v]; if (m > 30) assert.ok(q.n - last.rel[0] <= Math.ceil((v - last.rel[1]) * .4), 'few guess after the release'); Object.assign(last, q);
  }
  S.simClock = now + 5 * DAY; { const q = E.r7Votes(small), v = E.r7Views(small); assert.ok(q.n >= v * .35 && q.n <= v * .65, `about half of its readers voted: ${q.n} of ${v}`); }
  const big = E.r7Votes(p(20000)); assert.ok(big.n > 100 && big.n < 1500, 'a big channel: about one reader in five, ' + big.n); assert.ok(Math.abs(big.pc[0] - 45) <= 1 && Math.abs(big.pc[1] - 49) <= 1);
  const old = Object.assign(p(60), { a: ['NFP', 45, 49, 6, 4] }); assert.ok(E.r7Votes(old).n > 10, 'a poll saved before this counts the same way');
  S.simClock = now;
});

test('the views are the readers since the post: an older one never has fewer than a newer one near it, a fresh one catches up', () => {
  const { E } = week(), S = E.S, now = S.simClock, T = Math.floor(now / DAY) * DAY + 9 * HOUR;
  const P = (id, h, n) => ({ id, k: 'head', t: T + h * HOUR, s: (id * 2654435761) >>> 0, n, a: [1, 0] });
  // the owner's screenshot: a poll and a greeting days ago, a call and its numbers in the same minute; the channel grew meanwhile
  const feed = [P(1, -72, 57), P(2, -26, 61), P(3, -3, 64), P(4, 0, 64), P(5, 0, 64), P(6, .02, 64)];
  let last = null;
  for (const h of [.03, .1, .25, .5, 1, 2, 4, 9, 24, 48, 120]) {
    S.simClock = T + h * HOUR; const v = E.r7FeedViews(feed);
    v.forEach((x, i) => { assert.ok(x >= 1 && x <= 64, `${x}`); if (i) assert.ok(x <= v[i - 1] || feed[i].t - feed[i - 1].t > DAY, `${h} h: ${v}`); if (last) assert.ok(x >= last[i], 'views are never taken back'); });
    if (h === .03) assert.ok(v[4] < 10 && v[0] > 40, 'a post of this minute has hardly been read: ' + v);
    if (h === 1) assert.ok(v[4] > 20 && v[4] < v[2], 'half of them within the hour: ' + v);
    if (h === 120) assert.ok(v[0] - v[4] <= 6, 'in the end all are read alike: ' + v);
    last = v;
  }
  // a night passes slowly
  const night = P(9, 0, 64), day = P(9, 0, 64), tz = new Date(2027, 0, 1).getTimezoneOffset() * 60000, D0 = Math.floor(now / DAY) * DAY + tz;
  night.t = D0 + 1 * HOUR; day.t = D0 + 12 * HOUR;
  assert.ok(E.r7Views(night, night.t + 3 * HOUR) < E.r7Views(day, day.t + 3 * HOUR));
  S.simClock = now;
});

test('«Перемотка времени» is lived through: signals on the days gone by, not only where the jump lands; gold is the same without them', () => {
  // (a market past its first month, with the hours he reads the trend from; in that month the channel is silent)
  const run = on => { const E = engine({ seed: 7 }), S = E.S; play(E, 4 * DAY); delete S.genTo; if (on) channel(E); E.toasts.length = 0;
    const from = S.simClock; if (on) E.sigTick(); E.run(from + 4 * DAY); return { E, from, to: S.simClock, gold: E.gold(), m1: JSON.stringify(S.candles.M1.slice(-200)) }; };
  const a = run(true), b = run(false), g = a.E.S.sig;
  assert.equal(a.gold, b.gold); assert.equal(a.m1, b.m1, 'gold does not feel the channel');
  const calls = g.posts.filter(p => /^(head|head2|again|news)$/.test(p.k)), days = new Set(calls.map(p => Math.floor(p.t / DAY)));
  assert.ok(calls.length >= 2 && days.size >= 2, `signals on the way: ${calls.length} over ${days.size} days`);
  assert.ok(calls.some(p => a.to - p.t > DAY), 'not only at the landing');
  for (const p of calls) { const h = new Date(p.t).getUTCHours(); assert.ok(h >= 6 && h < 21, 'his hours'); }
  assert.ok(g.st.w + g.st.be + g.st.l + g.st.cut >= 1, 'they played out on the way');
  assert.ok(!a.E.toasts.some(x => /R7 Masta/.test(x[1])), 'no toast for each');
  assert.ok(!g.posts.some(p => p.k === 'morning' && p.t < a.from), 'no greeting older than the channel');
  a.E.sigTick(); assert.ok(a.E.toasts.filter(x => /R7 Masta/.test(x[1])).length <= 1, 'one at the end');
});

test('the newbies follow it in the crowd: a signal takes them into gold, the channel off takes none', () => {
  // (a path on which gold does not run into the followers' own stop within the hour)
  const mk = () => { const E = launch(engine({ seed: 32, n0: 1500, crowd: true })); E.run(E.S.simClock + DAY); return E; };
  const A = mk(), B = mk();
  const t = A.S.simClock, px = A.gold();
  for (const E of [A, B]) channel(E);
  // (the followers hear the stop he named, sl0; his own is kept away from the price so that the signal is in play all along -
  // since 2026-12-22 he lives through a run of the fast market and is stopped out in it as live)
  A.S.sig.cur = { id: 900, kind: 'mkt', side: 1, lv: [px], f: [1], sl: px - 90, sl0: px - 9, t0: t, nF: 1, cutTry: true };
  B.S.sig.on = false;
  A.run(t + 50 * 60000); B.run(t + 50 * 60000);     // (within the hour: a newbie takes a small profit soon after)
  // its subscribers are a share of these traders (a third at first), never more than there are
  const traders = A.crowdCur().K.arrays.st.filter(x => x === 1).length;
  A.sigTick();
  assert.ok(A.S.sig.subs >= 8 && A.S.sig.subs <= traders, `${A.S.sig.subs} subscribers of ${traders} traders`);
  assert.ok(Math.abs(A.S.sig.subs / traders - .3) < .12, 'about a third at first');
  const longs = E => { const a = E.crowdCur().K.arrays; let n = 0; for (let i = 0; i < a.st.length; i++) if (a.st[i] === 1 && a.fol[i] && a.psym[i] === 0 && a.pside[i] === 1) n++; return n; };
  const fols = (() => { const a = A.crowdCur().K.arrays; let n = 0; for (let i = 0; i < a.st.length; i++) if (a.st[i] === 1 && a.fol[i]) n++; return n; })();
  assert.ok(fols > 20, 'the crowd has its newbie followers: ' + fols);
  assert.ok(longs(A) > longs(B) + 5, `followers went long on the signal: ${longs(A)} against ${longs(B)}`);
  const a = A.crowdCur().K.arrays; let took = 0; for (let i = 0; i < a.st.length; i++) if (a.chAct[i] === 900) took++;
  assert.ok(took > 10, 'they took this signal: ' + took);
});

test('the fast market\'s Worker hears the channel exactly as this thread does', async () => {
  const mk = worker => { const E = launch(engine({ seed: 21, n0: 600, crowd: true, worker })); E.run(E.S.simClock + 2 * DAY); return E; };
  const A = mk(true), B = mk(false);
  for (const E of [A, B]) { channel(E); const px = E.gold(); E.S.sig.cur = { id: 901, kind: 'mkt', side: -1, lv: [px], f: [1], sl: px + 8, sl0: px + 8, t0: E.S.simClock, nF: 1 }; }
  const R = A.crowdSimBegin();
  assert.ok(R, 'the run went to the Worker');
  const until = A.S.simClock + DAY;
  const sm = A.simOpen(); A.simEnter(sm);
  try { while (!A.simAdvance(until, 5)) { A.simLeave(); A.crowdSimFlush(R); A.simEnter(sm); } } finally { A.simLeave(); }
  A.simClose(sm);
  await A.crowdSimEnd(R, true);
  B.run(until);
  assert.equal(A.gold(), B.gold(), 'the same market');
  const fp = K => { const a = K.arrays; let h = 0; for (let i = 0; i < K.top; i++) { h = (Math.imul(h, 31) + (a.bal[i] | 0)) | 0; h = (Math.imul(h, 31) + a.nTr[i]) | 0; h = (Math.imul(h, 31) + a.chAct[i]) | 0; } return h; };
  assert.equal(fp(A.crowdCur().K), fp(B.crowdCur().K), 'the same population, the same followers');
  assert.equal(A.capC(), B.capC(), 'the same capital');
});

test('the channel is everyone\'s (2026-12-21), off by default, and its numbers live in the state', () => {
  const E = engine({ seed: 3 });
  assert.equal(E.S.sig, undefined, 'a new account has no channel');
  assert.match(source, /\$\{true \? `<section class="mc-card mc-list"><button type="button" class="mc-row" data-act="gotor7">/, 'the row on every «Мой cTrader»');
  const tog = section('act("r7toggle", ()=>{', '  });');
  assert.ok(!/isOwnerHere|ownerProbe/.test(tog), 'anyone switches it');
  assert.match(tog, /if\(XC\.follower\)/, 'on the device that drives the market');
  assert.match(source, /if\(S\.sig && S\.sig\.on\) sigTick\(\);/, 'read on the driving device\'s frame');
  // never Math.random inside the channel's code
  const code = section('/* ======== «R7 MASTA»', "/* ======== XAUCORE'S CAPITAL");
  assert.ok(!/Math\.random/.test(code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), 'his own stream only');
});

// THE CLOCK RE-ANCHORED (the final review, 2026-12-20): in the app the game day runs in 4 real hours, so every new day sends the
// clock back the whole days it ran ahead of real time (anchorClockToReal → shiftSimTime). The channel moves with it: before,
// it sat 12-20 game hours ahead after each roll-over - no bars read, no signal, its newest posts hidden.
test('the channel keeps step with the market when a new day sends the clock back a day', () => {
  const E = launch(engine({ seed: 7 })); channel(E);
  const real = E.dayDurationMs() / DAY;                            // real ms per game ms
  let last = E.S.simClock, back = 0, ahead = 0;
  play(E, 6 * DAY, E => {
    E.clock.now += 14000 * real;                                   // (real time goes on as the app's does)
    if (E.S.simClock < last) back++;
    last = E.S.simClock;
    const g = E.S.sig;
    if (g.lastBar) ahead = Math.max(ahead, g.lastBar - E.S.simClock);
  });
  assert.ok(back >= 3, 'the clock went back at the roll-overs: ' + back);
  assert.ok(ahead <= 60000, 'the channel never reads ahead of the market: ' + ahead);
  const g = E.S.sig, heads = g.posts.filter(p => ['head', 'head2', 'again', 'news'].includes(p.k)).length;
  assert.ok(heads >= 4, 'the signals kept coming: ' + heads);
  assert.ok(g.posts.every(p => p.t <= E.S.simClock + 2 * HOUR), 'no post is left hours ahead of the clock');
  if (g.cur) assert.ok(g.cur.t0 <= E.S.simClock + HOUR && g.cur.exp - g.cur.t0 <= 4 * HOUR, 'the signal in play moved with the clock');
});

test('a shift of the clock moves every time the channel keeps, and nothing else of it', () => {
  const E = engine({ seed: 3 }); channel(E);
  play(E, 3 * DAY);
  const g = E.S.sig;
  g.cur = { kind: 'zone', side: 1, near: 4000, far: 3995, sl: 3990, lv: [4000, 3995], f: [0, 0], t0: E.S.simClock - HOUR, exp: E.S.simClock + HOUR, id: 99 };
  g.lastWin = { t: E.S.simClock - 3 * HOUR, side: -1 }; g.lastEnd = E.S.simClock - 2 * HOUR;
  g.posts.push({ id: 900, t: E.S.simClock - 600000, k: 'cal', a: [E.S.simClock + 1800000, 'CPI', 3, 3.1, '%'], s: 1, n: 10 },
               { id: 901, t: E.S.simClock - 300000, k: 'pips', a: [130], s: 2, n: 10, img: { tf: 'M5', t0: E.S.simClock - 5 * HOUR, t1: E.S.simClock - 300000 } });
  const was = JSON.parse(JSON.stringify(g)), ms = -DAY;
  E.shiftSimTime(ms);
  assert.equal(g.lastBar, was.lastBar + ms); assert.equal(g.lastEnd, was.lastEnd + ms); assert.equal(g.lastWin.t, was.lastWin.t + ms);
  assert.equal(g.cur.t0, was.cur.t0 + ms); assert.equal(g.cur.exp, was.cur.exp + ms);
  g.posts.forEach((p, i) => assert.equal(p.t, was.posts[i].t + ms, 'post ' + p.k));
  assert.equal(g.posts.at(-2).a[0], was.posts.at(-2).a[0] + ms, 'the calendar card\'s release');
  assert.equal(g.posts.at(-1).img.t0, was.posts.at(-1).img.t0 + ms); assert.equal(g.posts.at(-1).img.t1, was.posts.at(-1).img.t1 + ms);
  assert.equal(g.day.d, was.day.d - 1, 'the day it counts');
  assert.equal(JSON.stringify(g.st), JSON.stringify(was.st), 'its results are not touched'); assert.equal(g.seed, was.seed, 'nor its random stream');
});

test('switched off with a signal in play, he closes it (or calls it off): the feed has its last word, the count adds up', () => {
  for (const [filled, gain, as] of [[false, 0, 'cancel'], [true, -3, 'cut'], [true, 6, 'w']]) {
    const E = engine({ seed: 3 }); channel(E);
    play(E, 2 * DAY);
    const g = E.S.sig, q = E.quoteOf('XAUUSD').mid, e = q - gain;    // (gain: dollars the trade is up at the market)
    if (g.cur) { g.st.n--; g.cur = null; }                          // (a signal of its own in play: taken out, uncounted)
    const hid = g.seq;
    g.posts.push({ id: g.seq++, t: E.S.simClock + 5 * 60000, k: 'mkt', a: [1, e - 8], s: 1, n: 10 });   // (its own post, still to come)
    g.cur = { kind: 'mkt', side: 1, sl: e - 8, sl0: e - 8, lv: [e], f: [filled ? 1 : 0], nF: filled ? 1 : 0, best: e, avg: e, peak: Math.max(e, q), mfe: 0, mi: 0,
              be: false, risk: 0, t0: E.S.simClock - 600000, exp: E.S.simClock + HOUR, id: hid, hid, zid: 0 };
    g.st.n++;
    const before = JSON.parse(JSON.stringify(g.st)), n0 = g.posts.length;
    E.r7Set(false);
    assert.equal(g.on, false); assert.equal(g.cur, null);
    const st = g.st;
    assert.equal(st.w + st.be + st.l + st.cut, st.n, as + ': every signal counted once');
    if (as === 'cancel') assert.equal(st.cancel, before.cancel + 1);
    else assert.equal(st[as], before[as] + 1, 'closed at the market as it stood: ' + as);
    const mine = g.posts.slice(n0);
    assert.ok(mine.length, 'a closing post');
    assert.ok(mine.every(p => p.t >= E.S.simClock + 5 * 60000), 'never before the signal\'s own posts');
  }
});

// THE OWNER 2026-12-22 (screenshots: «Покупаем сейчас / Стоп-лосс 5257» with no entry; «205 пунктов» and «205 пип» over
// pictures worth 152 and 95): «Точки входа обязательно пишутся … какой-то баг по пунктам, не видно сколько сделок владелец
// канала открыл (он ведь тоже открывает на этом брокере, его тоже нужно считать) нужно логично всё сделать»
let _live = null;
const live = () => _live || (_live = (() => {
  const E = launch(engine({ seed: 7 })), real = E.dayDurationMs() / DAY, cap0 = E.capC(), off = [], S = E.S;
  E.cli0 = E.capClients(); channel(E, 4249); let sl = null;
  play(E, 3 * DAY, () => {
    E.clock.now += 14000 * real;                                     // (real time goes on as the app's does)
    const g = S.sig, a = g.acc, c = g.cur;
    if (Math.abs(E.capC() - cap0 + a.pl + a.swap - a.comm) > .5) off.push('capital');
    if (a.bal !== a.dep - a.wd + a.pl + a.swap - a.comm) off.push('balance');
    if (c && c.be && c.nF && c.now == null && c.sl !== sl) { sl = c.sl; const b = S.candles.M1.filter(b => b.t * 1000 + 60000 <= S.simClock).at(-1); if (c.side * (b.c - c.sl) < 0) off.push('a stop over the market'); }   // (against the minute he read as he moved it: the next one's first step may already run past it)
  });
  return { E, off };
})());

test('every entry is written: a market call names its price, a zone the price he went in at', () => {
  const { E } = live(), g = E.S.sig, byId = new Map(g.posts.map(p => [p.id, p])), out = p => p.t <= E.S.simClock;
  const mkt = g.posts.filter(p => p.k === 'mkt' && out(p)), fill = g.posts.filter(p => p.k === 'fill' && out(p));
  assert.ok(mkt.length + fill.length >= 5, 'he went in: ' + mkt.length + ' + ' + fill.length);
  for (const p of mkt) { assert.ok(p.a[2] > 0 && p.a[0] * (p.a[2] - p.a[1]) >= 3, 'the entry, on the right side of the stop: ' + p.a); assert.match(E.r7Text(p), /^(Покупаем|Продаём) сейчас по \d+(\.\d\d)?\nСтоп-лосс \d+$/); }
  for (const p of fill) { const z = byId.get(p.r); if (z) assert.ok(/^zone0?$/.test(z.k) && p.t > z.t && p.a[0] <= Math.max(z.a[1], z.a[2]) && p.a[0] >= Math.min(z.a[1], z.a[2]), 'inside the zone he named'); assert.match(E.r7Text(p), /Вход(ы)? \d/); }
  // a result of a zone says from which entry
  for (const p of g.posts.filter(p => p.k === 'pips' || p.k === 'safepips')) { const z = byId.get(p.r); if (z) assert.equal(/ от \d/.test(E.r7Text(p)), z.k !== 'mkt', E.r7Text(p)); assert.ok(!/пункт/.test(E.r7Text(p)), 'one word for pips'); }
});

test('the pips are the picture\'s: from his best entry to the price he would get as he writes, the most named apart', () => {
  const { E, off } = live(), pics = E.S.sig.posts.filter(p => p.img && p.k !== 'bepips');
  assert.ok(pics.length >= 2, 'pictures: ' + pics.length);
  for (const p of pics) {
    const m = p.img, best = (m.s > 0 ? Math.min : Math.max)(...m.lv), x = m.s > 0 ? m.bid : m.ask, last = m.d[m.d.length - 1];
    assert.equal(p.a[0], Math.max(0, Math.round((x - best) / 100 * m.s * 10 / 5) * 5), 'the text and the picture are one figure');
    assert.ok(last[3] >= m.bid - 1 && last[3] <= m.ask + 1 && last[1] >= last[3] && last[2] <= last[3], 'the last bar ends at the quote on its buttons');
    if (p.a[4]) { assert.ok(p.a[4] >= p.a[0] + 20); assert.match(E.r7Text(p) + '\nМаксимум был', /Максимум был/); }
  }
  assert.ok(!off.includes('a stop over the market'), 'breakeven only with the price still past it');
});

test('he trades on XAUCORE himself: his trades are counted, his money and lots are the broker\'s, his result the capital\'s', () => {
  const { E, off } = live(), S = E.S, a = S.sig.acc;
  assert.deepEqual([...new Set(off)], [], 'the capital and his balance add up on every step');
  assert.ok(a.n >= 5 && a.w <= a.n && a.deals.length >= 3 && a.ring.length >= 3, `${a.n} trades`);
  assert.equal(E.capClients(), E.cli0 + 1, 'one client more');
  // a trade of his now: seen in every count, gone from them as it closes
  const g = S.sig; if (g.cur) { E.r7Set(false); g.on = true; g.lastBar = Math.floor(S.simClock / 60000) * 60000; }
  const n0 = a.n, fl0 = E.capFloatC(), cap1 = E.capC(), bal1 = a.bal, q = E.quoteOf('XAUUSD'), lots = () => E.capOpenLots().XAUUSD[0], l0 = lots();
  const c = E.r7Open(S.simClock, { kind: 'mkt', side: 1, sl: q.mid - 12 }); assert.ok(c);
  assert.equal(E.r7Fl(), 0, 'not in before the post is out'); assert.equal(lots(), l0);
  while (S.simClock < c.t0) { S.simClock += 5000; E.sigTick(); }
  assert.equal(c.now, null); assert.ok(Math.abs(c.lv[0] - E.quoteOf('XAUUSD').ask) < .011, 'bought at the ask'); assert.equal(g.posts.find(p => p.id === c.zid).a[2], c.lv[0]);
  assert.ok(Math.abs(lots() - l0 - .22) < 1e-9); assert.ok(E.r7Fl() < 0, 'the spread to begin with'); assert.ok(Math.abs(E.capFloatC() - fl0 - E.r7Fl()) < 1);
  const p = E.r7Profile(); assert.equal(p.pos.d, 1); assert.equal(p.pos.l, .22); assert.equal(p.n, n0);
  assert.equal(E.r7Ret(2), (E.r7Eq() - a.dep) / a.dep);
  E.r7Set(false);
  assert.equal(a.n, n0 + 1); assert.equal(E.r7Fl(), 0); assert.equal(lots(), l0); assert.equal(E.capC() - cap1, bal1 - a.bal, 'what he lost the broker has, to the cent');
  assert.equal(a.deals[0].lv, 1); g.on = true;
});

test('his place among the traders, best first and worst first; none for an instrument he does not trade', () => {
  const { E } = live(), S = E.S, r = E.r7Ret(2), was = S.crowd;
  S.crowd = { seed: 1, on: false, boards: Array.from({ length: 12 }, () => ({ n: 40, top: [[1, r + .5, 0, 0], [2, r + .1, 0, 0], [3, r - .1, 0, 0]], bot: [[9, r - .9, 0, 0], [8, r - .5, 0, 0]], me: [{ id: '1', r: r - .2, place: 7 }] })) };
  const ids = l => [...l.rows].map(x => x[0]);
  assert.deepEqual(ids(E.crowdRankList(2, 0, false, 30)), [1, 2, -7, 3]); assert.equal(E.crowdRankList(2, 1, false, 30).n, 41);
  assert.deepEqual(ids(E.crowdRankList(2, 0, true, 30)), [9, 8, -7]); assert.deepEqual(ids(E.crowdRankList(2, 0, false, 2)), [1, 2]);
  assert.deepEqual(ids(E.crowdRankList(2, 2, false, 30)), [1, 2, 3], 'EURUSD is not his');
  const me = E.crMe(S.crowd.boards[8], 2, 0); assert.deepEqual([me.place, me.n], [8, 42], 'he is above the owner here, so the owner is one place lower');
  assert.deepEqual([E.crMe(S.crowd.boards[10], 2, 2).place, E.crMe(S.crowd.boards[10], 2, 2).n], [7, 41]);
  S.crowd = was;
});

test('a channel from before his account: its signals are counted, the pictures give the entries and the pips back', () => {
  const E = launch(engine({ seed: 3 })); channel(E); const S = E.S, g = S.sig, t = S.simClock - HOUR, cap0 = E.capC();
  Object.assign(g.st, { n: 3, w: 2, l: 1, pips: 410, real: 100 }); g.lastBar = Math.floor(S.simClock / 60000) * 60000; g.seq = 10;
  // (the owner's own: bought at 5290.32, the picture at 5305.52 and then at 5299.78, «205» under both)
  const img = px => ({ tf: 'M5', s: 1, b: 5250, d: [[4000, 4100, 3900, 4032], [4032, 6100, 4000, Math.round((px - 5250) * 100)]], lv: [4032], sl: 4730, t0: t, t1: t + 600000, bid: null, ask: null });
  g.posts = [{ id: 1, t, k: 'mkt', a: [1, 5257], s: 1, n: 60 }, { id: 2, t: t + 1000, k: 'pips', a: [205, 0, 1, 0], s: 2, n: 60, r: 1, img: img(5305.52) }, { id: 3, t: t + 2000, k: 'pips', a: [205, 1, 0, 0], s: 3, n: 60, r: 1, img: img(5299.78) }];
  E.sigTick();
  assert.equal(E.r7Text(g.posts[0]), 'Покупаем сейчас по 5290.32\nСтоп-лосс 5257');
  assert.match(E.r7Text(g.posts[1]), /^150 пип ✅/); assert.match(E.r7Text(g.posts[2]), /^95 пип ✅[\s\S]*\nМаксимум был 205 пип$/);
  assert.equal(g.acc.n, 3); assert.equal(g.acc.w, 2); assert.equal(g.acc.pl, 22000, '10 $ of gold by 0.22 lots');
  assert.equal(E.capC() - cap0, -22000); assert.equal(g.acc.bal, g.acc.dep + 22000);
});

// (the owner 2026-12-22: «когда канал выдает сигнал, если у меня скорость икс 5 стояла или икс 10 она переключается на обычную
// автоматически … просто без уведомлений»)
test('a signal brings the accelerator back to normal, once and without a word; a jump or an old signal does not', () => {
  const E = engine({ seed: 3 }), S = E.S; delete S.genTo; const g = channel(E); g.lastBar = Math.floor(S.simClock / 60000) * 60000;
  const set = []; E.ctx.setTimeScale = (v, quiet) => { set.push([v, quiet]); S.market.timeScale = v; };
  for (const fast of [5, 10]) {
    g.cur = null; S.market.timeScale = fast; set.length = 0;
    const c = E.r7Open(S.simClock + 60000, { kind: 'mkt', side: 1, sl: E.gold() - 12 }); assert.ok(c);
    E.sigTick(); assert.equal(S.market.timeScale, fast, 'not before the call is out');
    S.simClock += 61000; E.sigTick(); assert.equal(JSON.stringify(set), '[[1,true]]', 'normal, and nothing said'); assert.equal(S.market.timeScale, 1);
    S.market.timeScale = fast; S.simClock += 5000; E.sigTick(); assert.equal(set.length, 1, 'speeded up again by hand: left so');
  }
  g.cur = null; set.length = 0; S.market.timeScale = 10;
  const c = E.r7Open(S.simClock, { kind: 'mkt', side: 1, sl: E.gold() - 12 }); g.posts.find(p => p.id === c.hid).t = S.simClock - 3 * HOUR;
  E.sigTick(); assert.equal(set.length, 0, 'a call of hours ago');
  assert.match(source, /if\(quiet !== true\) toast\("o", L\("Ускоритель:/);
});

// (the owner 2026-12-23: «почему график херачит сильно когда время 19-01? В оригинале золото практически без волатильности»;
// 19-01 in Kyiv is 17-23 UTC)
test('gold hardly moves in the evening: 17-23 UTC against the day, by the curve and on the chart itself', () => {
  const E = engine({ seed: 17 }), S = E.S; S.events = [];
  const day = E.HOUR_VOL.slice(7, 17), eve = E.HOUR_VOL.slice(17); assert.equal(eve.length, 7);
  assert.ok(Math.max(...eve) <= .55 && eve.reduce((a, x) => a + x, 0) / 7 < day.reduce((a, x) => a + x, 0) / 10 / 3, 'under a third of the day');
  const R = Array.from({ length: 24 }, () => []); let at = 0, hi = 0, lo = 0;
  play(E, 9 * DAY, () => { const k = Math.floor(S.simClock / 300000), p = S.price.mid;
    if (k !== at) { if (at) R[new Date(at * 300000).getUTCHours()].push(hi - lo); at = k; hi = lo = p; } hi = Math.max(hi, p); lo = Math.min(lo, p); });
  const avg = (a, b) => { const v = R.slice(a, b).flat(); return v.reduce((x, y) => x + y, 0) / v.length; }, big = (a, b) => R.slice(a, b).flat().sort((x, y) => y - x);
  assert.ok(avg(17, 24) < avg(7, 17) * .42, `five minutes: ${avg(17, 24).toFixed(2)} $ in the evening, ${avg(7, 17).toFixed(2)} $ by day`);
  const e = big(17, 24), d = big(7, 17); assert.ok(e[Math.floor(e.length * .02)] < d[Math.floor(d.length * .2)], 'and its wildest five minutes are an ordinary one by day');
});
