// THE OWNER'S CHART FITS ITSELF (2026-12-20): the user's cTrader video beside ours - swiped back through history or
// pinched, cTrader's price scale keeps fitting the candles on screen, ours froze (a mostly vertical drag or a pinch's
// vertical half made it manual) and the candles slid out of the plot; zoomed all the way out cTrader shows ~300 thin
// bars, ours stopped at ~95. The real gesture and range code is taken from public/index.html and run with the canvas
// and the frame loop stubbed, as in fix-history.test.mjs. In the owner's build (html.lgnew, lgNewOn()) only.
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
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const GESTURES = slice('function chartZoom(k){', '\n') + '\n'
  + slice('function chartEnterManual(){', '/* Scale the price axis about its current centre.')
  + slice('const FUT_PULL = ', '/* the Charts tab: the chart fills the screen')
  + slice('function setupChartCanvas(){', 'function fitCanvas(c, pw){');
const FIT = slice('function chartFitRange(', '\nfunction drawChart(){');

/* the chart canvas (400 x 640 CSS px, its axis strip from x 342), the frame loop under the test's hand */
function chartEnv({ owner = true, dpr = 3, chartInit = {} } = {}) {
  const frames = new Map(); let id = 0;
  const c = { _w: 400, _h: 640, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const chart = { barW: 5, gap: 2, offset: 0, cross: null, drag: null, pinch: null, holdT: 0, vZoom: 1, vCenter: null, vBase: 0,
                  _barsW: 335, _plotH: 600, _lastRange: { hi: 4510, lo: 4490 }, ...chartInit };
  const ctx = {
    chart, document: { getElementById: k => k === 'chartCanvas' ? c : null }, window: { devicePixelRatio: dpr }, Date, Math, performance,
    S: { ui: { chartTF: 'M1' } }, VQ: () => ({ mid: 4500 }), lgNewOn: () => owner,
    pmSetup() {}, chartTabHeight() {}, fitCanvas(cv) { cv._w = 400; }, chartZones() { return () => {}; }, drawChart() {}, chartDraw() {}, _chartRaf: 0, EASE_DT: 34,
    candlesOf: () => ({ length: 5000 }), curSym: () => 'XAUUSD', clamp, V_MIN: 0.18, V_MAX: 14, setTimeout: () => 0, clearTimeout() {},
    requestAnimationFrame: f => { frames.set(++id, f); return id; }, cancelAnimationFrame: n => frames.delete(n),
  };
  vm.createContext(ctx);
  vm.runInContext(GESTURES, ctx);
  ctx.setupChartCanvas();
  const frame = t => { const list = [...frames.values()]; frames.clear(); for (const f of list) f(t); };
  const ev = (pts, timeStamp = 0) => ({ touches: pts.map(([x, y]) => ({ clientX: x, clientY: y })), timeStamp, cancelable: true, preventDefault() {} });
  const drag = (pts) => {                                           // a finger along pts, a frame drawn after each move
    c.ontouchstart(ev([pts[0]]));
    pts.slice(1).forEach((p, i) => { c.ontouchmove(ev([p], 16 * (i + 1))); frame(16 * (i + 1)); });   // (no look-ahead: age 0)
    c.ontouchend(ev([], 16 * pts.length + 200));
  };
  return { ctx, c, chart, frame, ev, drag };
}

test('a finger carries the chart both ways, 1:1: time sideways, price up and down, the scale still under it', () => {
  const { chart, drag } = chartEnv();
  drag([[100, 100], [104, 130], [108, 200]]);
  assert.ok(Math.abs(chart.offset - 8 / 7) < 1e-9, 'the sideways part of it moved the chart in time');
  assert.ok(Math.abs(chart.vCenter - (4500 + 100 * 20 / 600)) < 1e-9, '100 px down of a 600 px plot showing $20: the prices above come into view');
  assert.equal(chart.vZoom, 1); assert.equal(chart.vBase, 10, 'the same $20 on the plot');
  const side = chartEnv();
  side.drag([[100, 100], [140, 100], [240, 100]]);
  assert.equal(side.chart.vCenter, 4500, 'a level drag keeps the prices where they are - and still: no re-fit under the finger');
  assert.ok(Math.abs(side.chart.offset - 20) < 1e-9);
});

test('thrown along the time axis the chart rolls on and the scale goes back to the candles, gliding from what is on screen', () => {
  const { chart, c, ev, frame, ctx } = chartEnv();
  c.ontouchstart(ev([[100, 100]]));
  for (let k = 1; k <= 6; k++) { c.ontouchmove(ev([[100 + k * 20, 100 + k * 3]], 16 * k)); frame(16 * k); }
  assert.ok(chart.vCenter != null, 'manual under the finger');
  const off = chart.offset; chart._lastRange = { hi: 4512, lo: 4492 };
  c.ontouchend(ev([], 100));
  assert.equal(chart.vCenter, null, 'the auto-fit again'); assert.equal(chart.vZoom, 1);
  assert.deepEqual([chart._easeRange.hi, chart._easeRange.lo, chart._easeRange.key], [4512, 4492, 'M1|640'], 'from the range on screen');
  assert.ok(chart.fling, 'it rolls');
  frame(ctx.performance.now() + 300); frame(ctx.performance.now() + 2000);
  assert.ok(chart.offset > off + 40, 'about a second at the finger\'s speed: ' + chart.offset);
  assert.equal(chart.fling, 0, 'and stops');
  // a throw straight up is no throw in time: the price stays where it was put
  const up = chartEnv();
  up.c.ontouchstart(up.ev([[200, 400]]));
  for (let k = 1; k <= 6; k++) { up.c.ontouchmove(up.ev([[200 + k, 400 - k * 25]], 16 * k)); up.frame(16 * k); }
  up.c.ontouchend(up.ev([], 100));
  assert.ok(up.chart.vCenter < 4500, 'still the user\'s own place'); assert.ok(!up.chart.fling);
});

test('let go at rest the chart stays where it was put - unless hardly a candle is left on it', () => {
  const stay = chartEnv({ chartInit: { _bars: [4508, 4492] } });
  stay.drag([[100, 100], [100, 200], [100, 300]]);
  assert.ok(stay.chart.vCenter > 4506, 'moved and left');
  const gone = chartEnv({ chartInit: { _bars: [4508, 4492], _lastRange: { hi: 4530, lo: 4507.9 } } });
  gone.drag([[100, 100], [100, 200], [100, 300]]);
  assert.equal(gone.chart.vCenter, null, 'an empty plot is never left: the scale fits the candles again');
});

test('the newest bar can be pulled in to 19 % of the plot; past it a rubber band that springs back; a throw stops earlier', () => {
  const { chart, c, ev, frame, ctx } = chartEnv(), w = 335 / 7, low = -.81 * w;
  c.ontouchstart(ev([[390 - 60, 300]]));
  c.ontouchmove(ev([[200, 300]], 16)); frame(16);
  c.ontouchmove(ev([[20, 300]], 32)); frame(32);
  assert.ok(chart.offset < low - .5 && chart.offset > low - 40 / 7, 'a little past the limit, ever harder: ' + chart.offset);
  c.ontouchend(ev([], 200));
  const t = ctx.performance.now(); frame(t + 60); frame(t + 400); frame(t + 600);
  assert.ok(Math.abs(chart.offset - low) < 1e-9, 'back at the limit: ' + chart.offset);
  assert.ok(Math.abs(ctx.chartFlingMin() - -.3 * w) < 1e-9, 'a throw into the space ahead stops at 30 %, as measured before');
  // the button that brings it back: it says which way the chart was left
  assert.equal(ctx.chartAway(false), -1, 'moved by hand'); chart.vCenter = null;
  assert.equal(ctx.chartAway(false), -1, 'far ahead'); chart.offset = 0;
  assert.equal(ctx.chartAway(false), 0, 'where it stands by itself'); chart.offset = 30;
  assert.equal(ctx.chartAway(false), 1, 'the newest bar off the screen');
  chart.offset = 0; chart.vCenter = 4500; assert.equal(ctx.chartAway(true), -1);
  ctx.chartGoLatest(); assert.equal(chart.vCenter, null, 'its tap: the scale fits again');
});

test('a pinch scales each axis by its own share of the fingers\' distance, about the point between them', () => {
  // fingers one above the other: the price alone
  const v = chartEnv();
  v.c.ontouchstart(v.ev([[100, 100], [110, 300]])); v.c.ontouchmove(v.ev([[100, 150], [110, 250]], 16));
  assert.equal(v.chart.barW, 5, 'time untouched'); assert.equal(v.chart.vZoom, .5, 'half the distance: twice the prices');
  assert.ok(Math.abs(v.chart.vCenter + 40 * (.5 - 200 / 600) - (4500 + 20 * (.5 - 200 / 600))) < 1e-9, 'the price between the fingers stays between them');
  // side by side: time alone, the scale goes on fitting the candles
  const h = chartEnv({ chartInit: { offset: 100 } }), at = x => -h.chart.offset - (335 - x) / (h.chart.barW + h.chart.gap), was = at(150);
  h.c.ontouchstart(h.ev([[100, 200], [200, 210]])); h.c.ontouchmove(h.ev([[50, 200], [250, 210]], 16));
  assert.ok(Math.abs(h.chart.barW - 10) < 1e-9); assert.equal(h.chart.vCenter, null, 'still the auto-fit');
  assert.ok(Math.abs(at(150) - was) < 1e-9, 'the bar between the fingers stays between them');
  // aslant: both; at the live edge the newest bar stays at the right
  const d = chartEnv();
  d.c.ontouchstart(d.ev([[100, 100], [200, 220]])); d.c.ontouchmove(d.ev([[125, 130], [175, 190]], 16));
  assert.ok(Math.abs(d.chart.barW - 2.5) < 1e-9); assert.ok(Math.abs(d.chart.gap - 1) < 1e-9, 'the gap thins with the bars');
  assert.equal(d.chart.vZoom, .5); assert.equal(d.chart.offset, 0);
  // one finger leaves first: the other carries the chart on
  d.c.ontouchend(d.ev([[125, 130]], 40)); assert.ok(d.chart.drag && !d.chart.drag.active);
  d.c.ontouchmove(d.ev([[160, 130]], 56)); d.frame(56); assert.ok(d.chart.offset > 5);
  d.c.ontouchend(d.ev([], 300));
});

test('a sideways swipe begun on the price labels pans the chart; up / down there still takes the scale', () => {
  const { chart, c, ev, frame } = chartEnv({ chartInit: { offset: 50 } });
  c.ontouchstart(ev([[370, 300]]));                                 // on the labels (the axis strip starts at x 342)
  c.ontouchmove(ev([[362, 301]], 16)); frame(16);
  c.ontouchmove(ev([[330, 302]], 32)); frame(32);
  c.ontouchmove(ev([[290, 303]], 48)); frame(48);
  assert.equal(chart.vZoom, 1, 'the scale is not stretched');
  assert.ok(Math.abs(chart.offset - (50 - 80 / 7)) < 1e-9, 'the chart moved in time with the finger (80 px left: newer bars): ' + chart.offset);
  c.ontouchend(ev([], 300));
  const v = chartEnv();
  v.c.ontouchstart(v.ev([[370, 300]]));
  v.c.ontouchmove(v.ev([[371, 290]], 16));
  v.c.ontouchmove(v.ev([[372, 250]], 32));
  assert.equal(v.chart.vCenter, 4500, 'up the labels: the price scale');
  assert.ok(v.chart.vZoom > 1, 'squeezed');
});

test('the owner\'s axis: a tap leaves the auto-fit, a drag or a pinch begun there scales price only', () => {
  const { chart, c, ev } = chartEnv();
  c.ontouchstart(ev([[380, 200]]));
  c.ontouchend(ev([]));
  assert.equal(chart.vCenter, null, 'a tap on the axis');
  c.ontouchstart(ev([[380, 200]]));
  c.ontouchmove(ev([[380, 202]], 16));
  assert.equal(chart.vCenter, null, 'a 2 px tremble');
  c.ontouchmove(ev([[380, 240]], 32));
  assert.equal(chart.vCenter, 4500, 'the first real move freezes what is on screen');
  c.ontouchmove(ev([[380, 280]], 48));
  assert.ok(Math.abs(chart.vZoom - Math.exp(-40 / 160)) < 1e-9, 'dragged down from where it froze: a wider range');
  c.ontouchend(ev([]));
  const p = chartEnv();
  p.c.ontouchstart(p.ev([[380, 200]]));
  p.c.ontouchstart(p.ev([[380, 200], [370, 320]]));
  p.c.ontouchmove(p.ev([[380, 140], [370, 380]], 16));
  assert.equal(p.chart.barW, 5, 'time untouched');
  assert.equal(p.chart.vCenter, 4500);
  assert.ok(p.chart.vZoom > 1.9, 'fingers spread on the axis: a tighter range');
});

test('the owner\'s minus button and the wheel over the plot zoom time with the scale fitting the candles', () => {
  const { chart, ctx, c } = chartEnv({ chartInit: { vCenter: 4500, vZoom: 2, vBase: 10 } });
  ctx.chartZoom(0.5);
  assert.equal(chart.vCenter, null);
  assert.equal(chart.barW, 2.5); assert.equal(chart.gap, 1);
  for (let i = 0; i < 6; i++) ctx.chartZoom(0.5);
  const unit = chart.barW + chart.gap;
  assert.ok(Math.abs(unit * 3 - 3.05) < 1e-9, 'zoomed all the way out: one CSS px a bar at 3x, ~290 on a 360 px phone, as cTrader');
  assert.ok(Math.abs(chart.gap - 0.4 * chart.barW) < 1e-12);
  assert.equal(Math.min(Math.round(chart.barW * 3), Math.floor(unit * 3) - 1), 2, 'a 2 px body and a 1 px gap');
  ctx.chartZoom(100);
  assert.equal(chart.barW, 64); assert.equal(chart.gap, 2);
  Object.assign(chart, { vCenter: 4500, vZoom: 2, vBase: 10 });
  ctx.chartZoomAt = () => {};
  c.onwheel({ preventDefault() {}, deltaY: 1, clientX: 100, clientY: 100 });
  assert.equal(chart.vCenter, null, 'the wheel over the plot');
  Object.assign(chart, { vCenter: 4500, vZoom: 2, vBase: 10 });
  ctx.chartVZoomAt = () => {};
  c.onwheel({ preventDefault() {}, deltaY: 1, clientX: 380, clientY: 100 });
  assert.equal(chart.vCenter, 4500, 'the wheel over the axis keeps its manual scale');
});

test('the owner\'s thinnest bar is one CSS px, never under 3 bitmap px, and denser than before on any screen', () => {
  for (const dpr of [1, 2, 2.625, 3, 3.5, 4, 4.5]) {
    const e = chartEnv({ dpr });
    e.ctx.chartSetBarW(0.1);
    const pxr = Math.min(dpr, 4), unit = e.chart.barW + e.chart.gap, dev = Math.max(3, Math.round(pxr));
    assert.ok(Math.abs(unit * pxr - (dev + .05)) < 1e-9, `dpr ${dpr}: a whole ${dev} device px a bar (the owner's bitmap capped at 4x)`);
    const body = Math.min(Math.round(e.chart.barW * pxr), Math.floor(unit * pxr) - 1);
    assert.equal(body, dev - 1, `dpr ${dpr}: a ${dev - 1} px body and a 1 px gap, the same for every bar`);
    assert.ok(unit < 1.6 + 2, `dpr ${dpr}: more bars than the old 1.6 + 2`);
    if (dpr === 4) assert.ok(Math.abs(unit * dpr - 4.05) < 1e-9, 'the user\'s 4x phone: 4 device px a bar - a 3 px body, a 1 px gap - as cTrader\'s');
  }
  // the chart's bitmap: up to 4x in the owner's build, 3x for everyone else (and for every other canvas)
  const fit = slice('function fitCanvas(c, pw){', '\n}\n');
  assert.match(fit, /Math\.min\(window\.devicePixelRatio \|\| 1, c\.id === "chartCanvas" && typeof lgNewOn === "function" && lgNewOn\(\) \? CHART_OWN_BMP : 3\)/);
  assert.match(source, /\nconst CHART_OWN_BMP = 4;\n/);
});

test('outside the owner\'s build the chart\'s gestures are as before', () => {
  const v = chartEnv({ owner: false });
  v.drag([[100, 100], [104, 130], [108, 200]]);
  assert.ok(v.chart.vCenter > 4500, 'a mostly vertical drag makes the scale manual and pans it');
  const p = chartEnv({ owner: false });
  p.c.ontouchstart(p.ev([[100, 100], [110, 300]]));
  p.c.ontouchmove(p.ev([[100, 150], [110, 250]], 16));
  assert.equal(p.chart.barW, 5, 'a pinch narrower than 24 px across leaves time alone');
  assert.equal(p.chart.vCenter, 4500);
  assert.equal(p.chart.vZoom, 0.5, 'its vertical half scales price');
  const a = chartEnv({ owner: false });
  a.c.ontouchstart(a.ev([[380, 200]]));
  assert.equal(a.chart.vCenter, 4500, 'a touch on the axis freezes the scale at once');
  const z = chartEnv({ owner: false, chartInit: { vCenter: 4500, vZoom: 2, vBase: 10 } });
  for (let i = 0; i < 8; i++) z.ctx.chartZoom(0.5);
  assert.equal(z.chart.barW, 1.6); assert.equal(z.chart.gap, 2);
  assert.equal(z.chart.vCenter, 4500, 'the buttons keep a manual scale');
});

test('the owner\'s scale fits the candles alone: the live price counts as much as the live bar is on screen', () => {
  const ctx = { clamp, Math };
  vm.createContext(ctx);
  vm.runInContext(FIT, ctx);
  // 20 bars, 5 + 2 px each, the plot 140 px wide: the price far above them all
  const vis = Array.from({ length: 20 }, (_, i) => ({ h: 100 + (i % 5), l: 95 + (i % 5) }));
  const q = { bid: 120, ask: 121 }, fit = (offF, live, own) => [...ctx.chartFitRange(vis, offF, 5, 2, 140, live, own, q)];
  assert.deepEqual(fit(0, 19, false), [121, 95], 'before the owner\'s build: the price is always in it');
  assert.deepEqual(fit(0, -1, false), [121, 95]);
  assert.deepEqual(fit(0, 19, true), [121, 95], 'the live bar on screen: the price too');
  assert.deepEqual(fit(0, -1, true), [104, 95], 'swiped back: the candles alone');
  const [hi] = fit(0.4, 19, true);                                  // the live bar 60 % on screen
  const x0 = 140 - (1 - 0.4) * 7 + 1;                               // its left edge
  const f = (140 - x0) / 5;
  assert.ok(Math.abs(hi - (104 + (121 - 104) * f)) < 1e-9, 'sliding out, the price weighs what is left of it');
  assert.deepEqual([...ctx.chartFitRange([], 0, 5, 2, 140, -1, true, q)], [121, 120], 'no bar: the price');
});
