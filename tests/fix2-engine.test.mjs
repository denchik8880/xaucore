// THE ENGINE'S CALENDAR, SECOND PASS (fixes of 2026-12-15): the Fed's fortnight counted by the calendar (a light user meets
// on every FOMC Wednesday), the live weekend after «Перемотка времени», the news log in game time and moved with the
// history, «Форсировать смену дня / своп» through the engine and refused on a mirror, the debug console's regimes in the
// language on screen. The engine core (with the languages before it), forceRollover and the debug console are taken from
// public/index.html and run in a closure on a fake wall clock and fake timers, Math.random seeded, no network, storage
// or screen behind it - as tests/fix-engine.test.mjs does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// news slots are local times (15:30, 21:00): the counts below hold in the owner's zone
process.env.TZ = 'Europe/Kiev';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const h = source.indexOf('const LANGS ='), a = source.indexOf('const LS_LEGACY ='), b = source.indexOf('/* =========================================================================\n   UI', a);
const f0 = source.indexOf('function forceRollover(){'), f1 = source.indexOf('\n}\n', f0) + 3;
const d0 = source.indexOf('function dayStats(days){'), d1 = source.indexOf('/* ---------- CHART ---------- */', d0);
assert.ok(h >= 0 && a > h && b > a && f0 > b && f1 > f0 && d0 > b && d1 > d0, 'the languages, the engine core, forceRollover and the debug console are there');
const CODE = source.slice(h, b) + '\n' + source.slice(f0, f1) + '\n' + source.slice(d0, d1) + '\nconst _dbgRes = {}; const dbgBox = id => `<div id="${id}"></div>`;';   // (the self-tests\' cards: empty here)
const DAY = 86400000, MIN = 60000, HOUR = 3600000;

function engine({ seed = 7, now, patch = s => s } = {}) {
  let x = (seed * 2654435761) >>> 0;
  const math = Object.create(Math);
  math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const clock = { now };
  const RealDate = Date;
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const timers = new Map(); let tid = 1;
  const toasts = [], hook = { game: [] };
  const env = {
    Math: math, Date: FD, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {} }, toast: (k, m) => toasts.push(m), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet() {}, xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false,
    appbar: t => `<header>${t}</header>`,
    indexedDB: undefined, performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: (fn, ms) => { const id = tid++; timers.set(id, { fn, ms, next: clock.now + ms }); return id; },
    clearInterval: id => timers.delete(id), fetch() { throw new Error('no network in these tests'); }, hook,
  };
  const code = patch(CODE).replace('function calWanted(){ return true; }', 'function calWanted(){ return false; }')   // (the real calendar these were written on; the game's: game-calendar.test.mjs)
   
    .replace('function startGameNews(type, sc, ev, rel){', 'function startGameNews(type, sc, ev, rel){ hook.game.push({ type, rel, day: S.daySeq, ev: ev && ev.id, manual: !!(ev && ev.manual) });');
  const names = Object.keys(env);
  const E = new Function(...names, code + `
    var _loopRunning = true;
    save = () => {}; saveNow = () => {};
    histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    return { get S(){ return S; }, set S(v){ S = v; }, lang(v){ LANG = v; _l10n.clear(); },
      engineFrame, restartNormalTicks, DEFAULTS, seedMarket, anchorClockToReal, rolloverDay, checkEvents, scheduleNews, requeueNews,
      startNews, marketClosed, marketClosedAt, nextFomcDay, simKeepClock, simJump, shiftSimTime, forceRollover, screenDebug, dayLogRow,
      openPosition, quoteOf, dayDurationMs, FOMC_GAP_DAYS,
      startLive(){ _lastFrameReal = Date.now(); restartNormalTicks(); } };`)(...names.map(k => env[k]));
  Object.assign(E, { clock, timers, toasts, hook, XC: env.XC });
  E.fresh = () => { E.S = E.DEFAULTS(); E.S.trading.slippageOn = false; E.seedMarket(); return E.S; };
  // a market made now, its month left out: the calendar comes to today as an idle account's does
  E.freshLive = () => { const S = E.fresh(); delete S.genTo; E.anchorClockToReal(false); return S; };
  // the fake wall clock moves on: the 60 ms engine frame and the tick timer, in their order
  E.advance = (ms, onFrame) => {
    const end = clock.now + ms;
    if (E._nextFrame == null) E._nextFrame = clock.now + 60;
    for (;;) {
      let nt = E._nextFrame, which = null;
      for (const [id, t] of timers) if (t.next < nt) { nt = t.next; which = id; }
      if (nt > end) break;
      clock.now = nt;
      if (which == null) { E._nextFrame += 60; E.engineFrame(); if (onFrame) onFrame(); }
      else { const t = timers.get(which); t.next += t.ms; t.fn(); }
    }
    clock.now = end;
  };
  // the app opened again at `at` (as finishBoot does: the calendar comes to today, the loop starts)
  E.open = at => {
    clock.now = at; E._nextFrame = null;
    for (const [, t] of timers) t.next = at + t.ms;
    E.anchorClockToReal(false);
    E.startLive();
  };
  return E;
}
const decisions = S => S.events.filter(e => !e.released && !e.manual && /Rate Decision/.test(e.name)).sort((p, q) => p.time - q.time);
const ymd = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

test('engine-1: a user in the app two hours an evening still has the Fed on every FOMC Wednesday, once each', () => {
  // 19:00-21:00 local every day from 1 December: about 4 game days a fortnight (they only grow while the app is open)
  const E = engine({ seed: 9, now: Date.UTC(2026, 11, 1, 17, 0) }); E.freshLive();
  const meets = [];
  let was = false, at23 = null;
  for (let d = 0; d < 23; d++) {
    const at = Date.UTC(2026, 11, 1 + d, 17, 0);
    E.open(at);
    if (ymd(at) === '2026-12-23') at23 = decisions(E.S).map(e => e.time);
    E.advance(2 * HOUR, () => { const S = E.S; if (S.news.active && !was && S.news.type === 'FOMC') meets.push(S.simClock); was = S.news.active; });
  }
  // the opening of 23 December: its calendar has the decision at 21:00 that day (it was moved two weeks on)
  assert.equal(ymd(at23[0]), '2026-12-23', `queued at the 23 December opening: ${at23.map(ymd)}`);
  assert.equal(new Date(at23[0]).getHours(), 21);
  assert.deepEqual(meets.map(ymd), ['2026-12-9', '2026-12-23'], 'the Fed met on both FOMC Wednesdays, once each');
  for (const t of meets) assert.ok(new Date(t).getDay() === 3 && new Date(t).getHours() === 20 && new Date(t).getMinutes() >= 56, 'four minutes before 21:00');
  assert.ok(E.S.daySeq - E.S.fed.seq < 9, `few game days between them (${E.S.daySeq - E.S.fed.seq}): the old game-day gap would have skipped it`);
  // the next ones go on every other Wednesday
  assert.deepEqual(decisions(E.S).map(e => ymd(e.time)), ['2027-1-6', '2027-1-20']);
});

test('engine-1: the gap is counted on the calendar from the last meeting\'s date, both ways, never the same date', () => {
  const E = engine({ seed: 4, now: Date.UTC(2026, 11, 1, 8, 0) }), S = E.freshLive();
  assert.equal(E.FOMC_GAP_DAYS, 10);
  const dec9 = new Date(2026, 11, 9).getTime(), dec23 = new Date(2026, 11, 23).getTime();
  // met on 9 December: that date never again, the next FOMC Wednesday a fortnight on
  S.fed.metOn = dec9;
  assert.equal(E.nextFomcDay(S.simClock, dec9), dec23);
  // a clock behind the last meeting's date (a market played again from before it): the Wednesdays before it still meet
  S.fed.metOn = dec23;
  assert.equal(E.nextFomcDay(S.simClock, dec23), dec9);
  // no meeting yet: the next FOMC Wednesday
  delete S.fed.metOn;
  assert.equal(E.nextFomcDay(S.simClock, null), dec9);
});

test('engine-2: after «Перемотка времени» with the forced opening off the live market keeps the open or shut state the jump ended in', async () => {
  const cases = [
    // from a real Saturday to Monday 08:00Z, the day 3.3 h old: the wall it kept to was Sunday 15:20Z, shut for ~6 hours
    { now: Date.UTC(2026, 11, 12, 10, 0), to: Date.UTC(2026, 11, 14, 8, 0), el: 1.5 * HOUR, open: true },
    // to Sunday 22:00Z, the day 1.7 h old: the wall at Sunday 13:40Z
    { now: Date.UTC(2026, 11, 12, 10, 0), to: Date.UTC(2026, 11, 13, 22, 0), el: 1.5 * HOUR, open: true },
    // from Friday noon into Saturday 02:00Z: the wall at Friday 16:00Z traded the game's Saturday on
    { now: Date.UTC(2026, 11, 11, 12, 0), to: Date.UTC(2026, 11, 12, 2, 0), el: 0.5 * HOUR, open: false },
  ];
  for (const c of cases) {
    const E = engine({ seed: 5, now: c.now }), S = E.freshLive();
    S.market.forceOpen = false;
    S.simClock = c.now; S.day.elapsedMs = c.el;
    const sum = await E.simJump(c.to, null, { cancel: false });
    assert.ok(sum && !sum.failed, 'the jump ran');
    assert.equal(E.marketClosedAt(E.S.simClock), !c.open, 'where the jump ended');
    assert.equal(E.marketClosed(), !c.open, `live at once: ${c.open ? 'open' : 'shut'} (${new Date(c.to).toISOString()})`);
    // review 2026-12-15: the day's clock restarts with the wall - the hours the jump's day had run cut a 12-19 h hole
    assert.equal(E.S.day.elapsedMs, 0, 'a whole live day to the next roll-over');
    E.startLive();
    let flips = 0, st = E.marketClosed();
    E.advance(45 * MIN, () => { const n = E.marketClosed(); if (n !== st) { st = n; flips++; } });
    assert.equal(flips, 0, 'and stays so');
  }
  // a jump to an ordinary weekday keeps its wall clock as before (the day's time ahead of it)
  const E = engine({ seed: 5, now: Date.UTC(2026, 11, 15, 8, 0) }), S = E.freshLive();
  S.market.forceOpen = false; S.simClock = E.clock.now; S.day.elapsedMs = HOUR;
  await E.simJump(Date.UTC(2026, 11, 16, 12, 0), null, { cancel: false });
  const ahead = E.S.simClock - E.clock.now - E.S.day.elapsedMs * 5;
  assert.ok(Math.abs(E.S.clockAhead - ahead) < 1000, 'the wall a day\'s game time behind the game clock, as it was');
});

test('engine-3: a live release is logged at its game time, and the log moves with the history', () => {
  const E = engine({ seed: 6, now: Date.UTC(2026, 11, 14, 9, 0) }), S = E.freshLive();
  S.day.elapsedMs = 0;
  E.startLive();
  E.advance(2 * HOUR);                                                // the game clock is hours ahead of the wall now
  assert.ok(E.S.simClock - E.clock.now > 5 * HOUR);
  E.startNews('CPI');
  const t0 = E.S.simClock;
  E.advance(90000);
  assert.equal(E.S.news.active, false);
  const r = E.S.newsLog[0];
  assert.ok(r.endedAt >= t0 && r.endedAt <= E.S.simClock, `at its game time (${new Date(r.endedAt)}), not the wall's (${new Date(E.clock.now)})`);
  // a bar of the chart and the release keep their distance across the live roll-over's re-anchoring (whole days back)
  const bar = E.S.candles.M1.at(-1), gap = r.endedAt - bar.t * 1000;
  E.rolloverDay();
  const day = E.S.dayLog[0];
  assert.ok(bar.t * 1000 < E.clock.now - 12 * HOUR, 'the history moved a day back');
  assert.equal(r.endedAt - bar.t * 1000, gap, 'the release moved with it');
  assert.ok(Math.abs(day.endedAt - (bar.t * 1000 + MIN)) < 2 * MIN, 'the day log too, at the day\'s last bar');
});

test('engine-4: «Форсировать смену дня / своп» changes the day through the engine, the clock where it is; a mirror refuses it', () => {
  // the FOMC Wednesday morning (game 09:29 local)
  const E = engine({ seed: 8, now: Date.UTC(2026, 11, 9, 7, 29) }), S = E.freshLive();
  S.simClock = E.clock.now; S.day.elapsedMs = 0;
  E.startLive();
  E.advance(10 * MIN);
  const pos = E.openPosition('buy', 1, {});
  assert.ok(pos);
  const dec = decisions(E.S)[0];
  assert.equal(ymd(dec.time), '2026-12-9');
  // a mirror: nothing changes on its copy, it says so
  const before = { clock: E.S.simClock, seq: E.S.daySeq, swap: pos.swap, days: E.S.dayLog.length };
  E.XC.follower = true;
  E.forceRollover();
  E.XC.follower = false;
  assert.match(E.toasts.at(-1), /Another device is driving the market|Рынок ведёт другое устройство/);
  assert.deepEqual({ clock: E.S.simClock, seq: E.S.daySeq, swap: pos.swap, days: E.S.dayLog.length }, before);
  // the driver: a new trading day, its stats logged, one swap day, the clock and the queue as they were
  const t = E.S.simClock, dt = dec.time;
  E.forceRollover();
  assert.equal(E.S.simClock, t, 'no clock jump');
  assert.equal(E.S.daySeq, before.seq + 1, 'a new trading day');
  assert.equal(E.S.day.elapsedMs, 0);
  assert.equal(E.S.dayLog.length, before.days + 1, 'the day\'s stats logged');
  // exactly one swap day: gold's -25 $ a lot a night, three on the (UTC) Wednesday
  const night = () => -25 * (new Date(E.S.simClock).getUTCDay() === 3 ? 3 : 1);
  assert.ok(Math.abs(pos.swap - before.swap - night()) < 1e-9, `one swap day (${pos.swap - before.swap})`);
  assert.equal(dec.released, false, 'the Fed is not fired off its slot');
  assert.equal(dec.time, dt, 'it stays on 21:00');
  assert.ok(E.toasts.includes('Rollover forced') || E.toasts.includes('Rollover форсирован'));
  // the chart goes on without a hole, and the meeting comes at its time
  E.advance(3 * HOUR);
  const m1 = E.S.candles.M1.filter(b => b.t * 1000 >= t - HOUR);
  for (let i = 1; i < m1.length; i++) assert.ok(m1[i].t - m1[i - 1].t <= 5 * 60, `no hole in M1 (${(m1[i].t - m1[i - 1].t) / 3600} h)`);
  assert.ok(E.hook.game.some(g => g.type === 'FOMC' && g.ev === dec.id && new Date(g.rel).getHours() === 21), 'the decision at its 21:00');
  // forced again: one swap day each time
  const s1 = pos.swap;
  E.forceRollover();
  assert.ok(Math.abs(pos.swap - s1 - night()) < 1e-9, `one swap day again (${pos.swap - s1})`);
  // under a running news it waits
  const n = E.S.daySeq;
  E.startNews('CPI');
  E.forceRollover();
  assert.equal(E.S.daySeq, n);
  assert.match(E.toasts.at(-1), /already running|уже идёт/);
});

test('ui-5: the debug console shows the regime, and every logged day\'s, in the language on screen', () => {
  const E = engine({ seed: 3, now: Date.UTC(2026, 11, 14, 9, 0) }), S = E.freshLive();
  S.regime.name = 'STRONG_BULL';
  E.rolloverDay();
  S.regime.name = 'STRONG_BEAR';
  assert.equal(E.S.dayLog[0].regime, 'STRONG BULL', 'the day log keeps the English label');
  E.lang('ru');
  let html = E.screenDebug();
  assert.ok(html.includes('СИЛЬНЫЙ МЕДВЕЖИЙ / ОБВАЛ'), 'the current regime');
  assert.ok(html.includes('СИЛЬНЫЙ БЫЧИЙ'), 'the logged day');
  assert.ok(!/STRONG BULL|STRONG BEAR/.test(html), 'no English label left');
  E.lang('fr');
  html = E.screenDebug();
  assert.ok(html.includes('FORTEMENT HAUSSIER') && !html.includes('STRONG BULL'));
  E.lang('en');
  assert.ok(E.dayLogRow({ index: 3, regime: 'STRONG BEAR / CRASH', band: 'LOW', change: 1, changePct: .1, open: 1, high: 2, low: 1, close: 2, range: 1 }).includes('STRONG BEAR / CRASH'));
  E.lang('ru');
  const row = E.dayLogRow({ index: 4, regime: 'RANGE', band: 'LOW', change: -1, changePct: -.1, open: 2, high: 2, low: 1, close: 1, range: 1 });
  assert.ok(row.includes('БОКОВИК'));
  // no regime then: the band, as before
  assert.ok(E.dayLogRow({ index: 5, band: 'LOW', change: 0, changePct: 0, open: 1, high: 1, low: 1, close: 1, range: 0 }).includes('НИЗКАЯ'));
  assert.ok(E.dayLogRow({ index: 6, regime: '-', band: 'LOW', change: 0, changePct: 0, open: 1, high: 1, low: 1, close: 1, range: 0 }).includes('>-<'));
});
