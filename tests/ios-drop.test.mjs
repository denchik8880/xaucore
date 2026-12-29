// THE DROP OF iOS 27, AS IN GLASMIO (the user, 2026-12-29, the picture navigation-drag.gif of github.com/NEORUAA/Glasmio: «теперь посмотри как тут выглядит и повтори 1 в 1»). What is written here out of their
// Kotlin and AGSL (Apache-2.0, /vendor/glasmio/) is written line by line as it stands there, not as ours is: the two are held against each other. Who draws it and when: tests/drop-card.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const fn = name => cut(`function ${name}(`, '\n}\n') + '\n}\n';
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} ~ ${b}`);
const ball = x => ({ x, to: x, v: 0 }), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;

// LiquidMenuSpring, loupeFlex and NavigationTabMotion of theirs, a pixel a point
const theirs = (cx, w, h) => {
  const Spring = (vt, st) => { const s = { value: 0, velocity: 0, dest: 0, z: 1, r: .3, get settled() { return Math.abs(s.value - s.dest) < vt && Math.abs(s.velocity) < st; }, reset(v) { s.value = s.dest = v; s.velocity = 0; }, target(v, [z, r]) { s.dest = v; s.z = z; s.r = r; },
    advance(t) { const omega = 2 * Math.PI / s.r, d = s.value - s.dest, alpha = s.z * omega, decay = Math.exp(-alpha * t);
      if (s.z >= .9999) { const c = s.velocity + omega * d, next = decay * (d + c * t); s.velocity = decay * (s.velocity - omega * c * t); s.value = s.dest + next; }
      else { const f = omega * Math.sqrt(1 - s.z * s.z), cosine = Math.cos(f * t), sine = Math.sin(f * t), c = (s.velocity + alpha * d) / f, next = decay * (d * cosine + c * sine); s.velocity = decay * (-alpha * (d * cosine + c * sine) + f * (-d * sine + c * cosine)); s.value = s.dest + next; }
      if (s.settled) { s.value = s.dest; s.velocity = 0; } } }; return s; };
  const center = Spring(.05, .5), width = Spring(.05, .5), lift = Spring(.001, .015), hx = Spring(.001, .015), hy = Spring(.001, .015), drift = Spring(.05, .5); center.reset(cx); width.reset(w); lift.reset(0); hx.reset(1); hy.reset(1); drift.reset(0);
  let tracking = false, wanted = false, pendingRelease = false, liftedFor = 0, fp = cx, fv = 0, fa = 0, pending = false;
  const softClamp = (v, lower, upper) => { const margin = (upper - lower) / 3; if (v > upper) return upper + margin * Math.tanh((v - upper) / margin * .55); if (v < lower) { const floor = lower - margin; return floor + margin * (Math.tanh((v - floor) / margin * .55 - .55) + 1); } return v; };
  const flex = (acceleration, velocity, W, H, m) => { const nx = acceleration / m.normalization, L = d => Math.max(m.min, (d - m.points) / d), U = d => Math.min(m.max, (d + m.points) / d), mix = (t, a, b) => (1 - t) * a + t * b, stretch = softClamp(mix(nx, 1, U(W)), L(W), U(W)), squeeze = softClamp(mix(nx, 1, L(H)), L(H), U(H)); return [stretch, squeeze, (1 - stretch) * .5 * W * Math.sign(velocity)]; };
  const updateFlex = dt => { const position = center.value, a = 1 - Math.pow(1 - .3, clamp(dt, 0, .1) / (1 / 60)), np = lerp(fp, position, a), nv = lerp(fv, (np - fp) / dt, a), acceleration = (Math.abs(nv) - Math.abs(fv)) / dt; fa = lerp(fa, acceleration, a); fp = np; fv = nv; pending = !center.settled || Math.abs(fp - position) > .01 || Math.abs(fv) > .1 || Math.abs(fa) > 2;
    const W = Math.max(1, width.value + 16 * lift.value), H = h + 16 * lift.value, s = clamp((Math.min(W, H) - 37) / 33, 0, 1), m = { min: lerp(.9, .75, s), max: lerp(1.1, 1.15, s), points: lerp(10, 100, s), normalization: lerp(2000, 2500, s) }, r = lerp(.444, .5, s), spring = [lerp(.56, tracking ? .9 : 1, s), r], [x, y, d] = pending ? flex(fa, fv, W, H, m) : [1, 1, 0]; hx.target(x, spring); hy.target(y, spring); drift.target(d, spring); };
  return { moveTo(c, w, t = false) { tracking = t; center.target(c, t ? [.85, .2] : [.85, .4]); width.target(w, t ? [.85, .3] : [.85, .6]); }, press() { pendingRelease = false; if (!wanted) liftedFor = 0; wanted = true; lift.target(1, [1, .25]); }, release() { if (wanted) pendingRelease = true; },
    advance(dt) { const was = !center.settled; center.advance(dt); width.advance(dt); lift.advance(dt); if (wanted) liftedFor = Math.min(.22, liftedFor + dt); if (pendingRelease && liftedFor >= .22 - 1e-9 && Math.abs(center.value - center.dest) <= 8) { pendingRelease = false; wanted = false; lift.target(0, [1, .25]); } if (was || pending) updateFlex(dt); hx.advance(dt); hy.advance(dt); drift.advance(dt); },
    get at() { return { x: center.value + drift.value, w: (width.value + 16 * lift.value) * hx.value, h: (h + 16 * lift.value) * hy.value, up: lift.value }; } };
};
const Flow = () => { const c = vm.createContext({ Math }); vm.runInContext(fn('lgxFlow') + '\nthis.f = lgxFlow;', c); return c.f; };

test('it flies as theirs does: a tap across the bar, a finger that carries it, stops, turns back and lets go, tabs of two widths', () => {
  const make = Flow(), dt = 1 / 120;
  for (const [pt, h] of [[1, 54], [64 / 62, 54], [1, 34]]) {                 // (the bar's own points, and a row's lower pill)
    const T = theirs(40, 75, h), s = { x: ball(40 * pt), y: ball(31 * pt), w: ball(75 * pt), h: ball(h * pt), up: ball(0) }, F = make(s, { pt, gain: 16 * pt }); let land = false, wide = 0, tall = 0;
    const step = ms => { for (let i = 0; i < Math.round(ms * .12); i++) { T.advance(dt); F.step(dt); if (land && F.near()) { land = false; F.lift(false); } const a = T.at, b = F.where(); for (const [n, p, q] of [['x', a.x, b.x / pt], ['w', a.w, b.w * b.kx / pt], ['h', a.h, b.h * b.ky / pt], ['up', a.up, s.up.x]]) near(q, p, 1e-6, n); wide = Math.max(wide, b.kx); tall = Math.max(tall, b.ky); } };
    const to = (x, w, hand) => { T.moveTo(x, w, hand); s.x.to = x * pt; s.w.to = w * pt; F.hand = !!hand; }, press = () => { T.press(); F.lift(true); land = false; }, go = () => { T.release(); land = true; };
    press(); to(222, 81); go(); step(1500); near(s.up.x, 0, 1e-9); near(s.x.x, 222 * pt, 1e-9); press(); to(222, 81); step(200); for (let i = 0; i < 24; i++) { to(222 - i * 7, 75, true); step(16); } step(260); for (let i = 0; i < 12; i++) { to(61 + i * 12, 75, true); step(16); } step(90); to(222, 81); go(); step(1600); near(s.x.x, 222 * pt, 1e-9);
    if (h === 54) { assert.ok(wide > 1.12, 'long as it sets off: ' + wide); assert.ok(tall > 1.1, 'tall as it stops: ' + tall); }
  }
});

test('a short tap stays up .22 s at least, a long way is landed on within eight points; it rests when it is there, and only then', () => {
  const make = Flow(), s = { x: ball(40), y: ball(31), w: ball(75), h: ball(54), up: ball(0) }, F = make(s, { pt: 1, gain: 16 }); F.lift(true); for (let i = 0; i < 26; i++) F.step(1 / 120); assert.equal(F.near(), false, 'on its own tab, but not yet'); F.step(1 / 120); assert.equal(F.near(), true); assert.equal(F.step(1 / 120), false, 'still rising');
  s.x.to = 222; let n = 0; while (!F.near() && n < 500) { F.step(1 / 120); n++; } assert.ok(Math.abs(s.x.x - 222) <= 8 && n > 12, 'in ' + n); F.lift(false); let rest = 0; for (let i = 0; i < 400 && !F.step(1 / 120); i++) rest = i; assert.ok(rest > 30 && rest < 200, 'at rest after ' + rest); const b = F.where(); [[s.up.x, 0], [F.fx.x, 1], [F.fy.x, 1], [F.fd.x, 0], [b.x, 222], [b.w, 75], [b.h, 54], [b.k, 0]].forEach(([v, w], i) => near(v, w, 1e-9, 'at rest, ' + i));
});

// the shader's own functions as JavaScript, and theirs (GlassSdf.kt, NativeControlLensOptics.kt, NativeGlassEdges.kt) beside them
const G = cut('const LGX_GLSL = `', '`;');
const theirField = (px, py, ex, ey, radius) => { const expanded = radius * 1.5286649465560913, c = [ex, ey].map(e => clamp(2.8915570351735034 - 1.4457785175867517 * (e * 2) / expanded, 0, 1)), base = lerp(expanded, radius, Math.max(...c)), edge = [Math.abs(px) - ex, Math.abs(py) - ey], circle = edge.map(e => e + base), interior = Math.min(Math.max(...circle), 0), z = edge.map(e => Math.max((e + expanded) / expanded, 0)), largest = Math.max(...z), t = largest > 0 ? clamp(Math.min(...z) / largest, 0, 1) : 0, d = Math.hypot(...z);
  const polynomial = ((((-0.926054 * t + 3.15601) * t - 3.64122) * t + 1.26803) * t + 0.268531) * t * t, raw = d + 1 - 1 / (1 - polynomial * clamp(d, 0, 1)), alternate = 0.3458344340324402 + 0.6541655659675598 * Math.hypot(...z.map(v => Math.max(1.5286649465560913 * v - 0.528665, 0))), weight = clamp((z[1] > z[0] ? 1 : -1) * (t - 1) + .5, 0, 1), corrected = lerp(lerp(raw, alternate, c[0]), lerp(raw, alternate, c[1]), weight);
  let n = circle.map(v => Math.max(v, 0)); if (n[0] + n[1] <= 0) n = circle[0] > circle[1] ? [1, 0] : [0, 1]; const l = Math.hypot(...n) || 1; return [interior + expanded * (corrected - 1), n[0] / l * (px < 0 ? -1 : 1), n[1] / l * (py < 0 ? -1 : 1)]; };
const theirProfile = (depth, height) => { const u = clamp(depth / height, 0, 1); return 1 - Math.sqrt(1 - (1 - u) * (1 - u)); }, theirDisplacement = (sd, height, amount) => { const u = clamp(-sd / height, 0, 1); return amount * (1 - clamp(Math.sqrt(u * (2 - u)), 0, 1)); };
const Glass = (o = {}) => { const made = [], node = (tag, a = {}) => ({ tag, a, kids: [], style: {}, isConnected: true, setAttribute(k, v) { this.a[k] = String(v); }, append(e) { this.kids.push(e); e.up = this; }, remove() { this.gone = true; } }), c = vm.createContext({ Math, Map, Float32Array, String, Object, devicePixelRatio: 3, _fitGen: 0, console: { warn() {} }, glassOn: () => true, LG_UI: { depth: 1, light: 1, shadow: 1, refract: 1, line: 1, dark: 1, ...o.ui }, DISP: { on: true, drops: true, str: 50, ...o.disp }, LGQ: { n: Math.pow(1 - (o.clear ?? .85), 2) * .75 + .008 },
  document: { documentElement: { dataset: { theme: o.theme || 'light', tone: o.tone } }, body: node('body'), createElementNS: (_, t) => { const n = node(t); made.push(n); return n; }, createElement: () => ({ getContext() { const cv = this; return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData(im) { cv.im = im; } }; }, toDataURL() { return this; } }) }, lgxGl: () => { c.card ||= { ok: true }; return c.card; } });
  vm.runInContext(cut('const LGX_PT = ', '\n') + '\n' + fn('lgxIos') + fn('lgxSup') + cut('const lgxBow = ', '\n') + '\n' + cut('const lgxNode = ', '\n') + '\n' + cut('let _lgxDefs = null', '\n') + '\n' + fn('lgxFilter') + fn('lgxMap') + fn('lgxPageLens') + fn('lgxPlate') + fn('lgxRim') + '\nthis.f = { lgxIos, lgxSup, lgxBow, lgxPageLens, lgxPlate, lgxRim, lgxMap, LGX_PT };', c); return Object.assign(c.f, { made, c }); };

test('its outline is iOS\'s supercircle, in the shader, in the lens and on the bar alike', () => {
  const g = Glass(), o = {}; for (const [ex, ey] of [[47.4, 35], [38, 28], [192, 32], [35, 36]]) for (let a = 0; a < 6.28; a += .37) for (const k of [.2, .6, .9, 1, 1.05]) { const x = Math.cos(a) * ex * k, y = Math.sin(a) * ey * k, r = Math.min(ex, ey), t = theirField(x, y, ex, ey, r); g.lgxSup(x, y, ex, ey, r, o); near(o.d, t[0], 2e-3, `${ex}x${ey} at ${x.toFixed(1)}, ${y.toFixed(1)}`); near(o.x, t[1], 1e-6); near(o.y, t[2], 1e-6); }
  const sup = G.slice(G.indexOf('vec3 sup('), G.indexOf('vec3 drop(')); for (const n of ['1.528665', '2.891557*(1.-e/R)', '-.926054*t+3.15601', '3.64122', '1.26803', '.268531', '.345834+.654166', '-.528665']) assert.ok(sup.includes(n), n);
});

test('what is seen in the drop comes from where theirs takes it: the labels in two steps, the page and the plate in two of their own', () => {
  // the labels: a sixth of the height deep and a fifth of it far, then 11.2 points deep and 17.5 far; under them the shade seven points down, three soft; the colours a nineteenth of the height apart, over its last fifth
  for (const n of ['l-f.yz*bend(f.x,.16*H*k)*.2*H*k*B.w', 'g-e.yz*bend(e.x,11.2*E.x)*17.5*E.x*k*B.w', 'g-vec2(0.,7.*E.x*k)).x/(3.*E.x*k)', 'clamp(1.+f.x/(.2*H),0.,1.)', '*H/19.*D.w*E.y', '-.258819*f.y+.965926*f.z', 'drop(l-vec2(0.,8.*t)).x/(3.*t)*.707107', 'strip(t*.666667-f.x,t,.75,a)', 'lit(f.y,-.5)+lit(-f.y,-.5)']) assert.ok(G.includes(n), n);
  const js = vm.runInNewContext('var { sqrt, min, max } = Math, clamp = (v, a, b) => min(b, max(a, v));' + ['bend', 'tail'].map(n => { const i = G.indexOf(`float ${n}(`), t = G.slice(i, G.indexOf('\n', i)); return `function ${n}(${/\(([^)]*)\)/.exec(t)[1].replace(/float /g, '')})${t.slice(t.indexOf('{')).replace(/\bfloat\b/g, 'var')}`; }).join('\n') + ';({ bend, tail })');
  for (let d = 0; d < 40; d += 1.3) { near(js.bend(-d, 11.2), theirProfile(d, 11.2), 1e-9); near(js.bend(-d, 36), theirProfile(d, 36), 1e-9); } near(js.tail(0), .5, 1e-9); near(js.tail(2), 0, .001); near(js.tail(-9), 1 - js.tail(9), 1e-9);
  // the lens under it: the inner ray (a tenth of the height deep, 15 % of it in), then the layer below (36 points deep, 9 out). Read out of its picture on the way from the rim to the middle
  const g = Glass(), q = g.lgxPageLens(96, 72, { pt: 1, bend: 1, hue: .5 }); assert.equal(q.el.kids.find(k => k.tag === 'feDisplacementMap').a.in, 'SourceGraphic');
  const real = (x, y) => { const f = theirField(x, y, 48, 36, 36), a = theirDisplacement(f[0], .1 * 72, -.15 * 72), h = theirField(x + f[1] * a, y + f[2] * a, 48, 36, 36), b = 9 * theirProfile(-h[0], 36); return [f[1] * a + h[1] * b, f[2] * a + h[2] * b]; };
  const W = 96, H = 72; { const c2 = Glass(); let pic = null; const mk = c2.c.document.createElement; c2.c.document.createElement = () => { const e = mk(); const url = e.toDataURL; e.toDataURL = function () { pic ||= this.im; return url.call(this); }; return e; }; const l = c2.lgxPageLens(W, H, { pt: 1, bend: 1, hue: .5 }), scale = +l.el.kids.find(k => k.tag === 'feDisplacementMap').a.scale; for (const [i, j] of [[48, 1], [48, 3], [48, 8], [48, 20], [20, 6], [6, 30], [90, 40], [60, 68]]) { const n = (j * W + i) * 4, v = [0, 1].map(k => (pic.data[n + k] / 255 - .5) * scale), t = real(i + .5 - W / 2, j + .5 - H / 2); near(v[0], t[0], scale / 255 + .02, `across at ${i}, ${j}`); near(v[1], t[1], scale / 255 + .02, `down at ${i}, ${j}`); } assert.equal(pic.data[3], 0, 'nothing of it outside the drop'); assert.equal(pic.data[(36 * W + 48) * 4 + 3], 255); }
  // asked for again it is the same lens; with no dispersion its colours do not part; «Преломление» at nought leaves the page as it is
  const n = g.made.length; assert.equal(g.lgxPageLens(96, 72, { pt: 1, bend: 1, hue: .5 }), q); assert.equal(g.made.length, n); assert.equal(q.el.kids.filter(k => k.tag === 'feDisplacementMap').length, 3); assert.equal(g.lgxPageLens(96, 72, { pt: 1, bend: 1, hue: 0 }).el.kids.filter(k => k.tag === 'feDisplacementMap').length, 1); assert.ok(+g.lgxPageLens(96, 72, { pt: 1, bend: 0, hue: 0 }).el.kids.find(k => k.tag === 'feDisplacementMap').a.scale < .01);
});

test('its dials: the numbers are theirs as we ship it, and every one of them is turned by its own', () => {
  const at = (o, row) => { const v = Glass(o).lgxIos(row); return { ...v, k: [...v.k], glow: [...v.glow] }; }, base = at(), pt = 64 / 62; near(base.gain, 16 * pt, .001); near(base.grow, 14.138 * pt, .001); assert.deepEqual([base.bend, base.hue], [1, .5]); near(base.k[0], .1, 1e-9); near(base.k[2], .06, 1e-9); const row = at({}, true); assert.deepEqual([row.pt, row.gain], [1, 16], 'a row counts in the page\'s own pixels');
  // (a dark line that takes three tenths of white, seven of what is dark: their completion's -.3 * (3 - 2 * colour))
  near(base.k[1], .3 * (3 - 2 * .96), .005); near(at({ theme: 'dark' }).k[1], .3 * (3 - 2 * .2), .005);
  for (const [dial, v, look] of [['depth', 0, o => o.gain + o.grow], ['refract', 0, o => o.bend + o.hue], ['shadow', 0, o => o.k[0]], ['line', 0, o => o.k[1]], ['dark', 0, o => o.k[2]], ['light', 0, o => o.k[3]]]) { assert.ok(look(base) > 0, dial); assert.equal(look(at({ ui: { [dial]: v } })), 0, dial + ' turned off'); } assert.equal(at({ disp: { str: 100 } }).hue, 1, 'all of their dispersion'); assert.equal(at({ disp: { on: false } }).hue, 0); assert.equal(at({ disp: { drops: false } }).hue, 0);
});

test('the bar is made of their glass: the page bent at its rim, never darker than its own blur, half of that blur, then washed; «Прозрачность» goes from clear to tinted', () => {
  const plate = o => { const g = Glass(o), host = { offsetWidth: 384, offsetHeight: 64, cls: new Set(), classList: { add: c => host.cls.add(c), remove: c => host.cls.delete(c) } }, was = [], bar = { way: 'live', o: {}, view: { style: {} }, tint: { style: {} }, light: { style: {} }, apply() { was.push('own'); }, shine() {}, bend() {}, refresh() { this.apply({}); } }; g.lgxPlate({ bar }, host); return { g, host, bar, was, el: g.made.filter(n => n.tag === 'filter' && !n.gone).at(-1) }; };
  const face = (p, c) => { const m = p.el.kids.find(k => k.tag === 'feColorMatrix' && !k.a.result).a.values.split(/ +/).map(Number); return [0, 1, 2].map(i => m[i * 5] * c[0] + m[i * 5 + 1] * c[1] + m[i * 5 + 2] * c[2] + m[i * 5 + 4]); };
  const L = plate(); assert.match(L.bar.view.style.backdropFilter, /^url\(#lgx-\d+\)$/); assert.ok(L.host.cls.has('xc-ios')); assert.deepEqual(L.was, [], 'not the library\'s own glass');
  // by day: black at .4, white at 1.03, a fifth more colour, a fifth of white over it. (NavigationMaterialRecipe, regularGlassDiffusionFaceFill)
  const theirs = c => { const y = .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; return c.map(v => ((y * (1.03 - .4) + .4) + (v - y) * 1.2) * .8 + .2); }; for (const c of [[0, 0, 0], [1, 1, 1], [.94, .94, .96], [.2, .5, .9]]) face(L, c).forEach((v, i) => near(v, theirs(c)[i], .001));
  const k = (p, r) => p.el.kids.find(q => q.a.result === r).a; assert.equal(k(L, 'top').mode, 'lighten'); near(+k(L, 'mix').k2, .9, .001); near(+k(L, 'seen').k3, .5, .001); near(+k(L, 'fog0').stdDeviation, 14.8, .1); assert.equal(+L.el.kids.find(q => q.a.result === 'fog').kids[0].a.intercept, 1, 'the blur is not thinned at the bar\'s ends');
  // clear: no blur in it, no white; tinted: nearly nothing but the blur
  const C = plate({ clear: 1 }); assert.ok(+k(C, 'seen').k3 < .06); assert.ok(face(C, [0, 0, 0])[0] < .43); const T = plate({ clear: 0 }); near(+k(T, 'seen').k3, 1, .001); near(face(T, [0, 0, 0])[0], .4 * .5 + .5, .001);
  // by night never lighter than the blur, and a dark of our own; «Сияние» keeps its blue
  const N = plate({ theme: 'dark' }); assert.equal(k(N, 'top').mode, 'darken'); face(N, [0, 0, 0]).forEach(v => near(v * 255, 36.5, 2)); const A = plate({ theme: 'dark', tone: 'aurora' }), a = face(A, [27, 32, 51].map(v => v / 255)).map(v => v * 255); near(a[0], 40, 2); near(a[1], 47, 2); near(a[2], 78, 2);
  // the bar is made anew with every new count: the same glass is taken from the shelf; and the shelf is not endless
  const filters = () => L.g.made.filter(n => n.tag === 'filter' && !n.gone).length, one = filters(); for (let i = 0; i < 5; i++) L.g.lgxPlate({ bar: { ...L.bar, _ios: undefined, view: { style: {} }, tint: { style: {} }, light: { style: {} } } }, L.host); assert.equal(filters(), one); for (let i = 0; i < 12; i++) { L.g.c.LG_UI.line = 1 + i / 10; L.bar.apply({}); } assert.ok(filters() <= 6, filters() + ' on the shelf'); L.g.c.LG_UI.line = 1;
  // the card is not there after all: the library's own glass again, whose drop lies under it
  L.g.c.card.ok = false; L.g.c.card.gone(); assert.deepEqual(L.was, ['own']); assert.ok(!L.host.cls.has('xc-ios'));
  for (const [f, words] of [['LICENSE', 'Apache License'], ['NOTICE', 'https://github.com/NEORUAA/Glasmio']]) assert.ok(fs.readFileSync(new URL('../public/vendor/glasmio/' + f, import.meta.url), 'utf8').includes(words), 'whose numbers they are is said beside them');
  assert.match(html, /\n\.bottomnav\.xc-ios>\.nav-shadow\{display:none!important\}\n/); assert.match(html, /\n\.lgx-lens\{position:absolute;left:0;top:0;z-index:-1;display:none;/);
});

test('round the bar runs their dark line, thin over and under it and darker at its ends; inside, a soft shade under its upper edge', () => {
  const g = Glass(); let im = null; const mk = g.c.document.createElement; g.c.document.createElement = () => { const e = mk(); e.toDataURL = function () { im = this.im; return 'PIC'; }; return e; }; const st = g.lgxRim(384, 64, false), k = 3, w = im.width, h = im.height; assert.equal(h, 66 * k); assert.equal(w % 2, 0); assert.match(st.borderImage, /^url\(PIC\) 0 \d+ fill \/ 0 \d+px \/ 0 stretch$/);
  const px = (i, j) => [...im.data.slice((j * w + i) * 4, (j * w + i) * 4 + 4)], dark = q => q[0] < 128 ? q[3] / 255 : 0, mid = w >> 1, top = Math.max(...[0, 1, 2, 3].map(j => dark(px(mid, j)))), side = Math.max(...[0, 1, 2, 3].map(i => dark(px(i, h >> 1)))); near(top, .105, .03, 'over it'); near(side, .34, .06, 'at its end'); assert.ok(side > 2.5 * top);
  for (const j of [2, 40, 100]) assert.deepEqual(px(5, j), px(w - 6, j), 'both ends alike'); const shade = dark(px(mid, Math.round(11.3 * k))); near(shade, .0186, .004, 'the shade, eleven pixels down'); assert.ok(dark(px(mid, 40 * k)) < shade / 3);
});

test('on every phone the lifted drop stays on the screen at the first and the last tab, with the bar swollen and gone along with the finger', () => {
  const set = {}, c = vm.createContext({ Math, Number, window: {}, LG_UI: { depth: 1 }, lgxNavOn: () => true, document: { documentElement: { style: { getPropertyValue: k => set[k] || '', setProperty: (k, v) => { set[k] = v; } } } } }); vm.runInContext(fn('navLayoutScale') + '\nthis.f = navLayoutScale;', c); const o = Glass().lgxIos(), fit = vm.runInNewContext(/const LGX_DROP = Object\.freeze\((\{.*?\})\)/.exec(html)[0].replace('const LGX_DROP = ', ''));
  near(fit.inset, 4 * 64 / 62, .01, 'four points in from the bar'); near(fit.min, 75 * 64 / 62, .1, 'and 75 wide');
  for (const vw of [320, 344, 360, 390, 412, 430]) { c.window.innerWidth = vw; const k = c.f(), puff = 1 + o.grow / 384, out = (192 - fit.inset + o.gain / 2) * puff * k; assert.ok(out + .1 <= vw / 2, `${vw}: ${out.toFixed(1)} of ${vw / 2}`); assert.ok(384 * k > vw * .88, 'and the bar is as wide as it was'); }
});

test('over a grid («Период») it gives the way it flies, up and down as along; a row knows nothing of it', () => {
  const F = Flow(), ball = x => ({ x, to: x, v: 0 }), mk = free => { const s = { x: ball(57), y: ball(57), w: ball(100), h: ball(100), up: ball(1) }; return [s, F(s, { pt: 1, gain: 16, free })]; }, fly = (free, dx, dy, look) => { const [s, f] = mk(free); f.lift(true); s.x.to += dx; s.y.to += dy; const out = []; for (let i = 0; i < 160; i++) { f.step(1 / 120); out.push(look(f.where(), s)); } return out; };
  // a square drop: a flight down is a flight along, turned
  const a = fly(true, 150, 0, w => [w.x, w.y, w.kx, w.ky]), b = fly(true, 0, 150, w => [w.y, w.x, w.ky, w.kx]); a.forEach((v, i) => v.forEach((q, j) => assert.ok(Math.abs(q - b[i][j]) < (j < 2 ? .8 : .02), `${i} ${j}: ${q} ${b[i][j]}`)));
  const ky = b.map(v => v[2]), kx = b.map(v => v[3]); assert.ok(Math.max(...ky.slice(0, 30)) > 1.05 && Math.min(...kx.slice(0, 30)) < .97, 'setting off it is tall and narrow'); assert.ok(Math.min(...ky.slice(20, 90)) < .97 && Math.max(...kx.slice(20, 90)) > 1.03, 'stopping it is low and wide'); assert.ok(Math.abs(ky.at(-1) - 1) < .002 && Math.abs(b.at(-1)[0] - 207) < .1);
  const d = fly(true, 150, 150, w => [w.kx, w.ky]); d.forEach(([p, q]) => assert.ok(Math.abs(p - q) < .02, 'on the slant it gives neither way more'));
  // a row (no `free`): what goes on across it does not count, and nothing is moved up or down
  const r = fly(false, 150, 0, w => [w.x, w.y, w.kx, w.ky]), q = fly(false, 150, 0, (w, s) => { s.y.to = 57; return [w.x, w.y, w.kx, w.ky]; }); assert.deepEqual(r, q); assert.ok(r.every(v => v[1] === 57)); const across = fly(false, 0, 30, w => [w.kx, w.ky]); assert.ok(across.every(v => v[0] === 1 && v[1] === 1));
});
