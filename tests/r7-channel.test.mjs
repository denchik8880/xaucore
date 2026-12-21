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
      crowdCur, crowdNew, crowdSimBegin, crowdSimFlush, crowdSimEnd, capC, r7Defaults, sigTick, r7Text, r7Views, r7Reacts, setLang: l => { LANG = l; }, lite: _lite,
      shiftSimTime, dayDurationMs, r7Set,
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
  const E = engine({ seed: 13 }); const g = channel(E, 515);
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

test('the newbies follow it in the crowd: a signal takes them into gold, the channel off takes none', () => {
  const mk = () => { const E = launch(engine({ seed: 31, n0: 1500, crowd: true })); E.run(E.S.simClock + DAY); return E; };
  const A = mk(), B = mk();
  const t = A.S.simClock, px = A.gold();
  for (const E of [A, B]) channel(E);
  A.S.sig.cur = { id: 900, kind: 'mkt', side: 1, lv: [px], f: [1], sl: px - 9, sl0: px - 9, t0: t, nF: 1 };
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

