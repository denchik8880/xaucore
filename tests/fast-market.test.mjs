// THE FAST MARKET (2026-12-06): the live engine run without a screen - a new market's month, «Перемотка времени», the
// month filled in before an older account's first bar - and engine v2's levels. The engine core is taken from
// public/index.html and run in a closure (as the page runs it; a vm context's global lookups are many times slower),
// with Math.random seeded so every run is reproducible and no network, storage or screen behind it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const a = source.indexOf('const LS_LEGACY ='), b = source.indexOf('/* =========================================================================\n   UI', a);
assert.ok(a >= 0 && b > a, 'the engine core is there');
const CORE = source.slice(a, b);
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 2, 14, 37, 0);                       // a Wednesday afternoon

function engine(seed = 7, patch = s => s) {
  let x = (seed * 2654435761) >>> 0;
  const math = Object.create(Math);
  math.random = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const stored = [], rollovers = [];
  const env = {
    Math: math, window: { requestIdleCallback: f => setTimeout(() => f({ timeRemaining: () => 40 }), 0) }, location: { hostname: 'localhost' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } } }, L: m => m, toast() {}, ordTypeName: v => v, closeModal() {}, render() {},
    xcPushState() {}, xcSession: () => ({}), xcSessionCurrent: () => false, indexedDB: undefined, setTimeout, performance,
    fetch() { throw new Error('no network in these tests'); }, stored, rollovers,
  };
  const names = Object.keys(env);
  const E = new Function(...names, patch(CORE).replace('function calWanted(){ return true; }', 'function calWanted(){ return false; }') + `   // (the real calendar these were written on; the game's: game-calendar.test.mjs)
    save = () => {}; saveNow = () => {};
    histStoreMany = (gen, list) => { for (const r of list) stored.push(r); };
    histStore = (gen, tf, k, data) => stored.push([tf, k, data]);
    histFetch = async (gen, tf, k) => { const r = stored.find(x => x[0] === tf && x[1] === k); return r ? r[2] : null; };
    // every roll-over's swap multiple, as checkRollover counts it (three on the triple day, one more for a skipped day)
    checkRollover = (f => function(){ const d = S.lastSimDay; f(); if(d && S.lastSimDay !== d){
      const n = Math.round((Date.parse(S.lastSimDay + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / 86400000);
      rollovers.push((new Date(S.simClock).getUTCDay() === S.trading.tripleSwapDay ? 3 : 1) + n - 1); } })(checkRollover);
    return { S: () => S, set: v => { S = v; }, seedMarket, DEFAULTS, simOpen, simClose, simAdvance, simEnter, simLeave, simRun, simJump, simGenerate,
      simBefore, simSummary, histBackfill, histDecode, histEncode, hkey, openPosition, addPending, quoteOf, anchorClockToReal, startNewDay,
      priceStep, levelWatch, stateJSON, normalTickFire, instrumentClosed, INS_ORDER, TF, TF_ORDER, HIST_DAYS, HIST_CH, TF_CAP, INS_CAP, DAY_MS, SWING_SHARE, insNewState, genBars, histNew, histCut,
      buildDefaultEvents, startRegime, normalizeState: () => {},
      fresh(now){ const real = Date.now; Date.now = () => now; try{ S = DEFAULTS(); S.trading.slippageOn = false; seedMarket(); } finally { Date.now = real; } return S; },
      run(until){ const sm = simOpen(); simEnter(sm); try{ simAdvance(until, Infinity); } finally { simLeave(); } simClose(sm); return S; } };`)(...names.map(k => env[k]));
  E.stored = stored; E.rollovers = rollovers;
  return E;
}
// every bar a key has: its chunks (oldest first) and then the state's own
function series(E, sym, tf) {
  const S = E.S(), key = E.hkey(tf, sym), rows = E.stored.filter(r => r[0] === key).sort((p, q) => p[1] - q[1]);
  const bars = []; for (const r of rows) bars.push(...E.histDecode(r[2], S.hist.shift || 0));
  return bars.concat(sym === 'XAUUSD' ? S.candles[tf] : S.ins[sym].candles[tf]);
}
function continuous(bars, sec, label) {
  for (let i = 1; i < bars.length; i++) {
    const p = bars[i - 1], c = bars[i];
    assert.ok(c.t > p.t, `${label} bar ${i} after the one before`);
    assert.equal(c.t % sec, 0, `${label} bar ${i} on its timeframe's grid`);
    assert.ok(c.h >= Math.max(c.o, c.c) - 1e-9 && c.l <= Math.min(c.o, c.c) + 1e-9, `${label} bar ${i} OHLC`);
    if (Math.floor(p.t / 86400) === Math.floor(c.t / 86400)) assert.ok(Math.abs(c.o - p.c) < 1e-9, `${label} bar ${i} opens at the last close`);
  }
}
const fingerprint = E => JSON.stringify({ c: E.S().candles, i: Object.fromEntries(E.INS_ORDER.map(s => [s, E.S().ins[s].candles])), k: E.stored, p: E.S().price.mid });

test('a new market opens a month ago and the fast market plays it to now: 30 days of M1 for all three, seamless', () => {
  const E = engine(7), S = E.fresh(NOW);
  assert.equal(E.HIST_DAYS, 30);
  assert.equal(S.genTo, NOW);
  assert.ok(Math.abs(S.simClock - (NOW - 30 * DAY)) < 60000, 'the market opens HIST_DAYS ago');
  assert.equal(S.hist.bf, 1, 'nothing to fill in before a month that long');
  E.run(S.genTo);
  assert.ok(S.simClock >= NOW && S.simClock - NOW < 120000, 'played to the moment the account was made');
  for (const sym of ['XAUUSD', ...E.INS_ORDER]) for (const tf of E.TF_ORDER) {
    const bars = series(E, sym, tf), from = (NOW - 30 * DAY) / 1000;
    continuous(bars, E.TF[tf], `${sym} ${tf}`);
    const month = bars.filter(x => x.t >= from);
    assert.ok(month.length >= Math.floor(29.9 * 86400 / E.TF[tf]), `${sym} ${tf}: ${month.length} bars in the month`);
  }
  // the account's market plays on from where the month ended: the last bars are the prices on screen
  assert.equal(S.candles.M1.at(-1).c, S.price.mid);
  assert.ok(Math.abs(S.ins.EURUSD.candles.M1.at(-1).c - S.ins.EURUSD.price.mid) < 6e-6);
  assert.ok(S.newsLog.length >= 20, `the month's news came out (${S.newsLog.length})`);
  assert.ok(S.daySeq >= 30, 'thirty trading days rolled over');
});

test('the fast market is reproducible, and its folded candles are the per-tick candles to the last digit', () => {
  const one = engine(11); one.fresh(NOW); one.run(one.S().simClock + 2 * DAY);
  const two = engine(11); two.fresh(NOW); two.run(two.S().simClock + 2 * DAY);
  assert.equal(fingerprint(one), fingerprint(two), 'the same seed, the same market');
  const other = engine(12); other.fresh(NOW); other.run(other.S().simClock + 2 * DAY);
  assert.notEqual(fingerprint(one), fingerprint(other), 'another seed, another market');
  // the same run with every tick updating every timeframe (no folding): identical bars and chunks
  const flat = engine(11); flat.fresh(NOW);
  { const S = flat.S(), sm = flat.simOpen(); sm.foldFrom = Infinity; flat.simEnter(sm); try{ flat.simAdvance(S.simClock + 2 * DAY, Infinity); } finally { flat.simLeave(); } flat.simClose(sm); }
  assert.equal(fingerprint(flat), fingerprint(one));
});

test('a jump plays the account honestly: SL / TP, pending orders, the stop-out, a swap at every roll-over (three on Wednesday)', async () => {
  const E = engine(5), S = E.fresh(NOW);
  E.run(S.simClock + 2 * DAY); delete S.genTo;                       // a little history first
  S.account.balance = 10000;
  const q = E.quoteOf('XAUUSD'), e = E.quoteOf('EURUSD');
  const carry = E.openPosition('buy', 0.01, {});                     // stays open: it collects the swaps
  const bracket = E.openPosition('sell', 0.05, { sl: +(q.ask + 8).toFixed(2), tp: +(q.bid - 8).toFixed(2) });
  E.openPosition('buy', 0.5, { sym: 'EURUSD' });
  E.addPending({ type: 'buy_limit', volume: 0.02, price: +(q.ask - 3).toFixed(2) });
  E.addPending({ type: 'sell_limit', volume: 0.02, price: +(q.bid + 3).toFixed(2) });
  E.rollovers.length = 0;
  const from = S.simClock;
  const sum = await E.simJump(from + 3 * DAY + 3600000, null, { cancel: false });
  assert.ok(sum, 'the jump ran');
  assert.ok(S.simClock >= from + 3 * DAY + 3600000);
  assert.ok(!S.positions.some(p => p.id === bracket.id), 'the SL / TP position was closed on the way');
  const row = S.history.find(r => r.id === bracket.id);
  assert.ok(row && ['SL', 'TP'].includes(row.reason) && row.closeTime > from, `closed by ${row && row.reason} inside the jump`);
  assert.equal(S.pendings.length, 0, 'both limits filled');
  assert.equal(sum.filled, 2);
  assert.ok(sum.closed >= 1 && Math.abs(sum.pl - S.history.slice(0, sum.closed).reduce((t, r) => t + r.net, 0)) < 1e-9);
  // one swap per roll-over crossed, three on the triple day (gold: -25 $ a lot a night)
  const nights = E.rollovers.reduce((t, m) => t + m, 0);
  assert.ok(E.rollovers.length >= 3, `${E.rollovers.length} roll-overs`);
  const keep = S.positions.find(p => p.id === carry.id);
  assert.ok(keep, 'the small position is still open');
  assert.ok(Math.abs(keep.swap - (-25 * 0.01 * nights)) < 1e-9, `swap ${keep.swap} for ${nights} nights`);
  assert.ok(sum.swaps < 0);
  // the calendar stays where the jump took it: the next start does not pull it back to the wall clock (S.clockAhead)
  const at = S.simClock;
  assert.ok(!E.anchorClockToReal(false));
  assert.equal(S.simClock, at);
  // …and two days later the market comes along by whole days, as it always did (its time of day kept)
  const real = Date.now, t1 = real() + 2 * DAY; Date.now = () => t1;
  try { assert.equal(E.anchorClockToReal(false), 1); } finally { Date.now = real; }
  assert.equal(S.simClock, at + DAY);
});

test('a jump takes the stop-out on the way', async () => {
  for (const side of ['buy', 'sell']) {
    const E = engine(3), S = E.fresh(NOW);
    E.run(S.simClock + DAY); delete S.genTo;
    S.account.balance = 10000;
    E.openPosition(side, 30, {});                                     // margin ~$6.7k on $10k: a few dollars against it
    const sum = await E.simJump(S.simClock + 2 * DAY, null, { cancel: false });
    if (sum.stopOut) { assert.equal(S.positions.length, 0); assert.ok(S.history[0].reason === 'Stop Out'); return; }
  }
  assert.fail('thirty lots on ten thousand dollars must be stopped out within two days one way or the other');
});

test('weekends: with the forced opening off gold and EURUSD wait for the open (with a gap), Boom trades on', () => {
  const E = engine(9), S = E.fresh(Date.UTC(2027, 0, 3, 10, 0, 0));    // its month opens on Friday 4 December, 10:00
  S.market.forceOpen = false;
  const fri = Date.UTC(2026, 11, 4, 20, 0, 0), sun = Date.UTC(2026, 11, 6, 23, 0, 0);
  E.run(fri);                                                         // Friday evening
  const days = S.daySeq;
  E.run(sun);
  const shutFrom = Date.UTC(2026, 11, 4, 22, 1, 0) / 1000, shutTo = Date.UTC(2026, 11, 6, 22, 0, 0) / 1000;
  const inShut = (sym, tf) => series(E, sym, tf).filter(x => x.t >= shutFrom && x.t < shutTo).length;
  assert.equal(inShut('XAUUSD', 'M1'), 0, 'no gold bars over the weekend');
  assert.equal(inShut('EURUSD', 'M1'), 0, 'no EURUSD bars over the weekend');
  assert.ok(inShut('BOOM1000', 'M1') > 2500, 'Boom trades 24/7');
  assert.ok(S.daySeq - days <= 2, 'gold\'s trading day stands still while closed');
  const g = series(E, 'XAUUSD', 'M1'), i = g.findIndex(x => x.t >= shutTo);
  assert.ok(i > 0 && g[i].t - g[i - 1].t > 47 * 3600, 'the week reopens after the weekend');
});

test('an older account\'s month is filled in before its first bars and joined onto them; kept chunks untouched', async () => {
  const E = engine(21, s => s.replace('const HIST_DAYS = 30;', 'const HIST_DAYS = 4;'));
  const S = E.fresh(NOW);
  // the account as it was before: the old synthetic bars, the instruments' few hundred, no month, a gold chunk 0
  const T = E.DEFAULTS(); E.set(T);
  const counts = { M1: 720, M5: 520, M15: 420, M30: 380, H1: 360, H4: 300, D1: 200 };
  T.candles = {}; for (const tf of E.TF_ORDER) T.candles[tf] = E.genBars(counts[tf], E.TF[tf], T.price.mid, NOW);
  T.simClock = NOW; T.hist = E.histNew(); T.ins = {};
  E.INS_ORDER.forEach((sym, i) => { T.ins[sym] = E.insNewState(sym, NOW, 300 + i); T.ins[sym].gold = T.price.mid; });
  E.buildDefaultEvents(); E.startRegime(null); E.startNewDay(T.price.mid);
  E.histCut('M1', T.candles.M1);
  const chunk0 = E.stored.find(r => r[0] === 'M1' && r[1] === 0);
  assert.ok(chunk0, 'gold M1 has its chunk 0');
  const first = { M1: E.histDecode(chunk0[2], 0)[0], 'EURUSD.M1': T.ins.EURUSD.candles.M1[0], M5: T.candles.M5[0], 'BOOM1000.M15': T.ins.BOOM1000.candles.M15[0] };
  await E.histBackfill();
  assert.equal(T.hist.bf, 1, 'done once');
  assert.ok(E.stored.find(r => r[0] === 'M1' && r[1] === 0)[2] === chunk0[2], 'chunk 0 is as it was');
  assert.ok(T.hist.lo.M1 < 0 && T.hist.lo['EURUSD.M1'] < 0 && T.hist.lo['BOOM1000.M1'] < 0, 'the month is below chunk 0');
  assert.equal(T.hist.lo.D1 || 0, 0, 'D1 already reached further back: nothing added');
  for (const [key, f] of Object.entries(first)) {
    const rows = E.stored.filter(r => r[0] === key && r[1] < 0).sort((p, q) => p[1] - q[1]);
    const bars = []; for (const r of rows) bars.push(...E.histDecode(r[2], T.hist.shift || 0));
    const tf = key.split('.').pop();
    continuous(bars, E.TF[tf], key);
    assert.ok(bars.at(-1).t < f.t && bars.at(-1).t + E.TF[tf] === f.t, `${key}: the filled-in month ends right before the first bar`);
    assert.equal(bars.at(-1).c, f.o, `${key}: its last close is the first bar's open`);
    assert.ok(bars[0].t <= (T.simClock - 4 * DAY) / 1000 + E.TF[tf], `${key}: it reaches the month back`);
  }
});

test('engine v2 levels: the first touch of yesterday\'s high is answered once, by the swing - never by a tick of its own', () => {
  const E = engine(4), S = E.fresh(NOW);
  E.run(S.simClock + DAY);
  const P = S.price, D = S.day;
  S.news.active = false; P.asia = { d: Math.floor(S.simClock / DAY), h: 0, l: 0, hit: 3 }; P.nyd = Math.floor(S.simClock / DAY);
  D.pdh = P.mid + 0.01; D.pdl = P.mid - 500; D.lvl = 0; P.burst = null; P.lvRun = null; P.swing = 0;
  E.priceStep(3);
  assert.equal(D.lvl & 1, 1, 'the high was answered');
  assert.notEqual(P.swing, 0, 'by turning the leg');
  assert.equal(P.burst, null, 'and not by a burst of ticks');
  const sw = P.swing; D.pdh = P.mid + 0.01;
  P.lvRun = null;
  E.priceStep(3);
  assert.ok(Math.abs(P.swing - sw) < Math.abs(sw), 'once a day: a second touch leaves the leg to the market');
});

test('chunks keep each instrument\'s precision', () => {
  const E = engine(1);
  const bars = [{ t: 120, o: 1.10051, h: 1.10077, l: 1.10002, c: 1.10013, v: 31 }, { t: 180, o: 1.10013, h: 1.10019, l: 1.0999, c: 1.09991, v: 12 }];
  assert.deepEqual(E.histDecode(E.histEncode(bars, 60, 60, 5), 60), bars);
  const boom = [{ t: 60, o: 14886.1234, h: 14899.9, l: 14880.0001, c: 14881.5, v: 60 }];
  assert.deepEqual(E.histDecode(E.histEncode(boom, 60, 0, 4), 0), boom);
  assert.equal(E.hkey('M1'), 'M1'); assert.equal(E.hkey('M1', 'XAUUSD'), 'M1'); assert.equal(E.hkey('H4', 'EURUSD'), 'EURUSD.H4');
});

test('a jump reports a transient crossing once, and cannot exceed 31 days', async () => {
  const E=engine(5), S=E.fresh(NOW);delete S.genTo;
  const price=S.price.bid-1;
  S.alerts=[{sym:'XAUUSD',up:false,price}];
  assert.equal(await E.simJump(S.simClock+31*DAY+1),null);
  const target=S.simClock+5*3600000, summary=await E.simJump(target);
  assert.equal(summary.failed,false);assert.equal(summary.to,target);
  assert.ok(summary.alerts.some(a=>a.price===price && a.at < target && a.bid<=price));
  assert.equal(S.alerts.length,0);
  const next=await E.simJump(target+60000);
  assert.equal(next.alerts.length,0);
});

test('an interrupted first month keeps its deadline and can resume',async()=>{
  const E=engine(9,s=>s.replace('function simTick(){','let failOnce=true; function simTick(){ if(failOnce){failOnce=false;throw Error("injected");}'));
  const S=E.fresh(NOW);S.genTo=S.simClock+60000;
  const deadline=S.genTo;
  await assert.rejects(E.simGenerate(),/injected/);
  assert.equal(S.genTo,deadline);assert.ok(S.simClock<deadline);
  assert.equal(await E.simGenerate(),true);assert.equal(S.genTo,undefined);
});

test('a stopped jump snapshots complete candles and restores manual settings', async () => {
  const E = engine(5), S = E.fresh(NOW);
  delete S.genTo;
  S.manual.enabled = S.manual.frozen = true;
  const job = { cancel:false }, from = S.simClock;
  let snapshot;
  const result = await E.simJump(from + 7 * DAY, () => {
    if (!snapshot) snapshot = JSON.parse(E.stateJSON());
    job.cancel = true;
  }, job);
  assert.ok(!result.failed && result.to > from && result.to < from + 7 * DAY);
  assert.equal(snapshot.simClock, result.to);
  assert.ok(snapshot.manual.enabled && snapshot.manual.frozen && S.manual.frozen);
  for (const m of [snapshot, snapshot.ins.EURUSD, snapshot.ins.BOOM1000]) {
    const last = m.candles.M1.at(-1);
    for (const tf of ['M5', 'H1']) {
      const bar = m.candles[tf].at(-1);
      assert.equal(bar.t, Math.floor(last.t / E.TF[tf]) * E.TF[tf]);
      assert.equal(bar.c, last.c);
    }
  }
});

test('Friday close pauses gold and EURUSD and keeps live BOOM1000 moving', () => {
  const E = engine(7, s => s + '\nrestartNormalTicks = () => {};'), S = E.fresh(NOW);
  delete S.genTo;
  S.market.forceOpen = false;
  S.simClock = Date.UTC(2026, 11, 11, 21, 59, 59);
  // a live market's wall clock is with its game clock at the Friday close (2026-12-14: a clock days behind the real
  // one, in its weekend while the real market is open, now goes straight to the reopen - an idle account's case)
  S.clockAhead = S.simClock + 2000 - Date.now();                  // (the wall a second past 22:00)
  for (const market of Object.values(S.ins)) market.t = S.simClock;
  E.normalTickFire();
  assert.equal(E.instrumentClosed('EURUSD'), true);
  assert.equal(E.instrumentClosed('BOOM1000'), false);
  const [time, fx, gold, boom] = [S.simClock, S.ins.EURUSD.price.mid, S.price.mid, S.ins.BOOM1000.t];
  for (let i=0; i<12; i++) E.normalTickFire();
  assert.ok(S.simClock > time && S.ins.BOOM1000.t > boom);
  assert.equal(S.price.mid, gold);
  assert.equal(S.ins.EURUSD.price.mid, fx);
});
