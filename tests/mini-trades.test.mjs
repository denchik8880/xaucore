// THE OPEN TRADES ON THE SMALL CHART (user 2026-12-23, the original's screenshots: «в том окошке показывается где сделка
// открыта»): a filled pill with the lots 8 px from the edge, a dash-dot line through the bar it was opened in, its price on the
// scale over the Bid / Ask tags; ТП / СЛ and the orders with it - the big chart's own levels, by the same builder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const T0 = Date.UTC(2027, 0, 5, 10) / 1000;

function env(book, { tools = true, tf = 'M1' } = {}) {
  const out = { tags: [], paint: null, order: [] };
  const g2d = new Proxy({}, { get: (o, k) => k === 'measureText' ? s => ({ width: String(s).length * 7 }) : (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const box = { textContent: ' м1 ', offsetLeft: 12, offsetTop: 12, offsetWidth: 78, offsetHeight: 34 };
  const canvas = { _w: 392, _h: 250, width: 1176, height: 750, getContext: () => g2d, parentElement: { querySelector: () => tools ? box : null } };
  // 50 minutes between 4490 and 4510, the price 4500
  const bars = Array.from({ length: 50 }, (_, i) => ({ t: T0 + i * 60, o: 4495 + i % 10, h: i === 5 ? 4510 : 4505, l: i === 30 ? 4490 : 4494, c: 4496 + i % 9, v: 5 }));
  const c = { Math, Date, Object, Map, document: { getElementById: k => k === 'miniCanvas' ? canvas : null }, S: { ui: { miniTF: tf, miniBars: 50 }, simClock: (T0 + 3000) * 1000 },
    themeColors: () => ({ up: 'G', down: 'R', tagBg: 'W', card: 'W', ink: 'K' }), VQ: () => ({ ask: 4500.2, bid: 4500 }), VS: () => ({ name: 'XAUUSD' }), B: () => book, vcx: v => v.toFixed(2), fmt: (v, d) => v.toFixed(d), L: s => s, LANG: 'ru',
    niceStep: () => 5, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), DAYS_L: { ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] }, MON_L: { ru: ['Янв'] }, pad2: n => String(n).padStart(2, '0'),
    fitCanvas() {}, bidCandles: v => v, candlesOf: () => bars, curSym: () => 'XAUUSD', perSec: () => 60, perEven: () => true, barsMore() {},
    axisTag: (g, x, y, w, h, text, col) => { out.tags.push([text, col, y]); out.order.push('tag ' + text); }, chartPill() {} };
  vm.createContext(c);
  vm.runInContext(sec('function chartPillWidth(ctx, fs, text, icon){', '\n}\n') + '\n}\n' + sec('const _tagFs = new Map()', '\n') + '\n' + sec('function textWidth(ctx, font, text){', '\n}\n') + '\n}\n' + sec('function spreadYs(items, gap, top, bot){', '\n}\n') + '\n}\n'
    + sec('function tradeMarks(inView, y, dotX){', '/* …and their lines, dots and pills.') + sec('function drawMini(){', '\n/* =====') + '\nthis.drawMini = drawMini; this.tradeMarks = tradeMarks;', c);
  c.tradeMarksPaint = (g, marks, geo) => { out.paint = { marks, geo }; out.order.push('paint'); };
  c.drawMini();
  return { c, out, bars, canvas };
}
const buy = (o = {}) => ({ id: 1, symbol: 'XAUUSD', side: 'buy', volume: .01, entry: 4497, openTime: (T0 + 20 * 60 + 30) * 1000, ...o });

test('an open trade stands on the small chart: its pill, its line through the bar it was opened in, its price over the Bid', () => {
  const { out, bars } = env({ positions: [buy()], pendings: [] }), m = out.paint.marks;
  assert.equal(m.length, 1); assert.equal(m[0].text, '0.01 Лоты'); assert.equal(m[0].icon, 'up'); assert.equal(m[0].filled, true); assert.equal(m[0].dash, 'dashdot'); assert.equal(m[0].col, 'G');
  assert.equal(m[0].px, 8, '8 px from the edge, as the original\'s'); assert.equal(m[0].a, 1);
  const unit = 328 * .86 / 50; assert.ok(Math.abs(m[0].dotX - (328 * .86 - (50 - 20) * unit + unit / 2)) < 1e-6, 'the dot on the 21st bar: ' + m[0].dotX); void bars;
  assert.deepEqual(out.order, ['tag 4500.20', 'tag 4500.00', 'paint', 'tag 4497.00'], 'its price lies over the Bid / Ask tags');
  assert.ok(m[0].ly > out.tags[1][2], 'under the price it is worth less than');
});

test('level with the chart\'s own buttons the pill stands beside them; a level off the chart is not drawn at its edge', () => {
  const near = env({ positions: [buy({ entry: 4508 })], pendings: [] }).out.paint.marks[0]; assert.ok(near.px > 95, 'past ⛶ and «м1»: ' + near.px);
  const free = env({ positions: [buy({ entry: 4508 })], pendings: [] }, { tools: false }).out.paint.marks[0]; assert.equal(free.px, 8);
  assert.equal(env({ positions: [buy({ entry: 4600 })], pendings: [] }).out.paint, null, 'an entry far above: nothing'); assert.equal(env({ positions: [buy({ symbol: 'EURUSD', entry: 4497 })], pendings: [] }).out.paint, null, 'another instrument\'s');
  assert.equal(env({ positions: [], pendings: [] }).out.paint, null); assert.equal(env({ positions: [buy({ openTime: (T0 - 600) * 1000 })], pendings: [] }).out.paint.marks[0].dotX, null, 'opened before the first bar: a line with no dot');
});

test('ТП, СЛ and the orders come with it, a sale in the sale\'s colour; both charts draw the levels of one builder', () => {
  const { out } = env({ positions: [buy({ side: 'sell', volume: .1, entry: 4498, tp: 4494, sl: 4503, tp1: { price: 4496 } })], pendings: [{ id: 9, symbol: 'XAUUSD', type: 'buy limit', volume: .05, price: 4492 }] }), m = out.paint.marks;
  assert.deepEqual([...m].map(x => [x.text, x.dash, x.filled, x.col]).sort(), [['0.05 Лоты', 'dashdot', false, 'G'], ['0.10 Лоты', 'dashdot', true, 'R'], ['СЛ', 'dash', false, 'R'], ['ТП1', 'dash', false, 'R'], ['ТП2', 'dash', false, 'R']].sort());
  const g = m.find(x => x.text === '0.10 Лоты').grp; assert.equal(g.length, 4); assert.equal(new Set(g.map(x => x.px)).size, 1, 'one column'); const ys = g.map(x => x.y).sort((a, b) => a - b); for (let k = 1; k < 4; k++) assert.ok(ys[k] - ys[k - 1] >= 19, 'spread apart');
  assert.equal((html.match(/\btradeMarks\(/g) || []).length, 3, 'its definition, the big chart and the small one'); assert.equal((html.match(/\btradeMarksPaint\(/g) || []).length, 3);
});
