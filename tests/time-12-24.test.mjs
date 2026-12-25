// THE TRADING DAY, THE RELEASES AND THE JUMP, the audit of 2026-12-24 (its numbers in brackets): the real engine on the game's own calendar.
// A day is 24 hours of the market's clock and ends at New York's 17:00; a week costs seven nights however it is played; what runs on
// real seconds goes on where it stopped; no candle lies in a shut weekend; the calendar's figures are of one story.
import test from 'node:test';
import assert from 'node:assert/strict';
import { source, section, engine, plain } from './lib/engine.mjs';

const H = 3600000, DAY = 24 * H, iso = t => new Date(t).toISOString().slice(0, 16);
// a market of the game's calendar standing at a moment, its month not played: Friday 8 January 2027 is an ordinary Friday
const at = (t, o = {}) => {
  const E = engine({ crowd: false, real: true, ...o }), S = E.S; delete S.genTo; S.events = []; S.simClock = t; S.price.spread = .2; S.price.bid = S.price.mid - .1; S.price.ask = S.price.mid + .1;
  for (const k of Object.keys(S.ins)) S.ins[k].t = t; S.lastSimDay = E.ev('simDateStr')(t - 1); E.ev('startNewDay(S.price.mid)'); S.day.at = E.ev('dayEdgeAfter')(t - 4 * DAY) > 0 ? prevEdge(E, t) : t; delete S.day.end;
  return E;
};
const prevEdge = (E, t) => { let e = E.ev('dayEdgeAfter')(t - 5 * DAY), n; while ((n = E.ev('dayEdgeAfter')(e)) <= t) e = n; return e; };
const days = S => plain(S.dayLog).map(d => iso(d.endedAt)).reverse();
// the live loop for `ms` of the game: ordinary beats, a frame of 60 ms between them; miss: the share of beats a slow phone drops
function live(E, ms, { miss = 0, real = 60 } = {}) {
  const S = E.S, till = S.simClock + ms, fire = E.ev('normalTickFire'), frame = E.ev('engineFrame'); let r = 1, rt = 0, next = 0;
  E.ev('_loopRunning = true; restartNormalTicks = () => { _normalTickMs = Math.max(40, Math.round(1000 / normalTickRate())); }; restartNormalTicks()');
  for (let i = 0; S.simClock < till && i < 5e6; i++) {
    E.world.at(real, () => {}); E.world.run(() => true); E.tick(real); rt += real;
    while (next <= rt) { next += E.ev('_normalTickMs'); r = (r * 48271) % 2147483647; if (r / 2147483647 >= miss) fire(); }
    frame();
  }
}
// (the page's clock moved on by hand: tests/lib's world gives Date.now)
const clocked = E => { let d = 0; const D = E.ev('Date'), now = D.now; D.now = () => now() + d; E.tick = ms => { d += ms; }; return E; };

test('a day ends at New York\'s 17:00: the next edge after half a day, Friday\'s day at Sunday\'s open, winter and summer', () => {
  const E = at(Date.UTC(2027, 0, 8, 12)), f = E.ev('dayEdgeAfter');
  assert.equal(iso(f(Date.UTC(2027, 0, 6, 12))), '2027-01-06T22:00'); assert.equal(iso(f(Date.UTC(2027, 0, 6, 22))), '2027-01-07T22:00');
  assert.equal(iso(f(Date.UTC(2027, 0, 8, 12))), '2027-01-10T22:00', 'Friday\'s'); assert.equal(iso(f(Date.UTC(2027, 6, 14, 12))), '2027-07-14T21:00', 'summer');
  assert.equal(iso(f(Date.UTC(2027, 2, 12, 12))), '2027-03-14T21:00', 'over the change of the hour');
  E.S.market.forceOpen = true; assert.equal(iso(f(Date.UTC(2027, 0, 8, 12))), '2027-01-08T22:00', 'a market held open has a day a day');
  // a day saved without its beginning: its count of hours back, the weekend none of them
  E.S.market.forceOpen = false; const S = E.S, b = E.ev('dayBegan');
  S.simClock = Date.UTC(2027, 0, 11, 3); S.day.elapsedMs = 8 * H / E.ev('daySpeedNow()'); assert.equal(iso(b()), '2027-01-08T19:00', '5 hours of Monday, 3 of Friday');
  S.day.elapsedMs = 2 * H / E.ev('daySpeedNow()'); assert.equal(iso(b()), '2027-01-11T01:00');
});

test('two weeks cost fourteen nights, played live, at ×10 with a beat in seven missed, by jumps into weekends and with releases on the way (7, 14, 15, 16, 49, 57, 104, 159)', () => {
  const t0 = Date.UTC(2027, 0, 6, 12), out = {};
  const ways = {
    live: E => live(E, 14 * DAY), slow: E => { E.S.market.timeScale = 10; live(E, 14 * DAY, { miss: .15 }); },
    jumps: E => { for (let d = 1; d <= 14; d++) { E.play(DAY); E.ev('simKeepClock()'); } },
    news: E => { for (let d = 1; d <= 14; d++) { E.play(DAY / 2); if (!E.ev('marketClosed()')) { E.ev("startNews('CPI')"); } E.play(DAY / 2); } },
  };
  for (const [k, run] of Object.entries(ways)) {
    const E = clocked(at(t0, { seed: 4 })), S = E.S; S.trading.swapLong = -10; S.account.balance = 1e6;
    const p = E.openPosition('buy', 1, {}), b = E.openPosition('buy', 1, { sym: 'BOOM1000' }); assert.ok(p && b);
    run(E);
    const d = days(S), hrs = new Set(d.map(x => x.slice(11)));
    out[k] = [p.swap, d.length];
    assert.deepEqual([...hrs], ['22:00'], `${k}: every day ends at 22:00 UTC: ${d.join(' ')}`);
    assert.equal(p.swap, -140, `${k}: fourteen nights of gold: ${p.swap}`); assert.equal(d.length, 10, `${k}: ten trading days`);
  }
  assert.equal(new Set(Object.values(out).map(x => x.join())).size, 1, JSON.stringify(out));
});

test('a market saved with its days drifted comes to New York\'s 17:00 by itself, no night lost and none paid twice (15)', () => {
  // its day began at 03:10 on Tuesday (five hours late), the clock stands at 01:00 on Wednesday: Tuesday night's is still due
  const E = clocked(at(Date.UTC(2027, 0, 13, 1), { seed: 9 })), S = E.S; S.trading.swapLong = -10;
  S.day.elapsedMs = (21 * H + 50 * 60000) / E.ev('daySpeedNow()'); delete S.day.at; delete S.day.end; S.lastSimDay = '2027-01-12';
  const p = E.openPosition('buy', 1, {}); live(E, 6 * DAY);
  assert.deepEqual(days(S).slice(1).map(x => x.slice(11)), ['22:00', '22:00', '22:00', '22:00'], days(S).join(' '));
  assert.equal(p.swap, -60, 'opened on Wednesday 01:00: Wednesday\'s three, Thursday\'s, Friday\'s and Monday\'s; not Tuesday\'s, ended before it');
  // and one that was open through Tuesday night pays it, once
  const F = clocked(at(Date.UTC(2027, 0, 13, 1), { seed: 9 })), Z = F.S; Z.trading.swapLong = -10; Z.day.elapsedMs = (21 * H + 50 * 60000) / F.ev('daySpeedNow()'); delete Z.day.at; delete Z.day.end; Z.lastSimDay = '2027-01-12';
  const q = F.openPosition('buy', 1, {}); q.openTime -= 10 * H; live(F, 6 * DAY); assert.equal(q.swap, -70);
});

test('manual control: a day of the clock is a day, its night one night (the second round\'s f20-8)', () => {
  const E = clocked(at(Date.UTC(2027, 0, 6, 12), { seed: 3 })), S = E.S; S.manual.enabled = true; S.trading.swapLong = -10;
  const p = E.openPosition('buy', .1, {}); live(E, 2 * DAY); assert.equal(S.dayLog.length, 2); assert.equal(p.swap, -4, 'Wednesday\'s three nights and Thursday\'s one');
});

test('leaving the app in the middle of an NFP: the rest of it is played after the return, a reload goes on with it too (17, 52); an impulse as well (f20-4)', () => {
  const run = how => {
    let E = clocked(at(Date.UTC(2027, 0, 6, 13, 30), { seed: 21 })), S = E.S; E.ev("startNews('NFP')"); const sc = S.news.scenario, start = S.price.mid, plan = sc.cp.at(-1)[1];
    const frames = n => { for (let i = 0; i < n; i++) { E.tick(60); E.ev('engineFrame()'); } };
    frames(30);
    if (how === 'away') { E.tick(45000); E.ev('realResume(); _lastFrameReal = Date.now()'); assert.equal(S.news.active, true, 'still on'); }
    if (how === 'held') E.tick(45000);                                 // (the page stood still, nobody said so)
    if (how === 'reload') { const js = E.stateJSON(); const F = clocked(engine({ crowd: false, seed: 77, real: true })); F.S = JSON.parse(js); F.migrateState(); E = F; S = F.S; assert.equal(S.news.active, true); assert.equal(F.ev('tradingLocked()'), true); E.tick(3000); E.ev('realResume(); _lastFrameReal = Date.now()'); }
    frames(400); assert.equal(S.news.active, false, how); assert.equal(E.ev('tradingLocked()'), false);
    return { part: (S.newsLog[0].finalMove) / plan, n: S.newsLog.length, label: S.newsLog[0].label };
  };
  for (const how of ['stay', 'away', 'held', 'reload']) { const r = run(how); assert.ok(r.part > .75 && r.part < 1.3, `${how}: ${r.part.toFixed(2)} of its move`); assert.equal(r.n, 1); }
  const E = clocked(at(Date.UTC(2027, 0, 6, 13, 30), { seed: 5 })), S = E.S; S.manual.enabled = true; S.manual.frozen = true; E.ev('startManualImpulse(1, 60, 15)');
  let big = 0, last = S.price.mid; const step = n => { for (let i = 0; i < n; i++) { E.tick(60); E.ev('engineFrame()'); big = Math.max(big, Math.abs(S.price.mid - last)); last = S.price.mid; } };
  step(60); E.tick(120000); step(260); assert.equal(S.manual.impulse, null); assert.ok(big < 12, `no leap: ${big.toFixed(2)}`);
});

test('no gold candle lies in a shut weekend, live, at ×10, in a jump, nor by a hand\'s ticks on a PAUSE (101, 105, 149, 153, f20-16)', () => {
  const shut = (E, sym) => { const c = sym ? E.S.ins[sym].candles : E.S.candles, out = []; for (const tf of ['M1', 'M5', 'M15', 'M30', 'H1']) for (const b of c[tf]) if (b.t * 1000 >= Date.UTC(2027, 0, 8, 22) && b.t * 1000 < Date.UTC(2027, 0, 10, 22)) out.push(tf + ' ' + iso(b.t * 1000)); return out; };
  const ways = { live: E => live(E, 3 * H), fast: E => { E.S.market.timeScale = 10; live(E, 3 * H); }, jump: E => E.play(2 * DAY + 5 * H),
    hand: E => { E.S.manual.enabled = true; E.S.manual.frozen = true; for (let i = 0; i < 900; i++) E.ev('manualTick(1)'); } };
  for (const [k, run] of Object.entries(ways)) {
    const E = clocked(at(Date.UTC(2027, 0, 8, 20), { seed: 6 })), S = E.S; run(E);
    assert.ok(S.simClock >= Date.UTC(2027, 0, 10, 22), `${k}: past the weekend, ${iso(S.simClock)}`); assert.deepEqual(shut(E), [], k); assert.deepEqual(shut(E, 'EURUSD'), [], k + ' EURUSD');
    assert.ok(S.candles.M1.some(b => iso(b.t * 1000) === '2027-01-08T21:59'), k + ': the week\'s last minute is there');
  }
});

test('the Fed begun by hand before Friday\'s close stands with the market and goes on from the open (19)', () => {
  const E = clocked(at(Date.UTC(2027, 0, 8, 21, 52), { seed: 8 })), S = E.S; E.ev("startNews('FOMC')"); assert.equal(S.news.active, true); const min = S.news.scenario.endMin;
  live(E, 2 * DAY + 90 * 60000); assert.equal(S.news.active, false); const inShut = S.candles.M1.filter(b => b.t * 1000 >= Date.UTC(2027, 0, 8, 22) && b.t * 1000 < Date.UTC(2027, 0, 10, 22)); assert.equal(inShut.length, 0);
  const r = S.newsLog[0]; assert.ok(r.endedAt > Date.UTC(2027, 0, 10, 22) && r.endedAt < Date.UTC(2027, 0, 10, 22) + (min + 3) * 60000, iso(r.endedAt));
});

test('the hour after the Fed is wide between the ticks too (20); a release by hand at :58 leaves no minute out (109)', () => {
  const E = clocked(at(Date.UTC(2027, 0, 6, 19), { seed: 2 })), S = E.S; S.news.after = { from: S.simClock, until: S.simClock + H, k: 3 };
  const s = []; for (let i = 0; i < 300; i++) { E.ev('quoteFlicker()'); s.push(S.price.spread); } const wide = s.reduce((a, b) => a + b) / s.length; S.news.after = null;
  const q = []; for (let i = 0; i < 300; i++) { E.ev('quoteFlicker()'); q.push(S.price.spread); } const plainS = q.reduce((a, b) => a + b) / q.length; assert.ok(wide > plainS * 1.5, `${wide.toFixed(3)} against ${plainS.toFixed(3)}`);
  S.simClock = Date.UTC(2027, 0, 6, 13, 2, 58, 500); live(E, 1); E.ev("startNews('CPI')"); for (let i = 0; i < 400; i++) { E.tick(60); E.ev('engineFrame()'); } live(E, 3 * 60000);
  for (const c of [S.candles.M1, S.ins.EURUSD.candles.M1]) { const a = c.filter(b => b.t * 1000 >= Date.UTC(2027, 0, 6, 13, 2)).map(b => b.t); for (let i = 1; i < a.length; i++) assert.equal(a[i] - a[i - 1], 60, iso(a[i] * 1000)); assert.ok(a.length >= 3); }
});

test('the calendar\'s figures: the last result is the next one\'s previous, «Выпустить» gives one too, above the forecast is mostly bad for gold (78, 79, 152, 187)', () => {
  const E = clocked(at(Date.UTC(2027, 0, 5, 10), { seed: 12 })), S = E.S; S.newsIdx = 0; E.ev('scheduleNews(6)');
  const fin = () => { for (let i = 0; i < 420 && S.news.active; i++) { E.tick(60); E.ev('engineFrame()'); } };
  const nfp = S.events.filter(e => /NFP/.test(e.name)); assert.equal(nfp.length, 2); E.ev('releaseEvent')(nfp[0]); fin();
  assert.ok(Number.isFinite(nfp[0].actual), 'released by hand: it has its figure'); assert.equal(nfp[1].previous, nfp[0].actual); assert.ok(Math.abs(nfp[1].forecast - nfp[0].actual) <= 45);
  E.ev('scheduleNews(9)'); const third = S.events.filter(e => /NFP/.test(e.name) && !e.released).at(-1); assert.equal(third.previous, nfp[0].actual, 'the ones queued later as well');
  let same = 0, n = 0; for (let i = 0; i < 400; i++) { const a = E.ev('synthActual')({ name: 'CPI y/y', unit: '%', forecast: 3 }, 1); if (a !== 3) { n++; if (a < 3) same++; } } assert.ok(same / n > .8 && same / n < .98, `gold up, the figure under the forecast: ${(same / n).toFixed(2)}`);
});

test('a news made by hand keeps its name and its figure, a typed decision is the decision (110, f20-6); it comes out after the real seconds, in manual control and on a PAUSE (f20-7)', () => {
  for (const mode of ['auto', 'manual', 'pause']) {
    const E = clocked(at(Date.UTC(2027, 0, 5, 10), { seed: 13 })), S = E.S; if (mode !== 'auto') S.manual.enabled = true; if (mode === 'pause') S.manual.frozen = true;
    E.ev('addManualEvent')({ name: 'Речь <b>президента</b>', unit: '%', previous: 3.1, forecast: 3, actual: '', delaySec: 10 }); const ev = S.events.at(-1); let ms = 0;
    while (!ev.released && ms < 60000) { E.tick(60); ms += 60; if (mode === 'auto' && ms % 480 === 0) E.ev('normalTickFire()'); E.ev('engineFrame()'); } assert.ok(ms > 9000 && ms < 11500, `${mode}: ${ms} ms`);
  }
  const E = clocked(at(Date.UTC(2027, 0, 5, 10), { seed: 14 })), S = E.S, rate = E.ev('fedRateAt()');
  E.ev('addManualEvent')({ name: 'Инфляция США', unit: '', previous: 3.1, forecast: 3, actual: '', delaySec: 1 }); const a = S.events.at(-1); a.left = 1; E.tick(60); E.ev('engineFrame()'); for (let i = 0; i < 420 && (S.news.active || !a.released); i++) { E.tick(60); E.ev('engineFrame()'); }
  assert.equal(S.newsLog[0].label, 'Инфляция США'); assert.equal(S.newsLog[0].type, 'CPI'); assert.ok(Number.isFinite(a.actual));
  E.ev('addManualEvent')({ name: 'FOMC Rate Decision', unit: '%', previous: rate, forecast: rate + .25, actual: rate + 1, delaySec: 1 }); const d = S.events.at(-1); d.left = 1; E.tick(60); E.ev('engineFrame()'); assert.equal(S.news.active, true); live(E, H);
  assert.equal(d.actual, rate + 1); assert.equal(E.ev('fedRateAt()'), rate + 1);
});

test('a weekend that is shut again gives its queued news to open days (150)', () => {
  const E = clocked(at(Date.UTC(2027, 0, 7, 10), { seed: 15 })), S = E.S; S.market.forceOpen = true; S.newsIdx = 0; E.ev('scheduleNews(6)');
  const wk = () => S.events.filter(e => !e.released && !e.manual && [0, 6].includes(new Date(e.time).getUTCDay())); assert.ok(wk().length > 0); S.market.forceOpen = false; E.ev('scheduleNews(6)'); assert.equal(wk().length, 0);
});

test('gold moved by hand stays where it was put and takes nobody with it; its sell price is never under zero (22, 158, f20-2)', () => {
  const E = clocked(at(Date.UTC(2027, 0, 6, 12), { seed: 16 })), S = E.S; S.manual.enabled = true; const eu = S.ins.EURUSD.price.mid, g = S.price.mid;
  E.ev('manualSetPrice')(g + 800); E.ev('normalTickFire()'); assert.ok(Math.abs(S.ins.EURUSD.price.mid / eu - 1) < .002, `EURUSD ${eu} -> ${S.ins.EURUSD.price.mid}`);
  S.regime.name = 'RANGE'; const e0 = S.price.ema, m0 = S.price.mid; E.ev('manualNudge')(100); assert.ok(Math.abs(S.price.ema - e0 - 100) < 2 && Math.abs(S.price.mid - m0 - 100) < 5, 'the level goes with it');
  E.ev('manualSetPrice')(.05); assert.ok(S.price.mid > 1000, 'refused'); for (let i = 0; i < 40; i++) E.ev('manualNudge')(-500); assert.ok(S.price.mid >= 1 && S.price.bid > 0, `${S.price.bid}`);
  S.manual.frozen = true; E.ev('startManualImpulse(1, 50, 10)'); const im = S.manual.impulse; E.ev('startManualImpulse(-1, 20, 5)'); assert.equal(S.manual.impulse, im, 'a second one waits'); assert.match(E.log.toasts.at(-1)[1], /уже идёт/);
});

test('the complex market: gold\'s fills hear no release, its result says so, switching it off leaves EURUSD where it is (21, 51, 95, 97, 154, 155, 162)', () => {
  const E = clocked(at(Date.UTC(2027, 0, 6, 13, 30), { seed: 17 })), S = E.S; S.trading.slippageOn = true; E.ev('setComplexMarket(true)');
  const slip = () => { let n = 0; for (let i = 0; i < 1500; i++) n += E.ev('slippage()'); return n / 1500; }, quiet = slip(); E.ev("startNews('NFP')"); assert.ok(slip() < quiet * 1.4, 'an ordinary fill'); assert.ok(!E.ev('newsFreezesTime()'));
  for (let i = 0; i < 8; i++) { E.tick(480); E.ev('normalTickFire()'); E.ev('engineFrame()'); } assert.ok(Math.abs(S.news.ghost) > .5); const eu = S.ins.EURUSD.price.mid;
  E.ev('setComplexMarket(false)'); assert.equal(S.news.ghost, 0); S.news.active = false; E.ev('normalTickFire()'); assert.ok(Math.abs(S.ins.EURUSD.price.mid / eu - 1) < .0008, `EURUSD ${eu} -> ${S.ins.EURUSD.price.mid}`);
  const F = clocked(at(Date.UTC(2027, 0, 6, 13, 30), { seed: 18 })), Z = F.S; F.ev('setComplexMarket(true)'); F.ev("startNews('NFP')"); for (let i = 0; i < 60; i++) { F.tick(480); F.ev('normalTickFire()'); F.ev('engineFrame()'); }
  const r = Z.newsLog[0]; assert.equal(r.cx, 1); assert.deepEqual([r.finalMove, r.totalRange], [0, 0]);
});

test('before the first month: one price for one moment on every timeframe, no weekend candles (54, 106, 148)', () => {
  const E = engine({ crowd: false, real: true, seed: 19 }), S = E.S, closed = E.ev('marketClosedAt'), TF = E.ev('TF');
  for (const c of [S.candles, S.ins.EURUSD.candles]) for (const tf of ['H1', 'H4', 'D1']) assert.equal(c[tf].filter(b => closed(b.t * 1000) && closed((b.t + TF[tf]) * 1000 - 1)).length, 0, tf);
  const end = (tf, t) => { const b = S.candles[tf].find(x => x.t + TF[tf] === t); return b && b.c; }; let n = 0;
  for (let t = Date.UTC(2026, 10, 23) / 1000; t < S.simClock / 1000; t += 86400) { const v = ['H1', 'H4', 'D1'].map(tf => end(tf, t)).filter(Boolean); if (v.length === 3) { n++; assert.equal(new Set(v).size, 1, iso(t * 1000) + ' ' + v); } } assert.ok(n >= 4, String(n));
  for (const tf of Object.keys(TF)) { const a = S.candles[tf]; for (let i = 1; i < a.length; i++) { assert.equal(a[i].o, a[i - 1].c, tf); assert.ok(a[i].t > a[i - 1].t); } }
  assert.equal(S.candles.D1.length, 200); assert.equal(S.candles.M1.length, 720);
});

test('the roll-over\'s word says the nights that were taken; the jump\'s row says the time jumped; the wallet\'s rows carry the game\'s date (46, 167, 189)', () => {
  const E = at(Date.UTC(2027, 0, 6, 12), { seed: 20 }), S = E.S; S.account.balance = 1e6;
  const b = E.openPosition('buy', 1, { sym: 'BOOM1000' }); E.log.toasts.length = 0; E.ev("rolloverSwaps(S, '2027-01-06', 1, 3, 3, 1, null)"); assert.doesNotMatch(E.log.toasts.at(-1)[1], /x3/); assert.ok(b.swap < 0);
  E.openPosition('buy', .1, {}); E.ev("rolloverSwaps(S, '2027-01-07', 1, 3, 3, 1, null)"); assert.match(E.log.toasts.at(-1)[1], /x3/);
  assert.match(source, /r\.ms > 0 \? L\("Перемотка времени"\) \+ " · " \+ fmtDur/); assert.match(source, /ms: S\.simClock - t0, cn: capClients\(\)/);
  assert.match(source, /const at = l\.t > 0 \? l\.t : l\.ts, when = fmtYMD\(at\)/);
});

test('the calendar page counts down as the clock goes; an event without figures shows none (100, 197, 204)', () => {
  const src = section('function updateLive(){', '\n}\n'), i = src.indexOf('[data-evleft]'), j = src.indexOf('getElementById("ovDepth")');
  assert.ok(i > 0 && i < j, 'outside the overview\'s own block');
  const E = at(Date.UTC(2027, 0, 5, 10), { seed: 30 }); E.S.newsIdx = 0; E.ev('scheduleNews(6)');
  const page = () => E.ev(`(() => { const appbar = () => '', escHtml = v => String(v), LANG_ = 0; ${section('function evLeft(t){', 'function screenCalendar(){')} ${section('function screenCalendar(){', '\n}\n')} } ${section('function evWhen(t){', '\n}\n')} } return screenCalendar(); })()`);
  const h = page(), press = h.slice(h.indexOf('Press Conference')).split('data-firenow')[0]; assert.match(h, /data-evleft="\d+">/); assert.doesNotMatch(press, /Предыдущее/); assert.match(h, /Предыдущее 180K · Прогноз 190K/);
});

test('the jump\'s window goes with the clock, and says why its button does nothing (99, 213)', () => {
  const el = {}, S = { simClock: Date.UTC(2027, 0, 20, 8) }, sent = [];
  const f = new Function('S', 'el', 'sent', `const L = (m, ...a) => m.replace('{0}', a[0]), DAY_MS = 864e5, JUMP_MAX_DAYS = 31, fmtDur = ms => ms / 60000 + ' min', XC = {}, _simBusy = null, _tj = {}; let target = S.simClock + 5 * 60000; const tjTarget = () => target;
    const document = { getElementById: id => el[id] || null }; ${section('function tjSpan(){', 'function tjDraw(){')} ${section('async function tjRun(){', "  const box = document.getElementById(\"tjBox\")")} sent.push('ran'); } return { tjSpan, tjRun };`);
  el.tjSpan = { textContent: '' }; el.tjGo = { disabled: false }; const w = f(S, el, sent);
  w.tjSpan(); assert.equal(el.tjSpan.textContent, 'Рынок пройдёт 5 min'); assert.equal(el.tjGo.disabled, false);
  S.simClock += 9 * 60000; w.tjRun(); assert.deepEqual(sent, []); assert.equal(el.tjSpan.textContent, 'Выберите время позже текущего'); assert.equal(el.tjGo.disabled, true);
  assert.match(section('function openTimeJump(){', '\n}\n'), /modalEl\._live = \(\) => \{/);
});
