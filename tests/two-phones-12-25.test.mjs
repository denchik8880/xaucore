// THE HUNT OF 2026-12-25, findings 1, 3, 4, 5 (the user: «исправьте все ошибки»): a phone that only watched heard that its trades were lost; a price alert rang on
// the other phone four times in five, or twice; «Закрыть все» with eighteen positions left fifteen in the other phone's history; EURUSD's and Boom's day began two hours late.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { account, disk, open as open0, playing, clock, sec } from './lib/phones.mjs';
import { launched, section } from './lib/engine.mjs';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
// (the bench leaves the mirror's own poll out: the page's real one is put back, every 1.2 s as xcBecomeFollower sets it)
const POLL = sec('async function xcPollLive(){', '/* Driver side: publish the frame');
const open = (acc, D) => { const d = open0(acc, D); vm.runInContext(POLL + '\nglobalThis.xcPollLive = xcPollLive;', d.ctx); d.ctx.setInterval(() => { if (d.ctx.XC.follower && d.ctx.XC.booted) d.ctx.xcPollLive(); }, 1200); return d; };

test('a phone that only watched is told of no lost trades, put away three seconds after a trade on the other one', async () => {
  const acc = await account(), A = disk(), B = disk(), a = await playing(acc, A), b = open(acc, B); await a.run(100); for (let i = 0; i < 80; i++) { await a.run(100); await b.run(0); }
  const step = async ms => { for (let t = 0; t < ms; t += 100) { await a.run(100); clock.add(-100); await b.run(100); } };
  await step(12000); assert.ok(b.ctx.XC.follower, 'it watches'); assert.equal(b.ctx.S.positions.length, 1); a.close(); await step(3000); assert.deepEqual([b.ctx.S.positions.length, b.ctx.S.history.length], [0, 1], 'the frame has told it');
  assert.equal(b.ctx.S.sync.ok, b.ctx.xcBooksMark ? b.ctx.xcBooksMark(b.ctx.S) : vm.runInContext('xcBooksMark(S)', b.ctx), 'and what a frame brings is what the server knows');
  await b.hide(); await step(1500); const at = 'xc_state_' + acc.uid; B.ls = new Map([[at, b.ctx.localStorage.getItem(at)], [at + '_at', b.ctx.localStorage.getItem(at + '_at')]].filter(e => e[1] != null)); await b.kill(); await a.run(60000); await a.leave(); await a.kill(); clock.add(3600000);
  const c = open(acc, B); await c.run(9000); assert.deepEqual(c.log.toasts.filter(t => /не сохранились/.test(t[1])), []); assert.deepEqual([c.ctx.S.positions.length, c.ctx.S.history.length], [0, 1]); await c.kill();
});

test('«Закрыть все» with many positions, the app killed at once: the other phone has every deal; a frame stays small enough to be a closing page\'s last word', async () => {
  for (const n of [18, 40]) {
    const acc = await account(), A = disk(), B = disk(), a = await playing(acc, A), S = a.ctx.S;
    S.positions = []; for (let i = 0; i < n; i++) S.positions.push({ id: 100 + i, side: 'buy', volume: .1, entry: S.price.mid, openTime: S.simClock }); a.ctx.save(); await a.run(12000);
    const bal = S.account.balance, had = S.history.length; for (const p of S.positions.splice(0)) { S.account.balance += 5; S.history.unshift({ id: p.id, closeTime: S.simClock, volume: .1, entry: 1, exit: 2, reason: 'all', net: 5 }); } a.ctx.save(); await a.run(600); await a.kill(); clock.add(120000);
    const b = open(acc, B); await b.run(9000); const T = b.ctx.S; assert.equal(T.positions.length, 0); assert.equal(T.history.length, had + n, n + ' closed'); assert.equal(new Set(T.history.map(h => h.id)).size, had + n); assert.equal(T.account.balance, bal + 5 * n); await b.kill();
  }
  // the rows of a frame: fifteen, or all since the newest one of the copy the server has - 150 at most, and then under the 50 KB a page that closes may still send
  const c = vm.createContext({ XC: {} }); vm.runInContext(cut('const xcRowKey = ', '\nfunction xcLiveBooks(){') + '\nthis.rows = xcHistRows; this.key = xcRowKey;', c); const row = i => ({ id: 1000 + i, symbol: 'XAUUSD', side: 'sell', volume: 12.34, entry: 4512.34, exit: 4498.76, openTime: 1765432100000 + i, closeTime: 1765432190000 + i, gross: -1234.56, commission: 12.34, swap: -3.21, net: -1250.11, reason: 'Закрыто всё', slippage: .12 });
  const H = Array.from({ length: 400 }, (_, i) => row(400 - i)), bk = { history: H }, len = k => { c.XC._edge = k === undefined ? undefined : { '#1': k }; return c.rows(bk, '1').length; };
  assert.equal(len(undefined), 15); assert.equal(len(c.key(H[0])), 15, 'nothing new'); assert.equal(len(c.key(H[33])), 33); assert.equal(len(c.key(H[320])), 150); assert.equal(len(''), 150, 'that copy had no deals at all'); assert.ok(JSON.stringify(c.rows(bk, '1')).length < 42000, 'with some 7 KB of the rest: ' + JSON.stringify(c.rows(bk, '1')).length);
  assert.match(cut('function xcBarEdge(){', '\n}\n'), /e\["#1"\] = xcRowKey\(S\.history\[0\]\)/); assert.match(html, /if\(keep && opt\.body && opt\.body\.length < 50000\) opt\.keepalive = true;/);
});

test('a price alert rings once on each device: where the market is driven at its first touch, on the watching one when the frame says so', () => {
  const mk = follower => { const said = [], W = { bid: 100, t: 1e6 }, c = vm.createContext({ said, W, L: (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]), pxfmt: x => String(x), GOLD: 'XAUUSD', INS: {}, quoteOf: () => ({ bid: W.bid }), toast: (k, m) => said.push(m), save() {}, Date: { now: () => W.t }, _simBusy: false, XC: { follower }, S: { simClock: 5, ui: { tab: 'chart' }, alerts: [] } });
    vm.runInContext(cut('let _alertRang = [], _alertHeard = null;', 'function remoteSaidFrame(){') + '\n' + cut('function consumePriceAlerts(hit){', '\nfunction simAccount(){') + '\n' + cut('function alertsCheck(){', '\nfunction openAlertNew(){') + '\nthis.F = { check: alertsCheck, frame: alertRangFrame, show: alertRangShow, begin(){ _alertHeard = null; } };', c); return { ...c.F, c, W, said, S: c.S }; };
  const A = mk(false), B = mk(true), al = [{ id: 7, sym: 'XAUUSD', price: 101, up: true }, { id: 8, sym: 'XAUUSD', price: 90, up: false }], copy = () => JSON.parse(JSON.stringify(A.S.alerts)); A.S.alerts = al.map(a => ({ ...a })); B.S.alerts = copy(); const old = copy();
  B.show(A.frame()); assert.deepEqual(B.said, []);
  // a touch that is gone by the next frame: the watching one never saw the quote
  A.W.bid = 101.2; A.check(); A.W.bid = 100.4; A.check(); assert.equal(A.said.length, 1); B.W.bid = 100.4; B.show(JSON.parse(JSON.stringify(A.frame()))); assert.deepEqual(B.said, ['🔔 XAUUSD достиг 101']); assert.deepEqual(B.S.alerts.map(a => a.id), [8], 'off its list with it');
  // the next beats say the same again, and a copy made before the ring brings the alert back: nothing more
  for (let i = 0; i < 5; i++) B.show(A.frame()); B.S.alerts = old; B.W.bid = 101.5; B.show(A.frame()); assert.equal(B.said.length, 1); assert.deepEqual(B.S.alerts.map(a => a.id), [8]);
  A.W.t += 46000; assert.deepEqual([...A.frame()], [], 'said for 45 seconds'); A.W.bid = 89; A.check(); B.show(A.frame()); assert.equal(B.said.length, 2);
  // one that opens now: what rang before is no news, only off its list; the next one is
  const C = mk(true); C.S.alerts = al.map(a => ({ ...a })); C.show(A.frame()); assert.deepEqual(C.said, []); assert.deepEqual(C.S.alerts.map(a => a.id), [7]); A.S.alerts = [{ id: 9, sym: 'XAUUSD', price: 88, up: false }]; A.W.bid = 87; A.check(); C.show(A.frame()); assert.equal(C.said.length, 1);
  // the page: by a driving device from before this a mirror still looks for itself; one that takes the market over does not ring them once more
  assert.match(html, /\n  if\(XC\.follower && !XC\._drvRings\) alertsCheck\(\);/); assert.match(cut('async function xcPollLive(){', '\n/* Driver side'), /XC\._drvRings = Array\.isArray\(m\.live\.rang\);/); assert.match(cut('async function xcPollLive(){', '\n/* Driver side'), /if\(m\.live && typeof alertRangShow === "function"\) alertRangShow\(m\.live\.rang\);\n    \/\/ 2026-12-15 \(ui-4\)/, 'after the whole copy as well');
  assert.match(cut('function xcFold(r){', '\n}\n'), /xcApplyLive\(L, !whole\);\n  if\(typeof alertRangShow === "function"\) alertRangShow\(L\.rang, true\);/); assert.match(cut('function xcLiveFrame(){', '\n}\n'), /\n    rang: typeof alertRangFrame === "function" \? alertRangFrame\(\) : \[\],/);
});

test('the trading day of EURUSD and Boom begins with gold\'s, at New York\'s 17:00: open, high and low since then, whatever their D1 candle says', () => {
  const E = launched({ seed: 4, crowd: false, real: true }), { S } = E, ev = E.ev; ev(section('function dayStatsOf(sym){', '// an instrument').replace('function dayStatsOf', 'globalThis.dayStatsOf = function dayStatsOf')); E.play(3600000 * 20);
  const syms = ['EURUSD', 'BOOM1000'], eps = { EURUSD: .0012, BOOM1000: 60 }, run = {}; let seq = S.daySeq, days = 0; const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, m + ': ' + a + ' ~ ' + b);
  while (days < 5) { E.play(60000); const now = s => ev('quoteOf')(s).mid;
    if (S.daySeq !== seq) { seq = S.daySeq; days++; for (const s of syms) { const D = ev('dayStatsOf')(s), m = now(s); near(D.open, m, eps[s] * 2, s + ' opens with day ' + seq); run[s] = { h: m, l: m, o: D.open }; } continue; }
    if (days) for (const s of syms) { const r = run[s], m = now(s); r.h = Math.max(r.h, m); r.l = Math.min(r.l, m); if (S.simClock % 1800000 < 60000) { const D = ev('dayStatsOf')(s); assert.equal(D.open, r.o, s + ': one open all day long'); near(D.high, r.h, eps[s] * 2, s + ' high'); near(D.low, r.l, eps[s] * 2, s + ' low'); assert.ok(D.high >= r.h - eps[s] * .1 && D.low <= r.l + eps[s] * .1, s + ' holds what was seen'); } } }
  const at = S.day.at; S.day.at = undefined; const d1 = ev('candlesOf')('EURUSD', 'D1').at(-1); assert.deepEqual({ ...ev('dayStatsOf')('EURUSD') }, { open: d1.o, high: d1.h, low: d1.l }, 'a day from an older version: the D1 candle as before'); S.day.at = at;
});
