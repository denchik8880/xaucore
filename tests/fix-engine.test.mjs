// THE ENGINE'S CALENDAR AND TEXTS (fixes of 2026-12-14): the live roll-over re-anchoring the queued news, the Fed's fortnight
// in game days, the first day after a new account's month, the live weekend on the real one, hand-made events, an FOMC
// cut short by a reload, and the news / day texts in the language on screen. The engine core (with the languages before
// it and the news result sheet) is taken from public/index.html and run in a closure on a fake wall clock and fake timers,
// Math.random seeded, no network, storage or screen behind it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// news slots are local times (15:30, 21:00): the counts below hold in the owner's zone, not in UTC or Tokyo
process.env.TZ = 'Europe/Kiev';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const h = source.indexOf('const LANGS ='), a = source.indexOf('const LS_LEGACY ='), b = source.indexOf('/* =========================================================================\n   UI', a);
const r0 = source.indexOf('/* ---------- news result sheet ---------- */'), r1 = source.indexOf('/* ---------- generic sheet ---------- */', r0);
assert.ok(h >= 0 && a > h && b > a && r0 > b && r1 > r0, 'the languages, the engine core and the news result sheet are there');
const CODE = source.slice(h, b) + '\n' + source.slice(r0, r1);
const DAY = 86400000, MIN = 60000;
const CYR = /[А-Яа-яЁёІіЇїЄєҐґ]/;

function engine({ seed = 7, now, patch = s => s } = {}) {
  let x = (seed * 2654435761) >>> 0;
  const math = Object.create(Math);
  math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const clock = { now };
  const RealDate = Date;
  class FD extends RealDate { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const timers = new Map(); let tid = 1;
  const toasts = [], sheets = [], ran = new Set(), hook = { fed: 0, game: [] };
  const env = {
    Math: math, Date: FD, window: { requestIdleCallback: () => 0 }, location: { hostname: 'localhost', search: '' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } }, documentElement: {} }, toast: (k, m) => toasts.push(m), ordTypeName: v => v,
    closeModal() {}, render() {}, openSheet: html => sheets.push(html), xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false,
    indexedDB: undefined, performance, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setInterval: (fn, ms) => { const id = tid++; timers.set(id, { fn, ms, next: clock.now + ms }); return id; },
    clearInterval: id => timers.delete(id), fetch() { throw new Error('no network in these tests'); }, ran, hook,
    escHtml: v => String(v), lgNewOn: () => false,                                            // (everyone's build: the owner's wording is tested in owner-nosynth)
  };
  // every event a news starts for is noted (ran): one marked out any other way is a bug
  const code = patch(CODE).replace('function calWanted(){ return true; }', 'function calWanted(){ return false; }')   // (the real calendar these were written on; the game's: game-calendar.test.mjs)
    .replaceAll('if(ev) ev.released = true;', 'if(ev){ ev.released = true; ran.add(ev.id); }')
    .replace('function fedAfter(d){', 'function fedAfter(d){ hook.fed++;')
    .replace('function startGameNews(type, sc, ev, rel){', 'function startGameNews(type, sc, ev, rel){ hook.game.push({ type, rel, day: S.daySeq, ev: ev && ev.id });');
  const names = Object.keys(env);
  const E = new Function(...names, code + `
    var _loopRunning = true;
    save = () => {}; saveNow = () => {};
    histStoreMany = () => {}; histStore = () => {}; histFetch = async () => null;
    return { get S(){ return S; }, set S(v){ S = v; }, lang(v){ LANG = v; _l10n.clear(); },
      engineFrame, normalTickFire, restartNormalTicks, DEFAULTS, seedMarket, migrateState, anchorClockToReal, rolloverDay, checkEvents,
      scheduleNews, startNews, endNews, simOpen, simClose, simAdvance, simEnter, simLeave, stateJSON, addManualEvent, marketClosed,
      newsPatL, showNewsResult, generateFOMCScenario, generatePressScenario, fomcDecide, describePattern, generateScenario, dayDurationMs,
      isFomcDay, FOMC_GAP_DAYS, HIST_DAYS,
      startLive(){ _lastFrameReal = Date.now(); restartNormalTicks(); },
      get normalTickMs(){ return _normalTickMs; } };`)(...names.map(k => env[k]));
  Object.assign(E, { clock, timers, toasts, sheets, ran, hook, XC: env.XC });
  E.fresh = () => { E.S = E.DEFAULTS(); E.S.trading.slippageOn = false; E.seedMarket(); return E.S; };
  // a market made now, its month left out: the calendar comes to today as an idle account's does
  E.freshLive = () => { const S = E.fresh(); delete S.genTo; E.anchorClockToReal(false); return S; };
  E.month = () => { const sm = E.simOpen(); E.simEnter(sm); try { E.simAdvance(E.S.genTo, Infinity); } finally { E.simLeave(); } E.simClose(sm); };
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
  return E;
}
const hm = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };

test('live roll-overs: the news come out on their slots in the cycle\'s order, the Fed once on its Wednesday, none marked out without its news', () => {
  // Tuesday evening before the FOMC Wednesday of 9 December 2026: every game day that opened before 21:00 the next day met
  const E = engine({ seed: 9, now: Date.UTC(2026, 11, 8, 19, 0) }), S = E.freshLive();
  const released0 = new Set(S.events.filter(e => e.released).map(e => e.id));
  E.startLive();
  const starts = [], rolls = [];
  let was = false, day = S.daySeq;
  E.advance(27 * 3600000, () => {
    const S = E.S;
    if (S.news.active && !was) starts.push({ type: S.news.type, t: S.simClock, day: S.daySeq });
    was = S.news.active;
    if (S.daySeq !== day) { day = S.daySeq; rolls.push({ seq: S.fed.seq, f: S.events.filter(e => !e.released && /Rate Decision/.test(e.name)).map(e => [e.id, e.forecast]) }); }
  });
  assert.ok(rolls.length >= 6, `${rolls.length} live roll-overs`);
  const cyc = starts.filter(s => ['NFP', 'CPI', 'PPI'].includes(s.type));
  assert.ok(cyc.length >= 5, `${cyc.length} news of the cycle`);
  for (const s of cyc) assert.equal(hm(s.t), 15 * 60 + 30, `${s.type} at its 15:30 (${new Date(s.t)})`);
  for (let i = 1; i < cyc.length; i++) assert.notEqual(cyc[i].type, cyc[i - 1].type, `the cycle's order (${cyc.map(s => s.type).join(' ')})`);
  const order = ['NFP', 'CPI', 'PPI'];
  for (let i = 1; i < cyc.length; i++) assert.equal(cyc[i].type, order[(order.indexOf(cyc[i - 1].type) + 1) % 3], 'NFP → CPI → PPI, no day skipped');
  // the Fed: one meeting on that real Wednesday (not six or seven), its press conference half an hour later on the same game day
  const fomc = starts.filter(s => s.type === 'FOMC'), press = starts.filter(s => s.type === 'FED_SPEECH');
  assert.equal(fomc.length, 1, `one FOMC (${fomc.length})`);
  assert.equal(press.length, 1, `one press conference (${press.length})`);
  assert.equal(new Date(fomc[0].t).getDay(), 3);
  assert.ok(hm(fomc[0].t) >= 20 * 60 + 56 && hm(fomc[0].t) <= 21 * 60, 'its four minutes before 21:00');
  assert.equal(hm(press[0].t), 21 * 60 + 30);
  assert.equal(press[0].day, fomc[0].day, 'the press conference on its decision\'s game day');
  assert.equal(E.toasts.filter(m => /^FOMC: /.test(m)).length, 1, 'the rate decided once');
  assert.equal(E.hook.fed, 1);
  // a queued meeting keeps its forecast across the roll-overs (it was drawn again every four hours)
  const seen = new Map();
  for (const r of rolls) for (const [id, f] of r.f) { const k = id + '@' + r.seq; if (!seen.has(k)) seen.set(k, f); else assert.equal(seen.get(k), f, `meeting ${id} kept its forecast`); }
  // the next meeting: the next FOMC Wednesday a fortnight on (not the odd one between), where it stays
  const next = E.S.events.filter(e => !e.released && /Rate Decision/.test(e.name)).sort((p, q) => p.time - q.time)[0];
  assert.equal(new Date(next.time).toDateString(), new Date(2026, 11, 23).toDateString());
  // every event out in the live run came out with its news
  for (const e of E.S.events) if (e.released && !released0.has(e.id)) assert.ok(E.ran.has(e.id), `${e.name} came out with its news`);
  assert.equal(starts.length, E.ran.size, 'one news for each event out');
});

test('with the accelerator the Fed still meets once on its real Wednesday (review 2026-12-14)', () => {
  for (const ts of [2, 5]) {
    const E = engine({ seed: 9, now: Date.UTC(2026, 11, 8, 12, 0) }), S = E.freshLive();
    S.market.timeScale = ts;
    E.startLive();
    const starts = [];
    let was = false;
    E.advance(36 * 3600000, () => { const S = E.S; if (S.news.active && !was) starts.push(S.news.type); was = S.news.active; });
    assert.equal(starts.filter(t => t === 'FOMC').length, 1, `x${ts}: one FOMC (${starts.join(' ')})`);
    assert.equal(starts.filter(t => t === 'FED_SPEECH').length, 1, `x${ts}: one press conference`);
    assert.equal(E.hook.fed, 1, `x${ts}: the rate decided once`);
  }
});

test('the Fed meets every other Wednesday in the fast market, the weekend open or closed, at least FOMC_GAP_DAYS game days apart', () => {
  for (const forceOpen of [true, false]) {
    const E = engine({ seed: 3, now: Date.UTC(2026, 11, 24, 12, 0), patch: s => s.replace('const HIST_DAYS = 30;', 'const HIST_DAYS = 22;') });
    const S = E.fresh(); S.market.forceOpen = forceOpen;
    E.month();
    const dec = E.hook.game.filter(g => g.type === 'FOMC'), press = E.hook.game.filter(g => g.type === 'FED_SPEECH');
    assert.equal(dec.length, 2, `two meetings in the 22 days (forceOpen ${forceOpen})`);
    for (const g of dec) { assert.equal(new Date(g.rel).getDay(), 3); assert.equal(hm(g.rel), 21 * 60); assert.ok(E.isFomcDay(g.rel), 'on the shared even weeks'); }
    assert.equal(Math.round((dec[1].rel - dec[0].rel) / DAY), 14, 'a fortnight apart');
    assert.ok(dec[1].day - dec[0].day >= E.FOMC_GAP_DAYS, `${dec[1].day - dec[0].day} game days apart`);
    assert.equal(press.length, 2);
    for (let i = 0; i < 2; i++) assert.ok(Math.abs(press[i].rel - dec[i].rel - 30 * MIN) < 5000, 'each press conference half an hour after its decision');
  }
});

test('the first live day after a new account\'s month carries on its history: no hole of a day', () => {
  const E = engine({ seed: 7, now: Date.UTC(2026, 11, 8, 8, 0), patch: s => s.replace('const HIST_DAYS = 30;', 'const HIST_DAYS = 3;') });
  const S = E.fresh();
  E.month(); delete S.genTo; E.anchorClockToReal(false);           // as simGenerate ends
  // the month ends with its day almost run (the one-candle news' seals add game time): ~235 of its 240 minutes
  S.day.elapsedMs = E.dayDurationMs() - 5 * MIN;
  const end = S.simClock, d0 = S.daySeq, ev0 = S.events.filter(e => !e.released).map(e => [e.id, e.time]);
  E.startLive();
  E.advance(10 * MIN);
  assert.equal(E.S.daySeq, d0 + 1, 'the day rolled over');
  assert.ok(E.S.simClock > end, 'the clock went on, not a day back');
  const m1 = E.S.candles.M1.slice(-120);                             // the month's last hour and the new day's first ones
  assert.ok(m1[0].t * 1000 < end - 30 * MIN && m1.at(-1).t * 1000 > end, 'both sides of the roll-over');
  for (let i = 1; i < m1.length; i++) assert.ok(m1[i].t - m1[i - 1].t <= 5 * 60, `no hole in M1 (${(m1[i].t - m1[i - 1].t) / 3600} h)`);
  for (const [id, t] of ev0) { const e = E.S.events.find(x => x.id === id); if (e && !e.released) assert.equal(e.time, t, 'the queue stays as it was'); }
  // the roll-over's own rule: a day's real length past whole days stays; more lands on now, a day back
  const now = E.clock.now;
  E.S.simClock = now + 25 * MIN; assert.ok(E.anchorClockToReal(true) === 0); assert.equal(E.S.simClock, now + 25 * MIN);
  E.S.simClock = now + 20 * 3600000; assert.equal(E.anchorClockToReal(true), -1); assert.equal(E.S.simClock, now);
});

test('the live weekend with the forced opening off is the real one: shut at the real Friday close (22:00 UTC in winter), open at the real Sunday 22:00', () => {
  // Friday: the day opened at 18:30, so the game clock is in its own weekend from 19:05 - and trades on to the real close
  {
    const E = engine({ seed: 5, now: Date.UTC(2026, 11, 11, 18, 30) }), S = E.freshLive();
    S.market.forceOpen = false; S.day.elapsedMs = 0;
    E.startLive();
    const flips = []; let closed = E.marketClosed(), aheadOpen = false, at21 = null;
    assert.equal(closed, false);
    E.advance(4.5 * 3600000, () => {
      const c = E.marketClosed();
      if (!c && new Date(E.S.simClock).getUTCDay() === 6) aheadOpen = true;   // game Saturday, real Friday: open
      if (c !== closed) { closed = c; flips.push([E.clock.now, c]); at21 = E.S.simClock; }
    });
    assert.ok(aheadOpen, 'the game clock ran into its Saturday while the real market was still open');
    assert.equal(flips.length, 1, 'shut once');
    assert.ok(flips[0][1] && Math.abs(flips[0][0] - Date.UTC(2026, 11, 11, 22, 0)) < 2000, 'at the real Friday 22:00');
    const pace = (E.S.simClock - at21) / (E.clock.now - flips[0][0]);
    assert.ok(Math.abs(pace - 1) < 0.01, `shut, the clock keeps the wall clock's pace (${pace.toFixed(3)}×)`);
  }
  // the old loop: a game clock past its Sunday 22:00 on a real Saturday stays shut
  {
    const E = engine({ seed: 5, now: Date.UTC(2026, 11, 12, 12, 0) }), S = E.freshLive();
    S.market.forceOpen = false;
    S.simClock = Date.UTC(2026, 11, 13, 22, 30);
    assert.equal(E.marketClosed(), true, 'real Saturday: shut');
    E.clock.now = Date.UTC(2026, 11, 13, 22, 1);
    S.simClock = Date.UTC(2026, 11, 14, 3, 0);
    assert.equal(E.marketClosed(), false, 'real Sunday 22:01: open');
  }
  // Sunday evening: shut until the real 22:00, then open once
  {
    const E = engine({ seed: 5, now: Date.UTC(2026, 11, 13, 21, 0) }), S = E.freshLive();
    S.market.forceOpen = false;
    E.startLive();
    const flips = []; let closed = E.marketClosed();
    assert.equal(closed, true);
    E.advance(1.5 * 3600000, () => { const c = E.marketClosed(); if (c !== closed) { closed = c; flips.push([E.clock.now, c]); } });
    assert.equal(flips.length, 1, 'opened once');
    assert.ok(!flips[0][1] && Math.abs(flips[0][0] - Date.UTC(2026, 11, 13, 22, 0)) < 2000, 'at the real Sunday 22:00');
  }
});

test('an idle account reopened: shut on a real Saturday, open at once on a real Sunday night (review 2026-12-14)', () => {
  const reopen = (at) => {
    const E = engine({ seed: 5, now: Date.UTC(2026, 11, 10, 6, 20) }), S = E.freshLive();
    S.market.forceOpen = false; S.day.elapsedMs = 0;
    E.startLive(); E.advance(30 * 60000);
    E.clock.now = at; E._nextFrame = null;
    for (const [, t] of E.timers) t.next = at + t.ms;
    E.anchorClockToReal(false);
    E.startLive();
    const flips = [];
    let c = E.marketClosed();
    E.advance(4 * 3600000, () => { const n = E.marketClosed(); if (n !== c) { c = n; flips.push([E.clock.now, n]); } });
    return { E, first: c, flips };
  };
  // real Saturday 07:00Z, its game clock still on Friday: shut (it traded ~2 h of a real Saturday)
  const sat = reopen(Date.UTC(2026, 11, 12, 7, 0));
  assert.equal(sat.flips.length, 0, 'never opens on the real Saturday');
  assert.equal(sat.E.marketClosed(), true);
  // real Sunday 22:30Z (the market is open), its game clock on Sunday morning: open within the first ticks, not hours later
  const sun = reopen(Date.UTC(2026, 11, 13, 22, 30));
  assert.equal(sun.E.marketClosed(), false, 'open');
  assert.ok(sun.flips.length <= 1 && (!sun.flips.length || sun.flips[0][0] - Date.UTC(2026, 11, 13, 22, 30) < 60000), `opened at once (${JSON.stringify(sun.flips)})`);
});

test('a hand-made event comes out at its time, in real seconds, with its news; under a running news it waits', () => {
  const E = engine({ seed: 2, now: Date.UTC(2026, 11, 14, 9, 0) }), S = E.freshLive();
  S.day.elapsedMs = 0;
  E.startLive();
  E.addManualEvent({ name: 'Custom Event', unit: '%', previous: 3.1, forecast: 3.0, actual: '', impact: 2, delaySec: 10 });
  const ev = S.events.find(e => e.manual);
  assert.ok(/через 10с|in 10s/.test(E.toasts.at(-1)));
  E.advance(9000);
  assert.equal(ev.released, false, 'not before its ten seconds');
  let news = false;
  E.advance(2000, () => { if (E.S.news.active) news = true; });
  assert.ok(ev.released && news && E.ran.has(ev.id), 'out at its time, with its news');
  assert.ok(ev.actual != null, 'and its print');
  E.advance(30000);
  // another one, due while a release runs: it is not marked out, it comes out after it
  E.startNews('CPI');
  assert.ok(E.S.news.active);
  E.addManualEvent({ name: 'Second', unit: '%', previous: 1, forecast: 1, actual: '', impact: 2, delaySec: 1 });
  const ev2 = E.S.events.find(e => e.name === 'Second');
  ev2.time = E.S.simClock - 1;
  E.checkEvents();
  assert.equal(ev2.released, false, 'waits for the running news');
  assert.equal(ev2.actual, null, 'its print is not out before it');
  E.advance(40000);
  assert.ok(ev2.released && E.ran.has(ev2.id), 'then comes out with a news of its own');
  // a mirror runs no market: it refuses one, it would never come out there
  const n = E.S.events.length;
  E.XC.follower = true;
  E.addManualEvent({ name: 'Mirror', unit: '%', previous: 1, forecast: 1, actual: '', impact: 2, delaySec: 5 });
  E.XC.follower = false;
  assert.equal(E.S.events.length, n);
  assert.match(E.toasts.at(-1), /Another device is driving the market|Рынок ведёт другое устройство/);
});

test('the queue keeps its order and its own times: a shut market puts what fell due on the next open slot, a roll-over keeps a hand-made one\'s time left and a press conference whose decision is out', () => {
  // a real Saturday, the forced opening turned off: the queued Saturday news is not marked out, it goes on Monday's 15:30
  {
    const E = engine({ seed: 8, now: Date.UTC(2026, 11, 12, 10, 0) }), S = E.freshLive();
    const cyc = () => E.S.events.filter(e => !e.released && !/FOMC|Press/.test(e.name)).sort((p, q) => p.time - q.time);
    const q0 = cyc(), ids = q0.map(e => e.id), first = q0[0];
    assert.equal(new Date(first.time).getDay(), 6, 'queued on the Saturday while the market was held open');
    S.market.forceOpen = false;
    S.simClock = first.time + 1000;
    E.checkEvents();
    assert.equal(first.released, false, 'not marked out');
    assert.equal(E.ran.size, 0);
    const q1 = cyc();
    assert.deepEqual(q1.slice(0, ids.length).map(e => e.id), ids, 'in the order it was queued');
    assert.equal(new Date(first.time).getDay(), 1, 'on Monday');
    for (const e of q1) { assert.equal(hm(e.time), 15 * 60 + 30); assert.ok(![0, 6].includes(new Date(e.time).getDay())); }
    const order = ['NFP', 'CPI', 'PPI'], t = e => e.name.slice(0, 3);
    for (let i = 1; i < q1.length; i++) assert.equal(t(q1[i]), order[(order.indexOf(t(q1[i - 1])) + 1) % 3]);
  }
  // live: a hand-made event keeps the real seconds it had left across the roll-over
  {
    const E = engine({ seed: 8, now: Date.UTC(2026, 11, 14, 6, 0) }), S = E.freshLive();
    S.day.elapsedMs = E.dayDurationMs() - 30000;
    E.startLive();
    E.addManualEvent({ name: 'Custom Event', unit: '%', previous: 3.1, forecast: 3.0, actual: '', impact: 2, delaySec: 60 });
    const ev = S.events.find(e => e.manual), d0 = E.S.daySeq;
    E.advance(57000);
    assert.equal(E.S.daySeq, d0 + 1, 'the day rolled over meanwhile');
    assert.equal(ev.released, false);
    E.advance(5000);
    assert.ok(ev.released && E.ran.has(ev.id), 'out on its minute');
  }
  // live: the Fed's decision fired early by hand; at the roll-over its press conference stays on its own Wednesday
  {
    const E = engine({ seed: 8, now: Date.UTC(2026, 11, 21, 8, 0) }), S = E.freshLive();
    S.day.elapsedMs = 0;
    E.startLive();
    const dec = S.events.filter(e => !e.released && /Rate Decision/.test(e.name)).sort((p, q) => p.time - q.time)[0];
    const press = S.events.find(e => /Press Conference/.test(e.name) && new Date(e.time).toDateString() === new Date(dec.time).toDateString());
    const t0 = press.time;
    dec.time = S.simClock; E.checkEvents();
    assert.ok(dec.released && E.S.news.active);
    E.advance(6 * MIN);
    assert.equal(E.S.news.active, false);
    E.S.day.elapsedMs = E.dayDurationMs();
    const d0 = E.S.daySeq;
    E.advance(1000);
    assert.equal(E.S.daySeq, d0 + 1);
    assert.equal(press.released, false);
    assert.ok(E.S.events.includes(press));
    assert.equal(press.time, t0, 'its own 21:30');
  }
});

test('a reload in the Fed\'s minutes before its decision: the meeting runs again with its decision, the rate moves once', () => {
  const E = engine({ seed: 11, now: Date.UTC(2026, 11, 9, 10, 0) }), S = E.freshLive();
  const dec = S.events.filter(e => !e.released && /Rate Decision/.test(e.name)).sort((p, q) => p.time - q.time)[0];
  assert.ok(dec, 'a meeting is queued');
  S.simClock = dec.time - 3 * MIN;                                   // inside its four minutes, as checkEvents starts it
  E.startNews('FOMC', dec);
  assert.ok(S.news.active && S.news.game && S.news.scenario.type === 'FOMC' && dec.released);
  const d = S.news.scenario.dec, rate0 = S.fed.rate;
  // the page reloads (or another device takes the lease): the saved state comes back without its running news
  E.S = JSON.parse(E.stateJSON()); E.migrateState();
  const ev = E.S.events.find(e => e.id === dec.id);
  assert.equal(E.S.news.active, false);
  assert.equal(ev.released, false, 'back on the calendar');
  assert.equal(E.S.fed.rate, rate0, 'no decision yet');
  E.S.day.elapsedMs = 0;
  E.startLive();
  E.advance(8 * MIN);
  assert.ok(ev.released && E.S.newsLog.some(r => r.type === 'FOMC'), 'it ran again, to its end');
  assert.deepEqual(E.hook.game.filter(g => g.type === 'FOMC').length, 2);
  assert.equal(ev.actual, d.rate, 'the decision it had drawn, on the calendar');
  assert.equal(E.S.fed.rate, d.rate);
  assert.equal(E.hook.fed, 1, 'applied once');
  assert.equal(ev.dec, undefined);
});

test('the news result sheet and the Fed\'s patterns read in the language on screen', () => {
  const E = engine({ seed: 4, now: Date.UTC(2026, 11, 14, 9, 0) }), S = E.freshLive();
  E.lang('en');
  assert.equal(E.newsPatL('FOMC ПОВЫШЕНИЕ +0.25% → 4.75% · золото ВНИЗ ~72$ · ложный прокол · 3 волны · СЮРПРИЗ'),
    'FOMC HIKE +0.25% → 4.75% · gold DOWN ~72$ · false break · 3 waves · SURPRISE');
  assert.equal(E.newsPatL('ПРЕСС-КОНФЕРЕНЦИЯ · частичный разворот · золото ВВЕРХ ~17$'), 'PRESS CONFERENCE · partial reversal · gold UP ~17$');
  assert.equal(E.newsPatL('BUY-side · однонаправленный (сильный)'), 'BUY-side · one-directional (strong)');
  assert.equal(E.newsPatL('FAKEOUT UP → DOWN → UP'), 'FAKEOUT UP → DOWN → UP');
  E.lang('ru');
  assert.equal(E.newsPatL('BREAKOUT DOWN → REVERSAL UP'), 'ПРОБОЙ ВНИЗ → РАЗВОРОТ ВВЕРХ');
  assert.equal(E.newsPatL('UP → DOWN (two-way)'), 'ВВЕРХ → ВНИЗ (в обе стороны)');
  // every pattern the engine makes, in every language but Russian and Ukrainian: no Cyrillic left
  const pats = [];
  for (let i = 0; i < 40; i++) {
    const d = E.fomcDecide(4.5, 4.5 + [0, .25, -.25][i % 3]);
    pats.push(E.generateFOMCScenario(d, 4).pattern);
    S.fed.last = { t: S.simClock, ch: d.ch, dir: i % 2 ? 1 : -1, R: 90, move: 80 };
    pats.push(E.generatePressScenario().pattern);
    for (const t of ['CPI', 'PPI', 'NFP']) pats.push(E.generateScenario(t).pattern);
  }
  for (const l of ['en', 'fr', 'tr']) { E.lang(l); for (const p of pats) assert.ok(!CYR.test(E.newsPatL(p)), `${l}: ${E.newsPatL(p)}`); }
  // the sheet itself
  const r = { type: 'FOMC', label: 'FOMC', start: 4300, final: 4228, high: 4310, low: 4220, totalRange: 90, upExc: 10, downExc: -80, finalMove: -72,
    duration: 1680, ticks: 900, pattern: pats[0], plannedR: 88, tier: null, oneCandle: false, fakeout: true, reversal: false, twoWay: true, impulses: 3 };
  const text = html => html.replace(/<[^>]*>/g, ' ');
  for (const l of ['en', 'fr', 'tr']) { E.lang(l); E.showNewsResult(r); assert.ok(!CYR.test(text(E.sheets.at(-1))), `${l} sheet: ${text(E.sheets.at(-1))}`); }
  E.lang('en'); E.showNewsResult(r);
  for (const w of ['FOMC COMPLETE', 'SYNTHETIC', 'Start', 'Final Move', 'Pattern', 'Fakeout', 'Yes', 'No', '28m 0s']) assert.ok(E.sheets.at(-1).includes(w), `en: ${w}`);
  E.lang('ru'); E.showNewsResult(r);
  for (const w of ['ЗАВЕРШЕНО', 'Старт', 'Паттерн', 'Ложный пробой', 'Да', 'Нет']) assert.ok(E.sheets.at(-1).includes(w), `ru: ${w}`);
});

test('the day\'s roll-over toast reads in the language on screen, its regime too; the day log keeps the English label', () => {
  const E = engine({ seed: 6, now: Date.UTC(2026, 11, 14, 9, 0) }), S = E.freshLive();
  S.regime.name = 'STRONG_BEAR';
  E.lang('ru'); E.rolloverDay();
  const ru = E.toasts.at(-1);
  assert.ok(/^ДЕНЬ \d+ · O /.test(ru) && ru.includes('Диапазон $') && ru.endsWith('СИЛЬНЫЙ МЕДВЕЖИЙ / ОБВАЛ'), ru);
  assert.equal(E.S.dayLog[0].regime, 'STRONG BEAR / CRASH');
  E.lang('en'); E.S.regime.name = 'BULL'; E.rolloverDay();
  assert.ok(/^DAY \d+ · O .+ {2}C .+ {2}Range \$[\d.,]+ · [+-]?\$[\d.,]+ · BULL$/.test(E.toasts.at(-1)), E.toasts.at(-1));
  E.lang('fr'); E.rolloverDay();
  assert.ok(/^JOUR \d+/.test(E.toasts.at(-1)) && !CYR.test(E.toasts.at(-1)), E.toasts.at(-1));
});
