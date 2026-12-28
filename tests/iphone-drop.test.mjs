// THE BOTTOM BAR'S DROP, THE IPHONE'S (the user, 2026-12-25, a film of its tab bar: «посмотрите на оригинал как должно быть, у нас вообще не похоже», «нужно повторить
// 1 в 1», «сама капля как выглядит, затемнение»). The film was measured on its stacked frames; the numbers here are the film's, on a bar 60 px high.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const lib = fs.readFileSync(new URL('../public/vendor/liquid-glass/liquid-glass.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} ~ ${b}`);

test('the row: a wide pill for every tab, its room after its caption, the first and the last at the bar\'s ends, no pill over a neighbour\'s caption', () => {
  const c = vm.createContext({}); vm.runInContext(cut('const LGX_DROP = ', '\n') + '\n' + cut('function lgxNavLay(W, H, caps){', '\n}\n') + '\n}\nthis.lay = lgxNavLay;', c);
  // the captions of the five languages at our size (px on a bar 384 wide), as in tests/glass-optics.test.mjs
  const CAPS = { ru: [33.8, 44.9, 45.6, 63.8, 57.1], en: [41.4, 34, 46.7, 57.3, 41.9], fr: [44.2, 58.7, 46.7, 63.8, 58.1], tr: [46.4, 44, 59.1, 54.3, 36.3], uk: [32, 41.2, 38.8, 60.2, 77.4] };
  for (const [lang, caps] of Object.entries(CAPS)) for (const W of [293, 330, 360, 384, 400]) {
    const H = W / 6, L = caps.map(x => x * W / 384 * .93), r = c.lay(W, H, L), id = lang + ' ' + W;
    near(r[0][0] - r[0][1] / 2, 2.5, .01, id); near(r[4][0] + r[4][1] / 2, W - 2.5, .01, id);
    const ov = r.slice(1).map((p, i) => r[i][0] + r[i][1] / 2 - (p[0] - p[1] / 2)); ov.forEach(o => near(o, ov[0], .01, id + ' the same overlap'));
    r.forEach(([x, w], i) => { assert.ok(w / H > 1.12, id + ' never a disc: ' + (w / H).toFixed(2)); assert.ok(w >= L[i] + 12, id + ' its caption whole'); for (const j of [i - 1, i + 1]) if (r[j]) assert.ok(Math.abs(r[j][0] - x) - w / 2 - L[j] / 2 >= 1.9, id + ': ' + i + ' over the caption of ' + j); });
  }
  // the film's own bar: captions 66.7, 25, 45.8, 47, 50.6 pt on 387 x 62 - pills 112, 85, 85, 85, 94 pt, centres 58, 139, 203, 267, 333 (read off the film to some px)
  const f = c.lay(387, 62, [66.7, 25, 45.8, 47, 50.6]); [[58, 110], [139, 85], [203, 87], [267, 88], [334, 94]].forEach(([x, w], i) => { near(f[i][0], x, 8, 'centre ' + i); near(f[i][1], w, 6, 'width ' + i); });
  assert.match(cut('function lgxNavFit(bar){', '\n}\n'), /lay = lgxNavLay\(W, Hb, bs\.map[\s\S]*b\.style\.setProperty\("--nx", \(lay\[i\]\[0\] \/ W\)\.toFixed\(7\)\)/);
});

test('its skin: the shades lie on the drop frame by frame, the bar\'s outline is not seen through it, the count stays unbent over it and goes with it', () => {
  const mk = () => ({ style: {}, dataset: {}, kids: [], setAttribute() {}, append(x) { x.parent = this; this.kids.push(x); }, replaceChildren() { this.kids = []; }, remove() { this.gone = true; }, get firstChild() { return this.kids[0]; }, get children() { return this.kids; } });
  const pill = { getBoundingClientRect: () => ({ left: 200, top: 107, width: 16, height: 13 }), cloneNode: () => mk() }, sh = { style: {} }, put = [], was = [];
  const host = { offsetWidth: 360, querySelector: s => s.includes('nav-shadow') ? sh : null, querySelectorAll: () => [{ dataset: { nav: 'chart' }, querySelector: () => null }, { dataset: { nav: 'positions' }, querySelector: () => pill }], getBoundingClientRect: () => ({ left: 20, top: 100, width: 360, height: 60 }), insertBefore: (e, b) => put.push([e, b]), append: e => put.push([e]) };
  const c = vm.createContext({ document: { createElement: mk }, getComputedStyle: () => ({ fontSize: '9px' }) }); vm.runInContext(cut('function ctHole(x, y, w, h, W, H = 28){', '\n}\n') + '\n}\n' + cut('const ctPill = ', '\n') + '\n' + cut('function lgxSkin(it, host){', '\n}\n') + '\n}\nthis.skin = lgxSkin; this.pill = ctPill;', c);
  const d = { top: 'TOP', onframe: (...a) => was.push(a) }, it = { drop: d }; assert.equal(c.skin(it, host), it); const hook = d.onframe; c.skin(it, host); assert.equal(d.onframe, hook, 'once'); assert.equal(put[0][1], 'TOP', 'under the letters\' light'); const sk = put[0][0]; assert.equal(sk.className, 'lgx-shade');
  const box = { x: 100, y: -3, w: 96, h: 66, rx: 33, ry: 33 }; d.onframe(box, .01); assert.ok(sk.style.opacity === '0' && !sh.style.clipPath, 'at rest nothing');
  d.onframe(box, .5, 7); assert.equal(was.length, 2); assert.deepEqual([sk.style.width, sk.style.height, sk.style.transform, sk.style.opacity], ['96.00px', '66.00px', 'translate(100.00px,-3.00px)', '0.500']); assert.match(sh.style.clipPath, /^path\(evenodd,"M-30 -30H390\.00V96H-30ZM/);
  const over = put[1][0]; assert.equal(over.className, 'lgx-count'); assert.equal(over.kids.length, 1); assert.equal(over.kids[0].dataset.of, 'positions'); assert.match(over.kids[0].style.cssText, /^left:180\.00px;top:7\.00px;font-size:9px/); assert.equal(over.kids[0].style.transform, 'scale(1.035)'); assert.equal(over.style.clipPath, c.pill(100, -3, 96, 66)); assert.match(over.style.clipPath, /^path\("M133\.00 -3\.00H163\.00A33\.00 33\.00/);
  d.onframe(box, 0); assert.equal(sk.style.opacity, '0'); assert.equal(sh.style.clipPath, ''); assert.ok(over.gone);
  // the letters bend as soon as it begins to lift: a tapped drop is down again before it is all the way up
  const e = { top: 'TOP', o: { smear: .8 }, up: { x: 0 } }; c.skin({ drop: e }, host); const pull = k => { e.up.x = k; return +(e.o.smear * k).toFixed(3); };
  assert.deepEqual([0, .1, .2, .4, 1].map(pull), [0, .24, .48, .8, .8]); Object.assign(e.o, { smear: .5 }); assert.deepEqual([.1, .5, 1].map(pull), [.15, .5, .5], 'the dial of the bend still sets it');
});

test('its look and its flight are the film\'s: shades, sizes, no ring, no wings, the letters bent over 12.5 px, 28 rad/s', () => {
  const css = cut('/* THE DROP\'S SHADES, AS THE IPHONE\'S', '\n</style>'); const light = cut('.lgx-shade{position:absolute;', '\n:root[data-theme="dark"] .lgx-shade{');
  assert.match(light, /rgba\(20,28,40,calc\(\.055 \* var\(--lgdk,1\)\)\) 6px/, 'the strip above the bar darkens towards it'); assert.match(light, /inset 0 -1\.5px \.8px -\.2px rgba\(255,255,255,var\(--lgln,1\)\)/, 'the bright foot'); assert.match(css, /\n:root\[data-theme="dark"\] \.lgx-shade\{background:rgba\(255,255,255,\.03\);/, 'in the dark as light as the bar it lights up'); assert.match(light, /inset 6px 0 7px -5px rgba\(30,36,45/, 'the sides, seven px deep');
  assert.ok(css.includes(':root[data-glass="on"] :is(.bottomnav.lgx-drop,.lgx-row)>.lg-drop::after{box-shadow:none}')); assert.match(css, /\.lg-ink \.navpill\{visibility:hidden!important\}/); assert.match(html, /\.bottomnav\{--nav-rest:rgba\(16,24,40,calc\(\.04 \* var\(--lgdk,1\)\)\)/);
  assert.match(lib, /\n    hue = 0;  \/\/ XAUCORE: /); assert.match(lib, /\nglass = \(scale, most\) => \(\{ bezel: Math\.min\(12\.5 \* scale, most\)[^\n]*XAUCORE/);
  // 55 px of pill and 5.9 more on either side: 66.8 high; a tapped tab's drop: critically damped, 28 rad/s - the film has 50 % at ~60 ms, 80 % at 90-130, home at ~170
  const o = cut('function lgxNavOpts(row = false){', '\n}\n'); assert.match(o, /grow: n\(\.107 \* LG_UI\.depth\), wide: 1\.25,/); near(55 * (1 + 2 * .107), 66.8, .1); assert.match(o, /shade: 0, [^\n]*speed: 28,/);
  const at = t => 1 - (1 + 28 * t) * Math.exp(-28 * t); near(at(.06), .5, .02); assert.ok(at(.09) > .7 && at(.13) > .85 && at(.17) > .94);
});

test('its form on the way is the film\'s: flat for as long as it is fast, swollen when it is stopped, inside the bar on a tap', () => {
  const part = (a, b) => { const i = lib.indexOf(a), j = lib.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return lib.slice(i, j); };
  const c = vm.createContext({}); vm.runInContext(part('var Spring = class {', '\nvar running') + '\n' + part('var water = {', '\n// src/drop.js') + '\nthis.Water = Water; this.Spring = Spring;', c);
  // two drags of the film, a number for every frame (30 a second, the bar 60 px high): how fast the drop goes (px/s) and how high it is against the height it is held at
  const FILM = [
    [[102, 265, 393, 468, 484, 463, 430, 402, 388, 386, 389, 387, 379, 362, 338, 309, 279, 252, 227, 204, 179, 148], [1, .99, .98, .95, .90, .82, .82, .83, .80, .80, .80, .84, .85, .86, .90, .91, .93, .95, .96, .97, .97, .98]],
    [[27, 88, 170, 256, 325, 366, 380, 375, 362, 345, 319, 282, 235, 185, 141, 110, 91, 78, 69, 65, 70, 83, 94, 91, 53], [1, 1, .99, .97, .91, .88, .82, .82, .84, .84, .84, .85, .84, .88, .92, .96, 1.01, 1.02, 1.03, 1.04, 1.05, 1.06, 1.05, 1.05, 1.05]]];
  FILM.forEach(([v, h], n) => {
    const w = new c.Water(); w.jump(0, 0); let x = 0; const got = v.map((s, i) => { for (let q = 0; q < 4; q++) { x += (i ? v[i - 1] + (s - v[i - 1]) * (q + 1) / 4 : s * (q + 1) / 4) / 120; w.aim(n ? -x : x, 0, true); w.step(1 / 120, 28, 1, 1); } return w.box(94, 66.8).h / 66.8; });
    const off = got.map((g, i) => Math.abs(g - h[i])); assert.ok(off.reduce((a, b) => a + b) / off.length < .035, 'drag ' + n + ': ' + got.map(g => g.toFixed(2)).join(' ')); assert.ok(Math.max(...off) < .09, 'no frame far off: ' + Math.max(...off).toFixed(3)); assert.ok(Math.min(...got) < .84);
    if (n) assert.ok(got.at(-1) > 1.03, 'stopped, it swells');
  });
  // a tap on the next tab: 55 px, the pill 78.5 x 55; the film's widths every 33 ms from the third frame on: 91 93 93 90 86 81 78 - and it never leaves the bar
  const w = new c.Water(), up = new c.Spring(0); w.jump(0, 0); w.aim(55, 0, false); up.to = 1; const W = [], H = [];
  for (let i = 0; i <= 40; i++) { if (i % 4 === 0) { const g = 55 * .107 * 2 * Math.max(0, up.x), b = w.box(78.5 + g * 1.25, 55 + g); W.push(b.w); H.push(b.h); } w.step(1 / 120, 28, 1, 1); if (Math.abs(w.x.x - 55) < 55 * .13) up.to = 0; up.step(1 / 120, 24, 1); }
  [91, 93, 93, 90, 86, 81, 78].forEach((v, i) => near(W[i + 3], v, 4.5, 'width at ' + (i + 3) * 33 + ' ms')); assert.ok(Math.max(...H) < 60, 'inside the bar: ' + H.map(v => v.toFixed(0)).join(' '));
});

test('sent by a tap it flies low, the letters melt under it, it is glass until it has landed; a hand that stays gets the whole lens', () => {
  const part = (a, b) => { const i = lib.indexOf(a), j = lib.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return lib.slice(i, j); };
  let now = 1000; const mk = () => ({ style: {}, setAttribute() {}, remove() {}, append() {}, replaceChildren() {} }), c = vm.createContext({ Math, Object, performance: { now: () => now }, document: { createElement: mk }, getComputedStyle: () => ({}) });
  vm.runInContext(part('var Spring = class {', '\nvar running') + '\n' + part('var water = {', '\n// src/drop.js') + '\n' + cut('function ctHole(x, y, w, h, W, H = 28){', '\n}\n') + '\n}\n' + cut('const ctPill = ', '\n') + '\n' + cut('function lgxSkin(it, host){', '\n}\n') + '\n}\nthis.Water = Water; this.Spring = Spring; this.skin = lgxSkin;', c);
  // the library's drop in short: its springs, its box, its landing (Drop.tick, put, draw; Tabs.go, frame, land), on the film's bar: a pill 78.5 x 55, 55 px to the next tab
  const world = () => { const host = { offsetWidth: 360, querySelector: () => null, querySelectorAll: () => [], insertBefore() {} }, d = { top: {}, axis: 'x', m: new c.Water(), h: new c.Spring(55), up: new c.Spring(0), o: { smear: 1 }, now: { W: 93.2, H: 66.8 }, onframe: null, tick(dt) { this.m.step(dt, 28, 1, 1); this.up.step(dt, 24, 1); this.draw(); return true; },
      draw() { const u = Math.max(0, this.up.x), g = 55 * .107 * 2 * u, b = this.m.box(78.5 + g * 1.25, 55 + g, 1); this.box = b; this.pull = this.o.smear * Math.min(1, u); if (this.onframe) this.onframe({ ...b, rx: 20, ry: 20 }, Math.min(1, u), 0); if (it.landing && !(it.p && it.p.on) && Math.abs(this.m.x.x - this.m.x.to) <= it.landing) { it.landing = 0; this.up.to = 0; } } },
      it = { drop: d, p: null, landing: 0, go() { this.landing = Math.max(1.5, Math.abs(d.m.x.x - d.m.x.to) * .13); return this; } }; c.skin(it, host); return { d, it, run(ms) { for (let i = 0; i < Math.round(ms * .12); i++) { now += 1000 / 120; d.tick(1 / 120); } } }; };
  const { d, it, run } = world(), T = []; it.p = { on: true, trail: [[now]] }; d.m.aim(55, 0, false); d.up.to = 1; for (let i = 0; i <= 12; i++) { if (i === 2) { it.p = null; it.go(); } T.push([d.m.x.x, d.box ? d.box.w : 78.5, d.box ? d.box.h : 55, Math.min(1, d.up.x), d.pull || 0]); run(100 / 3); }
  const H = T.map(t => t[2]); assert.ok(Math.max(...H) <= 55.01, 'never taller than the pill: ' + H.map(v => v.toFixed(1)).join(' ')); assert.ok(H[2] < 51.5 && H[3] < 51 && H[4] < 52, 'low while it flies'); assert.ok(H[7] > 54, 'and full again once it stands');
  [91, 93, 93, 90, 86, 81, 78].forEach((v, i) => near(T[i + 4][1], v, 6, 'width at ' + (i + 4) * 33 + ' ms')); assert.ok(T[6][3] > .6 && T[7][3] > .35 && T[11][3] < .1, 'glass till it has landed: ' + T.map(t => t[3].toFixed(2)).join(' '));
  assert.ok(T[2][4] > 1.2 && T[3][4] > 1.4, 'the letters are drawn out: ' + T.map(t => t[4].toFixed(2)).join(' ')); assert.ok(T[9][4] < .8);
  // a finger that stays: the whole lens, 66.8 high, and its bend as it is; let go, the next tap is low again
  const h = world(); h.it.p = { on: true, trail: [[now]] }; h.d.m.aim(55, 0, false); h.d.up.to = 1; h.run(120); assert.ok(h.d.box.h < 56); h.run(700); near(h.d.box.h, 66.8, .6); near(h.d.pull, 1, .02); h.it.p = null; h.d.up.to = 0; h.run(900); near(h.d.box.h, 55, .3); h.d.m.aim(0, 0, false); h.d.up.to = 1; h.run(70); assert.ok(h.d.box.h < 53, 'low again: ' + h.d.box.h);
  // one that goes with the finger stands up at once
  const g = world(); g.it.p = { on: true, moved: true, trail: [[now]] }; g.d.up.to = 1; g.run(260); assert.ok(g.d.box.h > 63.5, 'in the hand: ' + g.d.box.h);
});

// 28 Dec clip, 7–9 s: the finger travels well above the rail without letting
// go. A separate short, straight flick from the middle opens the account.
test('every session keeps the lifted drop through a turn or hold, but can still flick up', () => {
  const fn = n => cut('function ' + n + '(', '\n}\n') + '\n}\n';
  let cards = 0, cancels = 0;
  const ev = {}, bar = {
    querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, width: 390 }),
    addEventListener(name, f) { ev[name] = f; }
  };
  const c = vm.createContext({
    _xcOwner: true, ownerPreview: () => ({ revision: 1 }), _navByDrop: 0,
    performance: { now: () => 700 }, window: { dispatchEvent() { cancels++; } },
    PointerEvent: class {}, openNavCard() { cards++; }
  });
  vm.runInContext(fn('lgxNavBind'), c);
  c.lgxNavBind(bar);
  const send = (type, x, dy, ms, id = 1) => ev['pointer' + type]({ pointerId: id, button: 0, timeStamp: ms, clientX: x, clientY: 820 - dy });
  const start = () => send('down', 195, 0, 0);
  start(); send('move', 196, 40, 200); send('move', 99, 102, 320); send('up', 99, 102, 380);
  start(); send('move', 172, 2, 18); send('move', 194, 77, 95); send('cancel', 194, 77, 105);
  start(); send('move', 195, 53, 20, 2); send('cancel', 195, 0, 50); send('move', 195, 83, 80);
  assert.equal(cards, 0);
  start(); send('move', 195, 38, 65); send('move', 195, 64, 80);
  assert.equal(cards, 1); assert.equal(cancels, 1);
  for (const state of [null, false]) {
    c._xcOwner = state;
    c.ownerPreview = () => null;
    const n = cards;
    start(); send('move', 198, 55, 240); send('up', 198, 55, 280);
    start(); send('move', 221, 3, 40); send('move', 198, 78, 80); send('up', 198, 78, 90);
    assert.equal(cards, n, 'a hold or sideways drag stays with the public lens');
    start(); send('move', 195, 40, 70);
    assert.equal(cards, n + 1, 'a quick flick still opens the account');
  }
  assert.equal(cancels, 3);
});

test('the mobile canvas compresses on a sweep, rounds on braking, and lands cleanly at 60 or 120 Hz', () => {
  const fn = n => cut('function ' + n + '(', '\n}\n') + '\n}\n';
  const run = hz => {
    let t = 0, out;
    const gl = new Proxy({}, { get: () => () => {} });
    const c = vm.createContext({ performance: { now: () => t }, cardGl: () => ({ gl, u: {} }) });
    vm.runInContext(fn('lgxFilmBox') + fn('lgxCard'), c);
    const send = c.lgxCard(m => { if (m.at) out = m.at; }, '', c.lgxFilmBox);
    const z = v => [v, v, 0];
    send({ k: 'init', c: {} });
    send({ k: 'up', id: 1, r: 29.5, age: 350, p: 2, o: {
      rail: 384, speed: 28, stretch: 1, scale: 1, grow: .107, wide: 1.25,
      axis: 'x', smear: 1, still: true, pill: [0, 0, 0, 0], veil: .85
    }, s: { x: z(96), y: z(32), w: z(84), h: z(59), ex: z(0), ey: z(0), up: z(1) } });
    const tick = () => { t += 1000 / hz; send({ k: 'step', dt: 1 / hz, n: 1 }); return out; };
    const go = (x, hand) => send({ k: 'aim', x, y: 32, w: 84, h: 59, hand, p: hand ? 2 : 0 });
    for (let i = 0; i < hz / 2; i++) tick();
    const hold = out, move = [], brake = [];
    for (let i = 1; i <= hz / 3; i++) { go(96 + 240 * i / hz, true); move.push(tick()); }
    for (let i = 0; i < hz / 2; i++) brake.push(tick());
    const H = a => a[3], min = Math.min(...move.map(H)), max = Math.max(...brake.map(H));
    near(H(hold) / 64, 1.168, .005);
    near(hold[2], 92, .5);
    assert.ok(min < 67 && min > 65 && max > H(hold) && max < 78, [min, max]);
    assert.ok(move.every(a => a[1] === 32 && a[5] > .75));
    assert.ok(Math.max(...move.map(a => a[2])) > hold[2] + 10);
    go(175, false); send({ k: 'land', v: 1.5, p: 0 });
    for (let i = 0; i < hz; i++) tick();
    near(out[0], 175, .01); near(out[2], 84, .01); near(out[3], 59, .01);
    assert.ok(out[4] < .001);
    return [min, max, Math.max(...move.map(a => a[2])), move.at(-1)[0]];
  };
  const a = run(60), b = run(120);
  a.forEach((n, i) => near(n, b[i], .9, 'frame rate independent'));
});

test('the held navigation lens uses the outer margin and stays on the canvas even at maximum depth', () => {
  const shape = vm.runInNewContext('(' + cut('function lgxFilmBox(', '\n}\n') + '\n})');
  const box = (x, w, h) => ({ x, w, h });
  const held = (x, grow = .107) => {
    const h = 59 + 118 * grow, w = 84 + 118 * grow * 1.25;
    return shape(box(x, w, h), x, w, h, 384, 1, 1, 0, grow);
  };
  const left = held(44.5), right = held(384 - 44.5), middle = held(192);
  near(left.x + right.x, 384, .001);
  near(left.w, right.w, .001);
  near(left.h, middle.h, .001);
  assert.ok(left.w > middle.w + 8 && left.x < 44.5);
  assert.ok(left.x - left.w / 2 >= -9.5 && right.x + right.w / 2 <= 393.5);
  const still = held(192, 0);
  near(still.w, 84, .001); near(still.h, 59, .001);
  const sunk = shape(box(178, 107, 75), 192, 84, 59, 384, 1, 0, 1);
  near(sunk.x, 192, .001); near(sunk.w, 84, .001); near(sunk.h, 59, .001);
  const peak = shape(box(192, 110, 107), 192, 115.565, 84.252, 384, 1, 1, 1, .214);
  assert.ok(peak.h > middle.h && peak.h <= 89);
});
