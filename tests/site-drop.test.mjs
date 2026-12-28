// THE DROP OF THE LIBRARY'S SITE, duskyr.com/glass (the user, 2026-12-17: «сделайте … с этого сайта как бы у нас было 1 в 1»; 2026-12-28: «верни ту каплю которая была на сайте, пускай она остаётся», «совсем не похожая
// как на сайте, снова все там пересмотрите из сайта и сделайте как там»). From 25 to 28 December it was made after films of an iPhone; none of that may come back by itself. How the graphics card draws it: tests/drop-card.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const lib = fs.readFileSync(new URL('../public/vendor/liquid-glass/liquid-glass.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const part = (a, b) => { const i = lib.indexOf(a), j = lib.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return lib.slice(i, j); };
const fn = name => cut(`function ${name}(`, '\n}\n') + '\n}\n';
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} ~ ${b}`);

test('at our defaults the drop has the library\'s own settings, and the two its site gives its dock: no frost, 85 % of the bar\'s colour', () => {
  const D = vm.runInNewContext(part('var dropDefaults = {', '\nvar BLEED') + '\ndropDefaults'), c = vm.createContext({ LG_UI: { refract: 1, depth: 1, light: 1, line: 1 }, DISP: { on: true, drops: true, str: 50 }, glassOn: () => true, LGQ: { b: .31, k: 1 }, lgq: v => ({ b: v === 100 ? .1 : .31, k: 1 }), document: { documentElement: { dataset: {} } } });
  vm.runInContext(cut('const LGX_SITE = ', '\n') + '\n' + cut('function lgxLook(){', '\n') + '\n' + fn('lgxNavOpts') + '\nthis.f = lgxNavOpts;', c); const o = c.f(), ours = { ...o.drop };
  assert.deepEqual([ours.frost, ours.veil], [0, .85]); delete ours.frost; delete ours.veil; for (const k in ours) assert.equal(ours[k], D[k], k);
  assert.deepEqual(['wide', 'speed', 'zoom', 'stretch', 'rush', 'bezel', 'gap', 'profile'].filter(k => k in ours), [], 'the rest is not touched'); assert.deepEqual([D.grow, D.wide, D.speed, D.zoom, D.shade, D.rainbow, D.rush], [.16, 1.33, 16.6, 1.13, .27, 1.1, 2.4]);
  const P = vm.runInNewContext(part('var defaults = {', '\nvar THIN') + '\ndefaults'); assert.deepEqual([o.bezel, o.depth, o.gap, o.ior, o.profile, o.saturate, o.shine, o.light], [P.bezel, P.depth, P.gap, P.ior, P.profile, P.saturate, P.shine, P.light], 'and the bar is their pane'); assert.equal(o.blur, .4);
});

test('nothing of the iPhone\'s drop is left: no white rim, no shades, no low flight, no row of its own', () => {
  assert.ok(!/lgx-shade|lgx-count|lgxNavLay|lgx-sl\b/.test(html)); assert.match(html, /\.bottomnav\{--nav-rest:rgba\(16,24,40,calc\(\.09 \* var\(--lgdk,1\)\)\)/, 'the pill at rest'); assert.ok(html.includes('\nconst LGX_DROP = Object.freeze({ inset: 2.5, margin: .5, min: 72 });\n'), 'the tabs share the bar alike');
  assert.ok(html.includes('.bottomnav.lgx-drop>.lg-drop::after{box-shadow:0 1px 8px rgba(0,0,0,calc(.15 * var(--lgsh,1)))}'), 'its shadow'); assert.ok(!/XAUCORE: (the letters bend|and its line is softer|the bar's outline keeps|how the iPhone)/.test(lib));
  // under the drop the whole tab grows, as theirs: nothing of ours holds the caption or the count back
  assert.ok(!/\.lg-ink \.lb\{|\.lg-ink \.navpill\{visibility/.test(html));
});

test('the bar\'s own outline is not seen through the lens, which draws the edge itself; nothing else is laid over their drop', () => {
  const sh = { style: { clipPath: 'old' } }, was = [], host = { offsetWidth: 360, querySelector: s => s.includes('nav-shadow') ? sh : null, dataset: { lgxBare: '1' } }, c = vm.createContext({}); vm.runInContext(cut('function ctHole(x, y, w, h, W, H = 28){', '\n}\n') + '\n}\n' + fn('lgxSkin') + '\nthis.skin = lgxSkin;', c);
  const d = { top: 'TOP', onframe: (...a) => was.push(a) }, it = { drop: d }; assert.equal(c.skin(it, host), it); assert.equal(sh.style.clipPath, ''); const hook = d.onframe; c.skin(it, host); assert.equal(d.onframe, hook, 'once'); const box = { x: 100, y: -7, w: 97, h: 78, rx: 39, ry: 39 };
  d.onframe(box, .01, 4); assert.equal(sh.style.clipPath, '', 'at rest the outline is whole'); d.onframe(box, .5, 4); assert.match(sh.style.clipPath, /^path\(evenodd,"M-30 -30H390\.00V96H-30ZM/); d._gl = {}; sh.style.clipPath = 'x'; d.onframe(box, .6, 4); assert.equal(sh.style.clipPath, 'x', 'the graphics card draws it'); d._gl = null; d.onframe(box, 0, 4); assert.equal(sh.style.clipPath, ''); assert.equal(was.length, 4);
  const row = { top: {}, onframe: null }; c.skin({ drop: row }, { querySelector: () => null, dataset: { lgxBare: '1' } }); assert.equal(row.onframe, null, 'a row has no outline of ours');
});

test('the lifted drop stays on the screen at the first and the last tab, on every phone', () => {
  const set = {}, c = vm.createContext({ Math, Number, window: {}, LG_UI: { depth: 1 }, lgxNavOn: () => true, document: { documentElement: { style: { getPropertyValue: k => set[k] || '', setProperty: (k, v) => { set[k] = v; } } } } }); vm.runInContext(fn('navLayoutScale') + '\nthis.f = navLayoutScale;', c);
  for (const vw of [320, 344, 360, 390, 412, 430]) { c.window.innerWidth = vw; const k = c.f(), bar = 384 * k * 1.026, out = (59 * .16 * 1.33 - 2.5) * k * 1.026; assert.ok(bar / 2 + out <= vw / 2 - 1.9, vw + ': ' + (bar / 2 + out)); assert.ok(bar > vw * .9, 'and the bar is as wide as it can be'); }
});
