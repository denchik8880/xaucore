// THE DROP AND THE SLIDERS ON THE GRAPHICS CARD (the user, 2026-12-28: «все равно нету схождения и лагает она как зайти в игру, ползунок тоже»). What the browser put together out of a dozen
// layers a frame is one picture of a canvas now, moved by a clock of its own; how it moves and how it looks must stay the library's and the CSS's, number for number.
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
const LIB = part('var Spring = class {', '\nvar running') + '\n' + part('var water = {', '\n// src/drop.js');
// a card with a pencil that draws nothing: what a worker gets is the function's own text, so nothing of the page is here
const card = (name, clock) => { const said = [], gl = new Proxy({}, { get: (o, k) => k === 'uniform4f' ? (l, ...v) => { o[l] = v; } : k in o ? o[k] : () => {}, set: (o, k, v) => { o[k] = v; return true; } }), names = new Proxy({}, { get: (_, k) => k });
  const c = vm.createContext({ performance: { now: () => clock.t }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, cardGl: () => ({ gl, u: names }), said }); vm.runInContext(fn('lgxFilmBox') + fn(name) + `\nthis.on = ${name}(m => said.push(m), '', lgxFilmBox);`, c); c.on({ k: 'init', c: { width: 1, height: 1 } });
  return { on: c.on, said, gl, step(n = 1, dt = 1 / 120) { c.on({ k: 'step', n, dt }); return said.at(-1).at; } }; };

test('the drop\'s card flies as the library\'s drop with our skin does: a tap, a long way, a hand that holds, carries, stops and throws', () => {
  const clock = { t: 1000 }, mk = () => ({ style: {}, setAttribute() {}, remove() {}, append() {}, replaceChildren() {} });
  const c = vm.createContext({ Math, Object, performance: { now: () => clock.t }, document: { createElement: mk }, getComputedStyle: () => ({}) });
  vm.runInContext(LIB + '\n' + cut('function ctHole(x, y, w, h, W, H = 28){', '\n}\n') + '\n}\n' + cut('const ctPill = ', '\n') + '\n' + fn('lgxFilmBox') + fn('lgxSkin') + '\nthis.Water = Water; this.Spring = Spring; this.skin = lgxSkin;', c);
  const O = { rail: 384, speed: 28, stretch: 1, scale: 1, grow: .107, wide: 1.25, axis: 'x' };
  const world = (x0, w0) => { const host = { offsetWidth: 384, querySelector: s => s.includes('nav-shadow') ? { style: {} } : null, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 384, height: 64 }), insertBefore() {}, append() {} };
    const d = { top: {}, axis: 'x', m: new c.Water(), w: new c.Spring(w0), h: new c.Spring(59), up: new c.Spring(0), o: { smear: 1 }, now: { W: 1, H: 1 }, onframe: null, get left() { return Math.hypot(this.m.x.x - this.m.x.to, this.m.y.x - this.m.y.to); },
      tick(dt) { this.m.step(dt, 28, 1, 1); this.w.step(dt, 28, 1); this.h.step(dt, 28, 1); this.up.step(dt, 24, 1); this.draw(); },
      draw() { const u = Math.max(0, this.up.x), gy = 59 * .107, gx = gy * 1.25, b = this.m.box(this.w.x + gx * 2 * u, this.h.x + gy * 2 * u, 1); this.box = b; this.now.W = this.w.to + 2 * gx; this.now.H = this.h.to + 2 * gy; const k = Math.min(1, u);
        this.onframe({ x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h, rx: 20, ry: 20 }, k, 0); this.pull = this.o.smear * k; if (it.landing && !(it.p && it.p.on) && this.left <= it.landing) { it.landing = 0; this.up.to = 0; } } };
    const it = { drop: d, p: null, landing: 0, go() { this.landing = Math.max(1.5, d.left * .13); return this; } }; d.m.jump(x0, 32); c.skin(it, host);
    const card1 = card('lgxCard', clock), s = a => [a.x, a.to, a.v], press = () => it.p && it.p.on ? it.p.moved ? 2 : 1 : 0; card1.on({ k: 'up', id: 1, keep: false, r: 29.5, land: 0, p: 0, age: 0, o: Object.assign({ smear: 1, part: 1, night: 0, more: 0, veil: 1, pill: [0, 0, 0, 0], split: 40, depth: 9, still: 1 }, O), s: { x: s(d.m.x), y: s(d.m.y), ex: s(d.m.ex), ey: s(d.m.ey), w: s(d.w), h: s(d.h), up: s(d.up) } });
    assert.deepEqual(card1.said.map(m => m.up).filter(Boolean), [1], 'its first picture is told');
    const W = { it, d, off: 0, most: 0, aim(x, w, hand) { d.m.aim(x, 32, hand); d.w.to = w; card1.on({ k: 'aim', x, y: 32, w, h: 59, r: 29.5, hand: !!hand, p: press() }); }, lift(on) { d.up.to = on ? 1 : 0; card1.on({ k: 'lift', on }); }, land(v) { it.landing = v; card1.on({ k: 'land', v, p: press(), age: 0 }); },
      down(moved) { it.p = { on: true, moved: !!moved, trail: [[clock.t]] }; W.land(0); }, up() { it.p = null; card1.on({ k: 'land', v: it.landing, p: 0 }); }, go(x, w) { W.aim(x, w); W.lift(true); it.go(); W.land(it.landing); },
      run(ms, each) { for (let i = 0; i < Math.round(ms * .12); i++) { clock.t += 1000 / 120; if (each) each(i); d.tick(1 / 120); const a = card1.step(), b = d.box; for (const [n, p, q] of [['x', a[0], b.x], ['w', a[2], b.w], ['h', a[3], b.h], ['up', a[4] * 60, d.up.x * 60], ['letters', a[5] * 20, d.pull * 20]]) { W.most = Math.max(W.most, Math.abs(p - q)); assert.ok(Math.abs(p - q) < .35, `${n} at ${i}: the card ${p.toFixed(2)}, the library ${q.toFixed(2)}`); } } } };
    return W; };
  const a = world(43.5, 82.1); a.down(); a.aim(108.8, 84.8); a.lift(true); a.run(70); a.up(); a.go(108.8, 84.8); a.run(900); near(a.d.up.x, 0, .001); near(a.d.box.x, 108.8, .3);
  a.go(333.2, 96.5); a.run(1100); near(a.d.box.w, 96.5, .6, 'and as wide as its tab');
  const h = world(43.5, 82.1); h.down(); h.lift(true); h.run(600); near(h.d.box.h, 74.78, .15, 'held: the whole lens'); h.it.p.moved = true; let n = 0; const carry = () => { n++; h.aim(43.5 + n * 4, 82.1 + n * .2, true); }; h.run(230, carry); near(h.d.box.h, 62.44, .35, 'flattened during a 480 px/s sweep'); h.run(270, carry); h.run(350); assert.ok(h.d.box.h > 72, 'swollen as it stops'); h.up(); h.go(333.2, 96.5); h.run(1200); near(h.d.box.h, 59, .3); near(h.d.box.x, 333.2, .3);
});

test('a row\'s drop does not grow narrower than its word, in the page\'s count and in the card\'s', () => {
  assert.match(fn('lgxSkin'), /if\(!nav && b\.w < w\)\{ b\.x \+= \(this\.x\.x - b\.x\) \* \.75; b\.w = w - \(w - b\.w\) \* \.25; \}/);
  const clock = { t: 0 }, go = row => { const k = card('lgxCard', clock), z = v => [v, v, 0]; k.on({ k: 'up', id: 1, r: 18, land: 0, p: 0, age: 0, o: { row, speed: 28, stretch: 1, scale: 1, grow: .16, wide: 1.33, axis: 'x', smear: 1, part: 1, night: 0, more: 0, veil: 1, pill: [0, 0, 0, 0], split: 0, depth: 9, still: 1 }, s: { x: z(53), y: z(23), ex: z(0), ey: z(0), w: z(98), h: z(38), up: z(0) } });
    k.on({ k: 'aim', x: 210, y: 23, w: 91.5, h: 38, r: 18, hand: false, p: 0 }); k.on({ k: 'lift', on: true }); k.on({ k: 'land', v: 4 }); let least = 999; for (let i = 0; i < 90; i++) { const a = k.step(); if (i > 36) least = Math.min(least, a[2]); } return least; };
  assert.ok(go(false) < 86, 'as the film\'s bar has it: ' + go(false)); assert.ok(go(true) > 88.5, 'a row: ' + go(true));
});

test('the pill\'s card steps as the page\'s ball does; it is told where to, how tight, and whether it is held', () => {
  const clock = { t: 0 }, c = vm.createContext({ Math, clamp: (v, a, b) => Math.min(b, Math.max(a, v)) }); vm.runInContext(cut('const CT = { rest:', '\n') + '\n' + fn('ctSpring') + fn('ctBall') + '\nthis.CT = CT; this.ball = ctBall; this.spring = ctSpring;', c);
  for (const [kind, way, start] of [[0, 24, 20], [1, 330, 3]]) for (const liquid of [true, false]) {
    const b = c.ball({}, kind ? .4 : 0, liquid), edge = c.spring(0, 300, .62); b.way = way; if (kind) { b.go.tune(900, 1); b.all.push(edge); } const k = card('ctCard', clock), s = a => [a.x, a.to, a.v, a.f, a.b];
    k.on({ k: 'up', held: 0, s: { go: s(b.go), size: s(b.size), clear: s(b.clear), wave: s(b.wave), edge: s(edge) }, o: { id: 4, w: 9, h: 9, ct: c.CT, kind, W: 64, H: 28, mid: 14, start, way, liquid, still: 1, u: {} } }); assert.equal(k.said.at(-1).up, 4);
    const tell = () => k.on({ k: 'to', to: b.go.to, f: b.go.f, b: b.go.b, edge: edge.to, held: b.held ? 1 : 0, liquid }), run = n => { for (let i = 0; i < n; i++) { for (let q = 0; q < 4; q++) b.step(1 / 480); const a = k.step(); [b.go.x, b.size.x, b.clear.x, b.wave.x, edge.x].forEach((v, j) => assert.ok(Math.abs(v - a[j]) < 1e-6, `${kind} ${liquid} ${j}: ${v} ${a[j]}`)); if (!kind) assert.equal(a[4], 0); } };
    b.held = true; tell(); run(20); near(b.size.x, liquid ? 36 : 26, 6); b.go.tune(kind ? 5000 : 2400, 1); b.go.to = 1; if (kind) edge.to = 9; tell(); run(30); b.held = false; b.go.tune(kind ? 900 : 380, kind ? 1 : .8); b.go.to = kind ? .7 : 1; edge.to = 0; tell(); run(200); near(b.size.x, 24, .2); near(b.clear.x, 0, .01); near(k.gl.B[0], start + b.go.to * way, .2, 'and lies where it was let go');
  }
});

test('the letters and the page bend in the picture as in the library\'s maps; its shades are the CSS\'s', () => {
  const g = cut('const LGX_GLSL = `', '`;'), js = (name, args) => { const i = g.indexOf(`float ${name}(`), t = g.slice(g.indexOf('{', i) + 1, g.indexOf('\n', i)); return `function ${name}(${args}){${t.slice(0, t.lastIndexOf('}')).replace(/\bfloat\b/g, 'var')}}`; };
  const c = vm.createContext({ E: { w: 9 } }); vm.runInContext('var { sqrt, min, max, cos, sin } = Math, clamp = (v, a, b) => min(b, max(a, v));\n' + js('snell', 'h, a, depth, gap') + '\n' + js('letters', 'd') + '\n' + js('page', 'd') + '\n' + part('var profiles = {', '\n// src/field.js') + '\nthis.f = { letters, page, bendTable };', c); const { letters, page, bendTable } = c.f;
  const own = /glass = \(scale, most\) => \(\{ bezel: Math\.min\(([\d.]+) \* scale, most\), depth: ([\d.]+) \* scale, gap: ([\d.]+) \* scale, ior: 1\.5, profile: "round", most: 13 \* scale/.exec(lib.slice(lib.indexOf('READINGS = [[')))
  const L = bendTable({ bezel: +own[1], depth: +own[2], gap: +own[3], ior: 1.5, profile: 'round', most: 13 }), P = bendTable({ bezel: 14, depth: 9, gap: 22, ior: 1.5, profile: 'lip' });
  for (let d = .5; d < 15; d += .5) { near(letters(d), L.at(d), .06, 'letters at ' + d); near(page(d), P.at(d), .06, 'the page at ' + d); }
  assert.match(lib, /\n  bezel: 14,\n  depth: 9,\n  gap: 22,\n  ior: 1\.5,\n  profile: "lip",/, 'the drop\'s own lens');
  // the strip over the bar .055 of the ink at 6 px, the light of the foot .16, .5: the gradients of .lgx-shade (the other shades and the plate are read off the page as they are)
  const css = cut('.lgx-shade{position:absolute;', '\n:root[data-theme="dark"] .lgx-shade{'); assert.match(css, /rgba\(20,28,40,0\) 1\.8px,rgba\(20,28,40,calc\(\.055 \* var\(--lgdk,1\)\)\) 6px,rgba\(20,28,40,0\) 7px\)/); assert.match(g, /\.055\*K\.x\*\(t<6\.\?clamp\(\(t-1\.8\)\/4\.2,0\.,1\.\):clamp\(7\.-t,0\.,1\.\)\)/); assert.match(css, /calc\(\.16 \* var\(--lgh,1\)\)\) 0,rgba\(20,28,40,calc\(\.008 \* var\(--lgdk,1\)\)\) 6\.2px,rgba\(255,255,255,calc\(\.5 \* var\(--lgh,1\)\)\) 7\.2px,rgba\(255,255,255,calc\(\.5 \* var\(--lgh,1\)\)\) 16px,rgba\(255,255,255,0\) 34px/); assert.match(g, /hi=vec4\(\.5\*K\.y\),lo=vec4\(INK,1\.\)\*\.008\*K\.x;a=b<6\.2\?mix\(vec4\(\.16\*K\.y\),lo,b\/6\.2\):b<7\.2\?mix\(lo,hi,b-6\.2\):hi\*clamp\(\(34\.-b\)\/18\.,0\.,1\.\)/);
  // the colours part: every channel's readings make one
  const R = [...g.matchAll(/vec3\((\.?\d*\.?\d*),(\.?\d*\.?\d*),(\.?\d*\.?\d*)\)/g)].map(m => m.slice(1).map(Number)).filter(v => v.every(x => x <= .4)).slice(0, 8); assert.equal(R.length, 8); for (const j of [0, 1, 2]) near(R.reduce((a, v) => a + v[j], 0), 1, .001);
  const z = cut('const LGX_GL = ', '\n'); near(+/icon: ([\d.]+)/.exec(z)[1], 1.17, .001, 'the film\'s icon'); near(+/word: ([\d.]+)/.exec(z)[1], 1.11, .011, 'and its caption');
});

test('a card is made in a worker, on the page\'s own thread in the Android app, or not at all; one that gives no word is not waited for', () => {
  const world = (o = {}) => { const timers = [], W = { workers: [], timers }; class Worker { constructor(u) { this.u = u; this.sent = []; W.workers.push(this); } postMessage(m) { this.sent.push(m); } } class HTMLCanvasElement { transferControlToOffscreen() { return { far: true }; } }
    const c = vm.createContext({ console: { warn() {} }, setTimeout: (f, ms) => { timers.push([f, ms]); return timers.length; }, navigator: { userAgent: o.ua || 'Chrome/140' }, localStorage: { getItem: () => o.card || null }, HTMLCanvasElement, document: { createElement: () => new HTMLCanvasElement() }, URL: { createObjectURL: b => b, revokeObjectURL() {} }, Blob: class { constructor(p) { this.text = p.join(''); } }, ...(o.none ? {} : { OffscreenCanvas: class {} }), ...(o.noworker ? {} : { Worker }) });
    vm.runInContext(cut('function cardGl(', '\nfunction cardMake(') + '\n' + fn('cardMake') + '\nthis.make = cardMake; this.engine = function(post, GLSL){ this.eng = post; return m => { (globalThis.got = globalThis.got || []).push(m); globalThis.post = post; }; };', c); W.c = c; W.g = c.make(c.engine, 'GL'); return W; };
  const w = world(); assert.equal(w.g.here, false); assert.equal(w.workers.length, 1); assert.equal(w.g.ok, null); assert.deepEqual([w.workers[0].sent[0].k, w.workers[0].sent[0].c.far], ['init', true]); assert.match(w.workers[0].u.text, /^const cardGl=function cardGl\(/); assert.match(w.workers[0].u.text, /onmessage=e=>on\(e\.data\)$/);
  let made = 0, lost = 0, up = []; w.g.made = () => made++; w.g.lost = () => lost++; w.g.up = n => up.push(n); const say = m => w.workers[0].onmessage({ data: m }); w.g.key = 'old'; say({ ok: true }); assert.deepEqual([w.g.ok, w.g.key, made], [true, '', 1]); say({ up: 7 }); assert.deepEqual(up, [7]); say({ ok: false }); assert.deepEqual([w.g.ok, lost], [false, 1], 'the card took it back'); say({ ok: true }); assert.equal(w.g.ok, true, 'and gave it again');
  const q = world(); q.g.lost = () => { q.lost = true; }; q.timers.find(t => t[1] === 6000)[0](); assert.equal(q.g.ok, false); assert.ok(q.lost);
  for (const ua of ['Mozilla/5.0 (Linux; Android 15; CPH2653 Build/AP3A; wv) Chrome/140 Mobile', 'Chrome/140 XAUCOREApp/1.1.2']) { const a = world({ ua }); assert.equal(a.g.here, true); assert.equal(a.workers.length, 0); assert.equal(a.c.got[0].k, 'init'); a.c.post({ ok: true }); assert.equal(a.g.ok, true); }
  assert.equal(world({ ua: 'x; wv) y', card: 'worker' }).g.here, false, 'a device can be set to try the other one'); assert.equal(world({ card: 'page' }).g.here, true); assert.equal(world({ noworker: true }).g.here, true); assert.equal(world({ none: true }).g.ok, false);
});

// a bar or a row with the library's tabs in short, and its card: what is said to it, what the page's own layers look like meanwhile
const stage = (o = {}) => {
  const W = { sent: [], own: [], timers: [], raf: [], now: 1000, sheet: 0 }, El = class { constructor(cls = '') { this.cls = new Set(cls.split(' ').filter(Boolean)); this.dataset = {}; this.style = {}; this.kids = []; this.on = {}; this.isConnected = true; const s = this.cls; this.classList = { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c) }; }
    setAttribute() {} append(e) { this.kids.push(e); e.parentNode = this; } addEventListener(n, f) { (this.on[n] ||= []).push(f); } fire(n, e = {}) { const ev = { target: this, isTrusted: true, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...e }; for (const f of this.on[n] || []) { f(ev); if (ev.stopped) break; } return ev; } closest(s) { return s === 'button' && this.button ? this : null; } contains(e) { return e === this; } click() { W.clicked = (W.clicked || []).concat(this.name); (W.host.on.click || []).forEach(f => f({ target: this, isTrusted: false, defaultPrevented: false })); } };
  const host = W.host = new El(o.row ? 'subtabs' : 'bottomnav'), tabs = [0, 1, 2].map(i => { const b = new El(); b.button = true; b.name = 'tab ' + i; return { el: b, x: i * 100, y: 2, w: 90, h: 59 }; }), sp = (x, to = x) => ({ x, to, v: 0 });
  const g = W.g = { ok: true, here: !!o.here, id: 0, key: '', send: m => { W.sent.push(m); if (m.k === 'up' && o.here) g.up(m.id); } };
  const d = W.d = { way: 'live', placed: true, axis: 'x', radius: 29.5, now: { W: 90, H: 72, lens: null, z: 1 }, el: new El(), bent: new El(), rest: new El(), o: { rainbow: 1, scale: 1 }, held: 0, m: { x: sp(45), y: sp(31), ex: sp(0), ey: sp(0), box: (w, h) => ({ x: d.m.x.x, y: 31, w, h }) }, w: sp(90), h: sp(59), up: sp(0), gain: { x: 8, y: 6 }, busy: false, get left() { return Math.abs(this.m.x.x - this.m.x.to); },
    draw() { W.own.push('draw'); }, onframe(r, k) { it.frame(r, k); }, aim(q) { this.m.x.to = q.x + q.w / 2; this.w.to = q.w; }, lift(on) { this.up.to = on ? 1 : 0; }, jump() { this.m.x.x = this.m.x.to; }, lensFor() { W.own.push('lens'); return {}; }, warm() { W.own.push('warm'); }, gainOf: () => ({ x: 8, y: 6 }), printed(v) { W.own.push('printed ' + v); } };
  const it = W.it = { el: host, items: tabs, on: 0, p: null, landing: 0, drop: d, dead: false, live() { if (host.dataset.lgLive === '') return; this.print(); host.dataset.lgLive = ''; }, settle() { if (host.dataset.lgLive === '') host.dataset.lgLive = 'done'; }, print() { W.own.push('print'); }, refresh() { W.own.push('refresh'); }, go(i) { this.on = i; this.live(); d.aim(tabs[i]); d.lift(true); this.landing = 3; return this; }, grab() { const p = this.p; p.on = true; this.live(); d.lift(true); this.landing = 0; d.aim(tabs[p.i]); }, release(i) { W.own.push('release ' + i); }, land() { d.lift(false); }, frame() { W.own.push('frame'); }, destroy() { W.own.push('destroy'); } };
  const c = vm.createContext({ Math, Object, console: { warn() {} }, performance: { now: () => W.now }, setTimeout: (f, ms) => { W.timers.push({ f, ms }); return W.timers.length; }, clearTimeout: i => { if (W.timers[i - 1]) W.timers[i - 1].f = null; }, requestAnimationFrame: f => { W.raf.push(f); return W.raf.length; }, cancelAnimationFrame: i => { W.raf[i - 1] = null; }, window: {}, document: { createElement: () => new El() }, lgxGl: row => { W.which = row; return g; }, ctHole: () => 'hole',
    lgxGlLay: () => { W.laid = (W.laid || 0) + 1; return { k: 'look', u: { B: [300, 64] }, o: { a: 1 }, ...(o.pic ? { pic: 'P' } : {}) }; } });
  vm.runInContext(cut('const LGX_FLY_MS', '\n') + '\n' + fn('lgxFlown') + fn('lgxGlSkin') + '\nthis.skin = lgxGlSkin;', c); c.skin(it, host); W.say = () => W.sent.splice(0).map(m => m.k + (m.k === 'land' ? m.v : m.k === 'lift' ? +m.on : m.k === 'aim' ? ' ' + m.x : m.k === 'up' ? (m.keep ? ' on' : '') : '')).join(', '); W.ds = () => ['lgxWait', 'lgxGl'].filter(k => k in host.dataset).join(); W.tick = ms => { W.now += ms; W.raf.splice(0).forEach(f => f && f(W.now)); }; W.due = ms => { for (const t of [...W.timers]) if (t.f && t.ms === ms) { const f = t.f; t.f = null; f(); } }; return W; };

test('the canvas and the bar\'s own layers change places in one frame, there and back; the library prepares nothing for a drop it does not draw', () => {
  const W = stage(), { it, d, host } = W; assert.equal(W.which, false, 'the bar\'s own card'); assert.equal(host.kids[0].className, 'lgx-gl'); it.print(); d.warm([]); assert.deepEqual(W.own, [], 'no print, no lenses ahead'); d.lensFor(90, 60, 30, 90); assert.deepEqual(W.own, [], 'one lens will do');
  it.p = { i: 1, on: false, moved: false, trail: [[W.now]] }; it.grab(); assert.equal(W.say(), 'look, up, lift1, aim 145, land0'); assert.equal(W.ds(), 'lgxWait', 'until its picture is there the page\'s own is'); assert.equal(it.items[0].el.dataset.lgxHere, '', 'in the colour of the tab the pill lies on'); assert.deepEqual(W.own, []);
  W.g.up(99); assert.equal(W.ds(), 'lgxWait', 'another one\'s word'); W.g.up(1); assert.equal(W.ds(), 'lgxGl'); assert.ok(!('lgxHere' in it.items[0].el.dataset)); d.draw(); assert.deepEqual(W.own, [], 'nothing of the layers is drawn meanwhile');
  it.p = null; it.release(1, {}); it.go(1); assert.equal(W.say(), 'land0, aim 145, lift1, land3'); d.m.x.x = 144; d.draw(); d.draw(); assert.equal(it.landing, 0); assert.equal(W.say(), 'lift0', 'the page\'s own count of it lands too');
  it.settle(); assert.equal(W.ds(), ''); assert.deepEqual(W.own.filter(v => v !== 'release 1'), ['draw'], 'the pill laid where it is, in the same task'); assert.equal(W.say(), 'down'); it.settle(); assert.equal(W.own.filter(v => v === 'draw').length, 1);
  assert.match(html, /\[data-lgx-gl\]>:is\(\.nav-neutral,\.nav-shadow,\.lg-pill,\.lgx-shade\),\.lgx-row\[data-lgx-gl\]>button,\[data-lgx-gl\]>\.lg-pane>:is\(\.lg-tint,\.lg-light\)\{opacity:0!important\}\n/, 'they only step back: they keep their place and take the finger'); assert.match(html, /\n\.lgx-gl\{[^}]*visibility:hidden;[^}]*\}\n\[data-lgx-gl\]>\.lgx-gl\{visibility:visible\}\n/);
});

test('a bar made anew in the middle of a flight goes on with the picture there is; one that is gone for good stops its card; a card that is taken back leaves the page\'s own way', () => {
  const W = stage(), { it } = W; it.go(1); W.g.up(1); W.say(); it.destroy(); assert.equal(W.g.up, null); W.now += 30; W.host.dataset = {}; it.go(2); assert.match(W.say(), /^look, up on, /); assert.equal(W.ds(), 'lgxGl', 'no frame without a drop'); W.due(600); assert.equal(W.say(), '', 'it was asked for again'); it.settle(); W.say();
  it.go(1); W.g.up(3); W.say(); it.destroy(); W.due(600); assert.equal(W.say(), 'down');
  const L = stage(); L.it.go(1); L.g.up(1); L.own.length = 0; L.g.ok = false; L.g.lost(); assert.equal(L.ds(), ''); assert.deepEqual(L.own, ['print', 'printed true', 'draw'], 'the labels are printed after all and the drop is where it was'); L.own.length = 0; L.d.draw(); L.it.print(); assert.deepEqual(L.own, ['draw', 'print']); L.it.settle(); L.it.go(2); assert.ok(!('lgxWait' in L.host.dataset), 'and so it goes on');
  const T = stage({ row: true }); T.it.go(1); T.g.up(1); T.own.length = 0; T.g.lost(true); assert.equal(T.ds(), ''); assert.equal(T.d.up.to, 0); assert.equal(T.d.left, 0, 'another row wants the card: it lies down at once'); assert.equal(T.host.dataset.lgLive, 'done'); assert.ok(!T.own.includes('print'));
});

test('a row gives itself to the card at the touch, sets off before the button builds the page, and takes itself back from a scroll', () => {
  const W = stage({ row: true }), { host, it } = W, b = it.items[2].el; assert.equal(W.which, true, 'the rows\' card'); host.fire('pointerdown', { button: 0, target: b }); assert.equal(W.say(), 'look, up'); W.g.up(1); assert.equal(W.ds(), 'lgxGl'); assert.equal(it.on, 0, 'nothing is lifted yet');
  host.fire('pointercancel'); assert.equal(W.ds(), '', 'a scroll'); assert.equal(W.say(), 'down'); host.fire('pointerdown', { button: 0, target: b }); W.g.up(2); host.fire('pointerup'); W.say(); host.fire('click', { target: b }); assert.equal(it.on, 2); assert.match(W.say(), /^aim 245, lift1, /); W.due(260); assert.equal(W.ds(), 'lgxGl', 'it flies'); it.settle(); assert.equal(W.ds(), '');
  host.dataset = {}; host.fire('pointerdown', { button: 0, target: b }); host.fire('pointerup'); W.due(260); assert.equal(W.ds(), '', 'nothing came of it');
  // the labels are printed ahead, but not over another row's drop that is up on the same card
  W.say(); it.p = null; it.refresh(); W.g.lost = () => {}; W.due(180); assert.equal(W.say(), '', 'the card is another row\'s now'); W.g.lost = null; W.due(180); assert.equal(W.say(), 'look');
});

test('on the page\'s own thread a tap\'s page waits for its drop, a tenth of a second at most; another touch takes its place; a click of the page\'s own does not wait', () => {
  const W = stage({ here: true }), { host, it, d } = W, b = it.items[1].el; host.fire('pointerdown', { button: 0, target: b }); it.go(1); assert.equal(W.ds(), 'lgxGl', 'its picture is there in the same breath');
  const e = host.fire('click', { target: b }); assert.ok(e.stopped && e.defaultPrevented, 'kept'); W.tick(16); assert.equal(W.clicked, undefined); d.m.x.x = 139; W.tick(16); assert.deepEqual(W.clicked, ['tab 1'], 'nearly there: made again'); W.clicked = undefined;
  d.m.x.x = 45; host.fire('click', { target: b }); W.tick(60); assert.equal(W.clicked, undefined); W.tick(40); assert.deepEqual(W.clicked, ['tab 1'], 'however slow'); W.clicked = undefined;
  d.m.x.x = 45; host.fire('click', { target: b }); host.fire('pointerdown', { button: 0, target: it.items[2].el }); W.tick(200); assert.equal(W.clicked, undefined, 'the second touch is meant'); d.m.x.x = 145; assert.equal(host.fire('click', { target: b }).stopped, false, 'there already'); d.m.x.x = 45; assert.equal(host.fire('click', { target: b, isTrusted: false }).stopped, false);
  assert.equal(stage().host.on.click, undefined, 'with a worker nothing waits');
});

test('a dial of the glass changes the open window under the finger, the whole page in a pause and at the end; what is dear is told less often, the last value always', () => {
  const timers = [], mk = n => ({ n, isConnected: true, style: { v: new Map(), setProperty(k, v) { this.v.set(k, v); }, removeProperty(k) { this.v.delete(k); }, getPropertyValue(k) { return this.v.get(k) || ''; } } }), root = mk('html'), win = mk('window');
  const c = vm.createContext({ document: { documentElement: root }, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: i => { if (timers[i - 1]) timers[i - 1].f = null; } }); vm.runInContext(cut('const LG_DIALS = ', '\n') + '\nvar _lgWin;\n' + fn('lgVars') + fn('lgUnder') + '\nthis.vars = lgVars; this.under = lgUnder;', c);
  const saved = [], [move, end] = c.under(win, (v, save) => { c.vars().setProperty('--lgb', v); if (save) saved.push(v); }); move(10); move(12); assert.equal(win.style.v.get('--lgb'), 12); assert.equal(root.style.v.size, 0, 'the page is left alone'); const p = timers.at(-1); assert.ok(p.ms >= 300); p.f(); assert.equal(root.style.v.get('--lgb'), 12); assert.equal(win.style.v.size, 0); assert.deepEqual(saved, []);
  move(20); end(21); assert.equal(root.style.v.get('--lgb'), 21); assert.equal(win.style.v.size, 0, 'nothing of it stays on the window'); assert.deepEqual(saved, [21]); assert.equal(timers.at(-1).f, null);
  for (const f of ['applyTint', 'applyClarity', 'lgUiApply']) assert.match(fn(f), /st = lgVars\(\)/, f); assert.equal([...html.matchAll(/\.\.\.lgUnder\(modalEl, apply\)\)/g)].length, 3); assert.match(fn('lgxNavSoon').replace(/\n/g, ''), /handBusy\(\)\)\{ _lgxT = setTimeout\(on, 200\); return; \}/);
  // «Тиков в секунду»: the market is written once, as the slider is let go
  assert.match(html, /lgsBind\(sld, \(S\.market\.ticksPerSecond - \.1\) \* 10, n => apply\(\(n \+ 1\) \/ 10, true\), n => apply\(\(n \+ 1\) \/ 10\), 199, 1\)/); assert.match(html, /\n      if\(!moving\) save\(\);/);
});

test('the whole market is not written nor sent under a finger, but it is within eight seconds, and at once when it must', () => {
  const W = { now: 1e6, perf: 5000, q: [] }, c = vm.createContext({ Date: { now: () => W.now }, performance: { now: () => W.perf }, setTimeout: (f, ms) => { W.q.push([f, ms]); return 1; }, CALMQ: { hand: -1e9 }, _xcPtrs: new Map(), Math }); vm.runInContext(fn('handBusy') + cut('function handFree(', '\n') + '\nthis.busy = handBusy; this.free = handFree;', c); let done = 0; const go = ms => { W.now += ms; W.perf += ms; const q = W.q.splice(0); q.forEach(([f]) => f()); };
  c.free(() => done++); assert.equal(done, 1); c._xcPtrs.set(1, W.now); c.free(() => done++); assert.equal(done, 1); for (let i = 0; i < 10; i++) go(150); assert.equal(done, 1, 'the finger is down'); c._xcPtrs.clear(); c.CALMQ.hand = W.perf; go(150); assert.equal(done, 1, 'and just off it'); go(400); assert.equal(done, 2);
  c._xcPtrs.set(1, W.now); c.free(() => done++); let n = 0; while (done === 2 && n++ < 80) { c.CALMQ.hand = W.perf; go(150); } near(n * .15, 8, .4, 'tapped without end');
  assert.match(html, /_idle\(\(\)=> typeof handFree === "function" \? handFree\(\(\) => xcKeep\(still\)\) : xcKeep\(still\), still \? 800 : 120\);/); const p = cut('function xcPushState(force, calm){', '\n}\n'); assert.match(p, /if\(force\)\{ go\(\); return; \}\n  let held = 0; const free = /); assert.match(p, /XC\._pushT = setTimeout\(free, 3500\)/); assert.match(p, /XC\._pushMax = setTimeout\(free, wait\)/); assert.match(html, /if\(!still && typeof xcBeatBooks === "function"\) xcBeatBooks\(\);/, 'a trade is told at once');
});
