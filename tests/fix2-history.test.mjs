// FIX PASS 2 2026-12-15 (the chart's history, the screen's loop, the jump / the month's end): regression tests for the
// audit's history ids (history-1 … history-5, ui-3 = history-3) and the history parts of sync-2 / sync-4. The real code is
// taken from public/index.html and run with its screen, network and storage stubbed, as in fix-history.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function slice(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const HISTORY = slice('const HIST_CH =', '/* ---------------- candles');
const TJ = slice('let _tj = null;', 'function tjSummary(');
const GEN = slice('async function simGenerate(onProgress){', '/* «ПЕРЕМОТКА ВРЕМЕНИ»');
const UIFRAME = slice('function uiFrame(){', 'function restartLoop(){');
const turn = () => new Promise(r => setImmediate(r));
const turns = async (n = 12) => { for (let i = 0; i < n; i++) await turn(); };
const DAY = 86400000;

/* ---------- the history client: a fake IndexedDB (as fix-history.test.mjs), the network stubbed ---------- */
function fakeIDB() {
  const rows = new Map(), deleted = [];
  let scans = 0;
  const later = f => setImmediate(f);
  const sorted = () => [...rows.keys()].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const db = {
    transaction() {
      const tx = { oncomplete: null, onerror: null, onabort: null, error: null, n: 0 };
      const op = run => { tx.n++; later(() => { try { run(); } finally { if (--tx.n === 0) later(() => { if (tx.n === 0 && tx.oncomplete) tx.oncomplete(); }); } }); };
      const req = fn => { const q = { onsuccess: null, onerror: null }; op(() => { q.result = fn(); q.onsuccess && q.onsuccess(); }); return q; };
      tx.objectStore = () => ({
        get: k => req(() => rows.get(k)),
        put: (v, k) => req(() => { rows.set(k, JSON.parse(JSON.stringify(v))); }),
        openCursor(range) {
          scans++;
          const q = { onsuccess: null, onerror: null };
          const step = (from, incl) => op(() => {
            const k = sorted().find(k => k >= range.lower && k <= range.upper && (from == null || (incl ? k >= from : k > from)));
            q.result = k === undefined ? null : {
              key: k, value: rows.get(k),
              continue(to) { if (to != null && !(to > k)) throw new Error('DataError'); step(to != null ? to : k, to != null); },
              delete() { rows.delete(k); deleted.push(k); },
            };
            q.onsuccess && q.onsuccess();
          });
          step(null);
          return q;
        },
      });
      return tx;
    },
  };
  return { rows, deleted, scans: () => scans, indexedDB: { open() { const q = {}; later(() => { q.result = db; q.onsuccess(); }); return q; } }, IDBKeyRange: { bound: (lower, upper) => ({ lower, upper }) } };
}
const G = Date.UTC(2026, 11, 1).toString(36) + 'd4e5f6', G_OLD = Date.UTC(2026, 10, 1).toString(36) + 'a1b2c3';
const A = 'xc_state_A|';
const CHUNK = '{"v":1,"s":60,"t":0,"p":0,"b":[]}';
function historyCtx({ idb = fakeIDB(), api, extra = {} } = {}) {
  const timers = [], puts = [], toasts = [];
  const ctx = {
    S: { hist: { gen: G, k: {}, lo: {}, shift: 0 }, symbol: { digits: 2 }, ui: { chartTF: 'M1' } }, LS_KEY: 'xc_state_A',
    XC: { token: 'A', follower: false, sid: 'phone', _session: 0 }, location: { hostname: 'xaucore.test' }, GOLD: 'XAUUSD', INS: {},
    Math, JSON, String, Number, Promise, parseInt, isFinite, NaN, console,
    xcSession: () => ({ token: ctx.XC.token, generation: ctx.XC._session, key: ctx.LS_KEY }),
    xcSessionCurrent: s => s.token === ctx.XC.token && s.generation === ctx.XC._session,
    xcApi: async (method, path, body) => { puts.push(body); if (api) return api(body, puts.length); return { ok: true }; },
    toast: (kind, msg) => toasts.push(msg), L: m => m, chartDraw() {}, curSym: () => 'XAUUSD',
    roundTo: (v, d) => Math.round(v * 10 ** d) / 10 ** d, TF: { M1: 60, D1: 86400 },
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    indexedDB: idb && idb.indexedDB, IDBKeyRange: idb && idb.IDBKeyRange, ...extra,
  };
  if (!idb) delete ctx.indexedDB;
  vm.createContext(ctx);
  vm.runInContext(HISTORY, ctx);
  return { ctx, idb, timers, puts, toasts };
}
const fail = status => { const e = new Error('HTTP ' + status); e.status = status; throw e; };
const retries = timers => timers.filter(t => t.ms === 60000);
const chunksOf = body => body.chunks ? Array.from(body.chunks, c => c.tf + ':' + c.k) : [body.tf + ':' + body.k];

/* ---------- history-1 ---------- */
test('history-1: a chunk whose upload failed while this device led is sent once it leads again, not dropped as a mirror', async () => {
  let offline = true;
  const { ctx, idb, timers, puts } = historyCtx({ api: () => offline ? fail(0) : { ok: true } });
  ctx.histStore(G, 'M1', 5, CHUNK);
  await turns();
  assert.equal(puts.length, 1, 'tried once');
  assert.equal(retries(timers).length, 1, 'the failed upload arms the retry');
  assert.equal(idb.rows.get(A + G + '|M1|5').up, 0);
  // the user moves to the PC: this device mirrors when the retry fires
  ctx.XC.follower = true; offline = false;
  await retries(timers)[0].f();
  await turns();
  assert.equal(puts.length, 1, 'a mirror sends nothing');
  assert.equal(retries(timers).length, 2, '… but keeps the retry for when it leads again');
  await retries(timers)[1].f();                                      // still a mirror a minute later: kept again
  await turns();
  assert.equal(retries(timers).length, 3);
  // it leads again (xcTakeOver / a boot claim call histFlush)
  ctx.XC.follower = false;
  await ctx.histFlush();
  await turns();
  assert.equal(puts.length, 2);
  assert.deepEqual(chunksOf(puts[1]), ['M1:5'], 'the hole is filled');
  assert.equal(idb.rows.get(A + G + '|M1|5').up, 1, 'and marked sent');
});

test('history-1: a device that turned mirror between keeping a chunk and sending it, or between two batches, keeps the retry', async () => {
  const one = historyCtx();
  one.ctx.histStore(G, 'M1', 7, CHUNK);
  one.ctx.XC.follower = true;                                        // before the IndexedDB write has landed
  await turns();
  assert.equal(one.puts.length, 0);
  assert.equal(retries(one.timers).length, 1, 'the retry is armed');
  const many = historyCtx({ api: (body, n) => { if (n === 1) many.ctx.XC.follower = true; return { ok: true }; } });
  const list = Array.from({ length: 60 }, (_, i) => ['M1', i, CHUNK]);
  many.ctx.histStoreMany(G, list);
  await turns(100);
  assert.equal(many.puts.length, 1, 'the second batch is not sent by a mirror');
  assert.equal(retries(many.timers).length, 1, 'its retry is kept');
  assert.equal([...many.idb.rows.values()].filter(v => v.up === 0).length, 12, 'the 12 unsent chunks wait in IndexedDB');
});

/* ---------- history-2 ---------- */
test('history-2: a 507 is final - the refused chunks are marked, never re-sent or scanned for every minute, and the user is told once', async () => {
  const { ctx, idb, timers, puts, toasts } = historyCtx({ api: () => fail(507) });
  for (let k = 0; k < 3; k++) idb.rows.set(A + G + '|M1|' + k, { data: CHUNK, up: 0 });
  await ctx.histFlush();
  await turns();
  assert.equal(puts.length, 1, 'one batch sent');
  assert.equal(retries(timers).length, 0, 'no 60 s retry for a final answer');
  assert.deepEqual([0, 1, 2].map(k => idb.rows.get(A + G + '|M1|' + k).up), [2, 2, 2], 'the refused chunks are marked');
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0], 'История графика больше не сохраняется на сервере — только на этом устройстве');
  // later in the session: a new cut is kept on this device only, and a flush neither scans nor sends
  ctx.histStore(G, 'M1', 3, CHUNK);
  await turns();
  const scans = idb.scans();
  await ctx.histFlush();
  await turns();
  assert.equal(puts.length, 1, 'nothing more goes up for this market');
  assert.equal(idb.scans(), scans, 'and its rows are not scanned');
  assert.equal(retries(timers).length, 0);
  assert.equal(toasts.length, 1, 'told once');
  assert.equal(idb.rows.get(A + G + '|M1|3').up, 0, 'the new chunk is kept here');
  assert.deepEqual(Array.from(await ctx.histIdbUnsent(G), r => r[1]), [3], 'a marked chunk is not «unsent» any more');
});

test('history-2: 413 and 400 are final too; a 5xx or no network is still retried', async () => {
  for (const status of [413, 400]) {
    const { ctx, idb, timers, toasts } = historyCtx({ api: () => fail(status) });
    ctx.histStore(G, 'M1', 1, CHUNK);
    await turns();
    assert.equal(retries(timers).length, 0, status + ' is not retried');
    assert.equal(idb.rows.get(A + G + '|M1|1').up, 2);
    assert.equal(toasts.length, 1);
  }
  for (const status of [503, 0, 409]) {
    const { ctx, idb, timers, toasts } = historyCtx({ api: () => fail(status) });
    ctx.histStore(G, 'M1', 1, CHUNK);
    await turns();
    assert.equal(retries(timers).length, 1, status + ' is retried');
    assert.equal(idb.rows.get(A + G + '|M1|1').up, 0);
    assert.equal(toasts.length, 0);
  }
});

/* ---------- history-5 ---------- */
test('history-5: a failed history request waits before the next try, longer each time, and a chunk that comes resets it', async () => {
  const { ctx, timers } = historyCtx({ idb: null });
  const bars = Array.from({ length: 3 }, (_, i) => ({ t: 6000 + i * 60, o: 4000, h: 4001, l: 3999, c: 4000, v: 1 }));
  const good = ctx.histEncode(bars, 60, 0, 2);
  let answer = 'fail', asked = 0;
  ctx.histFetch = async () => { asked++; if (answer === 'fail') throw Object.assign(new Error('Ошибка сервера'), { status: 503 }); return answer === 'miss' ? null : good; };
  ctx.S.hist = { gen: G, k: { M1: 6 }, lo: {}, shift: 0 }; ctx.S.candles = { M1: [] };
  const holds = () => timers.filter(t => t.ms !== 15000).map(t => t.ms);
  for (let i = 0; i < 60; i++) { ctx.histMore('M1'); await turn(); }   // a chart parked at its oldest bar: a draw a frame
  assert.equal(asked, 1, 'one request in 60 draws while the server fails');
  assert.deepEqual(holds(), [2000]);
  const release = () => { const t = timers.filter(t => t.ms !== 15000).at(-1); t.f(); };
  release(); ctx.histMore('M1'); await turns(4);
  release(); ctx.histMore('M1'); await turns(4);
  assert.equal(asked, 3);
  assert.deepEqual(holds(), [2000, 4000, 8000], 'twice as long each time');
  for (let i = 0; i < 6; i++) { release(); ctx.histMore('M1'); await turns(4); }
  assert.equal(holds().at(-1), 60000, 'a minute at most');
  answer = 'ok'; release(); ctx.histMore('M1'); await turns(4);
  assert.equal(ctx.chartData('M1').length, 3, 'the chunk is read once the server answers');
  answer = 'miss'; ctx.histMore('M1'); await turns(4);
  assert.equal(holds().at(-1), 2000, 'a success puts the wait back to 2 s (a missing chunk waits the same way)');
});

/* ---------- sync-2 ---------- */
test('sync-2: histDropUnsent drops only this account\'s unsent chunks of the market, and stops any of them on its way up', async () => {
  const { ctx, idb, puts } = historyCtx();
  const keep = [[A + G + '|M1|4', 1], [A + G + '|M1|9', 2], [A + G_OLD + '|M1|5', 0], ['xc_state_B|' + G + '|M1|5', 0]];
  for (const [k, up] of [...keep, [A + G + '|M1|5', 0], [A + G + '|EURUSD.H4|-2', 0]]) idb.rows.set(k, { data: CHUNK, up });
  ctx.XC.follower = true;                                            // (nothing sent meanwhile: the market is the server's)
  const p = ctx.histDropUnsent();
  assert.equal(typeof p.then, 'function', 'a promise');
  assert.equal(await p, 2);
  assert.deepEqual(idb.deleted.sort(), [A + G + '|EURUSD.H4|-2', A + G + '|M1|5'].sort());
  for (const [k] of keep) assert.ok(idb.rows.has(k), k + ' kept');
  // a chunk of the lost market still being kept when the server's copy came: kept, then dropped, never sent
  ctx.XC.follower = false;
  ctx.histStore(G, 'M1', 6, CHUNK);
  await ctx.histDropUnsent();
  await turns();
  assert.equal(puts.length, 0, 'not sent');
  assert.ok(!idb.rows.has(A + G + '|M1|6'), 'not kept to be sent later');
  await ctx.histFlush(); await turns();
  assert.equal(puts.length, 0, 'the next flush has nothing of it');
  // the adopted market's own next cut goes up as before
  ctx.histStore(G, 'M1', 6, CHUNK);
  await turns();
  assert.equal(puts.length, 1);
  assert.equal(idb.rows.get(A + G + '|M1|6').up, 1);
  // without IndexedDB: resolves, nothing thrown
  const none = historyCtx({ idb: null });
  assert.equal(await none.ctx.histDropUnsent(), 0);
});

test('sync-2: a flush already sending the lost market\'s chunks stops at the next batch once they are dropped', async () => {
  let ctxRef = null;
  const { ctx, idb, puts } = historyCtx({ api: (body, n) => { if (n === 1) ctxRef.histDropUnsent(); return { ok: true }; } });
  ctxRef = ctx;
  for (let k = 0; k < 60; k++) idb.rows.set(A + G + '|M1|' + k, { data: CHUNK, up: 0 });
  await ctx.histFlush();
  await turns(300);
  assert.equal(puts.length, 1, 'the batch already on its way went; nothing after it');
  assert.equal(idb.rows.size, 0, 'none of them kept as sent, none left to send');
});

/* ---------- history-3 / ui-3 ---------- */
function frameCtx() {
  let renders = 0;
  const ctx = {
    S: { positions: [{ id: 7 }, { id: 8 }], pendings: [{ id: 3 }], history: [], ui: { tab: 'positions' }, _needRender: false },
    modalEl: null, performance, document: { activeElement: null }, console,
    tradingLocked: () => false, render: () => { renders++; }, updateLive() {},
  };
  vm.createContext(ctx);
  vm.runInContext('let _uiRaf = 0, _uiLast = 0, _lgOpenUntil = 0, _lastCounts = "";\n' + UIFRAME, ctx);
  return { ctx, renders: () => renders };
}
test('history-3: a position closed or an order filled while a sheet is open is drawn once the sheet closes', () => {
  const { ctx, renders } = frameCtx();
  ctx.uiFrame();
  assert.equal(renders(), 1, 'the table drawn');
  ctx.uiFrame();
  assert.equal(renders(), 1);
  ctx.modalEl = {};                                                  // the position's sheet, the ticket, the menu …
  ctx.S.positions = [{ id: 8 }]; ctx.S.history = [{ id: 7 }];        // … while #7 hits its TP
  ctx.uiFrame(); ctx.uiFrame();
  assert.equal(renders(), 1, 'nothing drawn under the sheet');
  ctx.modalEl = null;                                                // ✕ / «Назад»
  ctx.uiFrame();
  assert.equal(renders(), 2, 'the table without #7, at once');
  ctx.uiFrame();
  assert.equal(renders(), 2, 'once');
  // on «Ордера»: a pending order filled under a sheet
  ctx.S.ui.tab = 'orders';
  ctx.modalEl = {};
  ctx.S.pendings = []; ctx.S.positions = [{ id: 8 }, { id: 9 }];
  ctx.uiFrame();
  ctx.modalEl = null;
  ctx.uiFrame();
  assert.equal(renders(), 3);
  // a tab without the tables: the change is taken without a render, and nothing is drawn later for it
  ctx.S.ui.tab = 'charts';
  ctx.modalEl = {}; ctx.S.positions = []; ctx.uiFrame();
  ctx.modalEl = null; ctx.uiFrame(); ctx.uiFrame();
  ctx.S.ui.tab = 'positions'; ctx.uiFrame();
  assert.equal(renders(), 3);
});

/* ---------- history-4 + sync-4: the jump's end ---------- */
function tjCtx({ hidden = false, signOut = false } = {}) {
  const log = [];
  const ctx = {
    S: { simClock: Date.UTC(2026, 11, 2, 14, 37) }, XC: { token: 'A', booted: true, follower: false }, _simBusy: null, _loopRunning: true,
    JUMP_MAX_DAYS: 31, DAY_MS: DAY, Date, Math, String,
    dayStart: t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }, pad2: n => String(n).padStart(2, '0'),
    document: { hidden, getElementById: () => null }, fmtYMD: () => '', fmtHM: () => '', fmtDur: () => '', L: m => m,
    stopLoop: () => { log.push('stop'); ctx._loopRunning = false; }, startLoop: () => log.push('start'), loopShouldRun: () => !hidden,
    simJump: async (target, onProgress, job) => {
      if (signOut) { ctx.XC.token = null; ctx.XC.booted = false; }      // xcSessionLost while it played
      if (hidden) job.cancel = true;                                    // the visibility handler stops it
      ctx.S.simClock = target;
      return { from: 0, to: target, failed: false };
    },
    xcPushState: () => log.push('push'), xcReleaseAfterPush: () => log.push('release'), render: () => log.push('render'),
    tjSummary: (r, stopped) => log.push('summary' + (stopped ? ':stopped' : '')), closeModal() {}, xcPollLive() {},
  };
  vm.createContext(ctx);
  vm.runInContext(TJ + '\nfunction tjTest(t){ _tj = {}; tjPick(t); return tjRun(); }', ctx);
  return { ctx, log, run: () => ctx.tjTest(ctx.S.simClock + 2 * DAY) };
}
test('history-4: a jump that ends with the tab hidden hands the lease back after its push; a visible one keeps it', async () => {
  const h = tjCtx({ hidden: true });
  await h.run();
  assert.deepEqual(h.log, ['stop', 'push', 'release', 'render', 'summary:stopped'], 'the release follows the push');
  const v = tjCtx();
  await v.run();
  assert.deepEqual(v.log, ['stop', 'start', 'push', 'render', 'summary']);
  const m = tjCtx({ hidden: true }); m.ctx.XC.follower = true;           // (a mirror has no lease to give back)
  m.ctx.simJump = async () => null;
  await m.run();
  assert.ok(!m.log.includes('release'));
});
test('sync-4: a jump whose sign-in went while it played draws nothing over the sign-in, starts and pushes nothing', async () => {
  const t = tjCtx({ signOut: true });
  await t.run();
  assert.deepEqual(t.log, ['stop'], 'no render, no summary, no loop, no push');
});

/* ---------- history-4 + sync-4: the new account's month ---------- */
function genCtx({ hidden = false, signOut = false } = {}) {
  const log = [];
  const ctx = {
    S: { simClock: 1000, genTo: 5000 }, XC: { token: 'A', booted: true, follower: false }, _simBusy: null, Error,
    document: { hidden },
    simRun: async (until, job) => { if (signOut) { ctx.XC.token = null; ctx.XC.booted = false; } ctx.S.simClock = until; },
    anchorClockToReal: () => log.push('anchor'), saveNow: () => log.push('save'),
    xcPushState: () => log.push('push'), xcReleaseAfterPush: () => log.push('release'),
  };
  vm.createContext(ctx);
  vm.runInContext(GEN, ctx);
  return { ctx, log };
}
test('history-4: a month that finishes in a hidden tab hands the lease back after its push', async () => {
  const h = genCtx({ hidden: true });
  assert.equal(await h.ctx.simGenerate(), true);
  assert.deepEqual(h.log, ['anchor', 'save', 'push', 'release']);
  assert.equal(h.ctx._simBusy, null);
  const v = genCtx();
  assert.equal(await v.ctx.simGenerate(), true);
  assert.deepEqual(v.log, ['anchor', 'save', 'push'], 'a visible tab goes on driving');
});
test('sync-4: a month whose sign-in went while it played is not opened: nothing rendered, pushed or started', async () => {
  const g = genCtx({ signOut: true });
  assert.equal(await g.ctx.simGenerate(), undefined, 'bootMarket\'s done() (render + the loop) does not run');
  assert.deepEqual(g.log, []);
  assert.equal(g.ctx.S.genTo, 5000, 'the month is finished at the next sign-in');
  assert.equal(g.ctx.S._needRender, undefined);
  assert.equal(g.ctx._simBusy, null);
});

/* ---------- review fixes (2026-12-15) ---------- */
test('review: a market that lost drops only the chunks the account does not count; the ones below stay and are sent', async () => {
  const { ctx, idb } = historyCtx();
  for (const k of ['M1|3', 'M1|5', 'M1|7', 'EURUSD.H4|1', 'EURUSD.H4|-2', 'BOOM1000.D1|0']) idb.rows.set(A + G + '|' + k, { data: CHUNK, up: 0 });
  ctx.XC.follower = true;
  assert.equal(await ctx.histDropUnsent(G, { M1: 5, 'EURUSD.H4': 0 }), 4);
  assert.deepEqual(idb.deleted.sort(), [A + G + '|BOOM1000.D1|0', A + G + '|EURUSD.H4|1', A + G + '|M1|5', A + G + '|M1|7'].sort());
  assert.ok(idb.rows.has(A + G + '|M1|3'), 'a chunk the account counts, only here: kept');
  assert.ok(idb.rows.has(A + G + '|EURUSD.H4|-2'), 'a month filled in before: kept');
});

test('review: a copy from this device\'s cache the server has not taken yet sends no chunk before its verdict', async () => {
  const { ctx, idb, timers, puts } = historyCtx();
  ctx.XC._base = 4;
  ctx.histStore(G, 'M1', 6, CHUNK);
  await turns();
  assert.equal(puts.length, 0, 'held back');
  assert.equal(idb.rows.get(A + G + '|M1|6').up, 0, 'kept to be sent');
  assert.ok(retries(timers).length >= 1, 'the retry is armed');
  ctx.XC._base = null;                                               // the based PUT was taken
  await ctx.histFlush(); await turns();
  assert.deepEqual(chunksOf(puts[0]), ['M1:6']);
});

test('review: a final answer for chunks dropped meanwhile writes none of them back', async () => {
  const ref = {};
  const { ctx, idb, toasts } = historyCtx({ api: () => { ref.ctx.histDropUnsent(); fail(507); } });
  ref.ctx = ctx;
  for (let k = 0; k < 2; k++) idb.rows.set(A + G + '|M1|' + k, { data: CHUNK, up: 0 });
  await ctx.histFlush();
  await turns(); await turns();
  assert.ok(!idb.rows.has(A + G + '|M1|0') && !idb.rows.has(A + G + '|M1|1'), 'not back as up:2');
  assert.equal(toasts.length, 0, 'no «no longer saved» for a market that was dropped');
});
