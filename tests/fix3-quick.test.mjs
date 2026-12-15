// The quick picks' drop (2026-12-15, the owner's video u1215: «стекло должно быть похожим на то у нас работает нижняя
// плашка»): the bottom bar's drop scaled to the row - it fits the row, holds its value whole, flies a tap on the bar's
// keyframes, settles quickly after a release and bends its labels through the very graph of the bar's lens.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const upto = (start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Source section exists: ${start}`);
  return html.slice(a, b + end.length);
};
const before = (start, end) => { const s = upto(start, end); return s.slice(0, s.length - end.length); };
const quick = before('// Keep the resting capsule on the committed value.', '/* THE DROP UNDER THE FINGER IN A MENU');
const helpers = [
  upto('const clamp = (x,a,b)=>', '\n'), upto('MO.steps = dt =>', '\n'),
  upto('const NAV_MO = Object.freeze({', '});'), upto('const NAV_HOP = Object.freeze({', '});'),
  upto('const NAV_LIFT = Object.freeze(', '\n'), upto('const NAV_TAP_X = [', '\n'), upto('const NAV_TAP_W = [', '\n'), upto('const NAV_TAP_H = [', '\n'),
  upto('function navSample(values, f){', '\n}'), upto('function navDragShape(dt, lifted, state = NB){', '\n}'), upto('const navEaseTo = ', '\n'),
  upto('const NAV_OPTICS = Object.freeze({', '});'), upto('const _navLensMaps = {};', '\n'), upto('function navLensMap(gamma){', '\n}'),
].join('\n');

class Style {
  constructor(){ for(const k of ['filter', 'transform', 'width', 'height', 'opacity', 'clipPath']) this[k] = ''; }
  setProperty(k, v){ this[k] = String(v); }
  getPropertyValue(k){ return this[k] || ''; }
  removeProperty(k){ delete this[k]; }
}
class ClassList {
  constructor(){ this.set = new Set(); }
  add(c){ this.set.add(c); } remove(c){ this.set.delete(c); } contains(c){ return this.set.has(c); }
  toggle(c, on){ if(on === undefined) on = !this.set.has(c); if(on) this.set.add(c); else this.set.delete(c); return on; }
}
class El {
  constructor(tag){ this.tag = tag; this.attrs = new Map(); this.children = []; this.style = new Style(); this.classList = new ClassList(); this.dataset = {}; this.on = {}; this.isConnected = true; this.is = []; }
  setAttribute(k, v){ this.attrs.set(k, String(v)); }
  getAttribute(k){ return this.attrs.has(k) ? this.attrs.get(k) : null; }
  appendChild(n){ this.children.push(n); return n; }
  replaceChildren(...n){ this.children = n; }
  addEventListener(t, f){ (this.on[t] ||= []).push(f); }
  fire(t, e){ for(const f of this.on[t] || []) f(e); }
  matches(sel){ return this.is.includes(sel); }
  closest(sel){ return sel === 'button' && this.tag === 'button' ? this : null; }
  querySelector(sel){
    const m = sel.match(/^\[result="([^"]+)"\]$/);
    return m ? this.children.find(n => n.getAttribute('result') === m[1]) || null : this.querySelectorAll(sel)[0] || null;
  }
  querySelectorAll(sel){
    if(sel === ':scope > button') return this.buttons || [];
    if(this.rows) return this.rows;
    return this.children.filter(n => n.tag === sel);
  }
  setPointerCapture(){}
}

// the lots row as the phone lays it out (412 px wide, the capture's geometry): 7 values in a 360 × 40 capsule
const LOTS = [['0.01', .01, 51.65625, 45.3125, 30], ['0.10', .1, 96.9765625, 45.328125, 31], ['0.50', .5, 142.296875, 45.3125, 31],
  ['1.00', 1, 187.609375, 45.3125, 31], ['5.00', 5, 232.921875, 45.3125, 31], ['10.00', 10, 282.4375, 53.71875, 39], ['MAX 30', 'max', 346.1484375, 73.703125, 56]];
function harness({ lot = .1, kind = 'lots', soft = false } = {}){
  const T = { now: 1000 }, images = [], clicks = [];
  let queued = null;
  const defs = new El('defs');
  const ctx = {
    Math, console, Object, Array, Number, String, JSON, Set, Map, Float32Array, Uint8ClampedArray,
    S: { ui: { lot } }, VS: () => ({ maxLot: 30 }),
    MO: { soft, dt0: 1 / 60 }, LG_LENS: true, LG_UI: { refract: 1 }, LGQ: { r: 2.155 }, DISP: { on: true, drops: true, str: 50 },
    glassOn: () => true, lgDefsReady(){}, _lgDefs: defs,
    moAdd: fn => { queued = fn; },
    performance: { now: () => T.now },
    window: { addEventListener(){}, removeEventListener(){} },
    CSS: { supports: () => true }, matchMedia: () => ({ matches: false }),
    Image: class { constructor(){ images.push(this); } },
    getComputedStyle: el => ({ fontWeight: '600', fontSize: '13px', lineHeight: '34px', fontFamily: 'Inter', letterSpacing: 'normal',
      getPropertyValue: k => k === '--mq-hole' ? '#fff' : '' }),
  };
  const box = new El('div');
  box.is = kind === 'lots' ? ['.miniquick'] : ['.af-quick'];
  box.getBoundingClientRect = () => ({ left: 26, top: 289, width: 360, height: 40 });
  box.offsetWidth = 360; box.offsetHeight = 40;
  box.buttons = LOTS.map(([text, v, cx, w, tw]) => {
    const b = new El('button');
    b.textContent = text; b.tw = tw; b.value = v;
    if(kind === 'lots') b.dataset.lot = v === 'max' ? 'max' : String(v); else b.dataset.afq = String(v);
    b.getBoundingClientRect = () => ({ left: cx - w / 2, top: 292, width: w, height: 34 });
    b.click = () => { clicks.push(text); if(kind === 'lots'){ ctx.S.ui.lot = v === 'max' ? 30 : v; ctx.mqMarkLots(); } };
    return b;
  });
  const root = new El('root'); root.rows = [box];
  ctx.document = {
    createElement: tag => tag === 'canvas'
      ? { width: 0, height: 0, getContext: () => ({ createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData(){} }), toDataURL: () => 'data:image/png;base64,MAP' }
      : new El(tag),
    createElementNS: (_, tag) => new El(tag),
    createRange: () => ({ selectNodeContents(b){ this.b = b; }, getBoundingClientRect(){ return { width: this.b.tw }; } }),
    querySelectorAll: sel => sel === '.miniquick.mq-track' && kind === 'lots' ? [box] : [],
  };
  vm.createContext(ctx);
  vm.runInContext(helpers + '\n' + quick + '\nObject.assign(globalThis,{quickLens,mqMarkLots,mqOptics,mqLens,mqPaint,mqFrame,_mq,NAV_OPTICS,NAV_TAP_X,navSample});Object.defineProperty(globalThis,"mqOpt",{get:()=>_mqOpt});', ctx);
  ctx.quickLens(root);
  const s = box._mqSt;
  const frame = ms => { T.now += ms; const fn = queued; queued = null; if(fn) fn(T.now); };
  const ev = (i, dx = 0) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: LOTS[i][2] + dx, clientY: 309, target: box.buttons[i] });
  const lens = () => {
    const m = (s.lens.style.transform || '').match(/translate\(([-\d.]+)px,([-\d.]+)px\)/) || [0, 0, 0];
    return { x: +m[1], y: +m[2], w: parseFloat(s.lens.style.width), h: parseFloat(s.lens.style.height), grey: +s.rest.style.opacity, glass: +s.lens.style.opacity };
  };
  // the field decodes before the first frame that uses it (mqOptics), as the bar's does
  const optics = () => { ctx.mqOptics(); for(const im of images) im.onload && im.onload(); return ctx.mqOptics(); };
  return { optics, ctx, s, box, T, frame, ev, lens, clicks, images, defs, moving: () => box.classList.contains('mq-moving'), running: () => ctx._mq.has(s) };
}
const DT = 1000 / 120;

test('quick picks: the old stretched backdrop lens and the canvas copy are gone from the drop', () => {
  assert.ok(!/_lgStretch|lgGlass\(|getImageData|putImageData|mqRefract|mqCacheInk/.test(quick));
  assert.ok(quick.includes('url(#xc-mq-optics)'));
});

test('quick picks: the row bends its labels through the bottom bar\'s own fifteen primitives', () => {
  // the bar's filter, bound as nav-optics-original.test.mjs binds it
  const start = html.indexOf('const NAV_OPTICS ='), end = html.indexOf('function navBind(bar){', start);
  const El2 = El, defs = new El2('defs'), source = new El2('source'), bar = new El2('bar');
  bar.clientWidth = 384; bar.clientHeight = 64; bar.querySelector = s => s === '.nr-optics' ? source : null;
  const images = [], nav = { Math, LG_LENS: true, LG_UI: { refract: 1 }, LGQ: { r: 2.155 }, DISP: { on: true, drops: true, str: 50 },
    NB: { clear: 1, opticalEnergy: 0, a: 1, b: 2, lift: 0, optical: null }, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), glassOn: () => true,
    navBox: () => ({ left: 1.2, sx: 1.5, sy: 1 }), navCorner: () => .5, navOval: () => 1, NAV_N: 5, lgDefsReady(){}, _lgDefs: defs,
    Image: class { constructor(){ images.push(this); } },
    document: { getElementById: id => defs.children.find(n => n.getAttribute('id') === id) || null, createElementNS: (_, tag) => new El2(tag),
      createElement: () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData(){} }), toDataURL: () => 'data:image/png;base64,MAP' }) } };
  vm.createContext(nav);
  vm.runInContext(html.slice(start, end) + '\nglobalThis.api={navOpticsBind,navLens};', nav);
  nav.api.navOpticsBind(bar); for(const im of images) im.onload(); nav.api.navLens(1);
  const graph = f => f.children.map(n => [n.tag, ...['result', 'in', 'in2', 'operator', 'mode', 'type', 'xChannelSelector', 'yChannelSelector'].map(a => n.getAttribute(a)),
    n.children.map(c => c.getAttribute('in')).join('+')].join(' '));
  const ours = harness().optics();
  assert.ok(ours, 'decoded field');
  assert.deepEqual(graph(ours.filter), graph(nav.NB.optical.filter));
  assert.equal(ours.filter.getAttribute('filterUnits'), 'userSpaceOnUse');
  assert.equal(ours.image.getAttribute('href'), 'data:image/png;base64,MAP', 'the bar\'s generated field, not a map of its own');
});

test('quick picks: the bar\'s strength, rim and dispersion reach the row\'s lens unchanged', () => {
  const h = harness(), { s, ctx } = h, O = ctx.NAV_OPTICS;
  assert.equal(ctx.mqOptics(), null, 'nothing is bent before the field has decoded (asked for when the row is bound)');
  assert.equal(h.images.length, 1);
  h.optics();
  h.box.fire('pointerdown', h.ev(4));
  Object.assign(s, { clear: 1, en: 0, strain: 0, d: 0, dl: 0 });
  ctx.mqLens(s, 100, 0, 60, 40, 1.15);
  const o = ctx.mqOpt, attr = (n, a) => +n.getAttribute(a);
  const reach = O.reach * s.power, bend = 2 * Math.max(reach * O.gmax * 30, reach * O.gmax * 20);
  assert.ok(Math.abs(attr(o.dm, 'scale') - bend) < 1e-3, 'scale ' + attr(o.dm, 'scale') + ' vs ' + bend);
  assert.ok(Math.abs(attr(o.erode, 'radius') - O.dispersion * O.dispRest * O.lightRim) < 1e-3, 'the pale cyan rim of the bar');
  assert.equal(attr(o.dilate, 'radius'), attr(o.erode, 'radius'));
  const mx = O.mapM / (O.mapW - 2 * O.mapM);
  assert.ok(Math.abs(attr(o.image, 'x') - (100 - 60 * mx)) < 1e-3 && Math.abs(attr(o.image, 'width') - 60 * (1 + 2 * mx)) < 1e-3);
  assert.deepEqual(['x', 'y', 'width', 'height'].map(a => attr(o.filter, a)), [98, -2, 64, 44]);
  assert.equal(s.opt.style.filter, 'url(#xc-mq-optics)');
  assert.equal(s.opt.style['--mqm'], '1.1500', 'each label magnified about its own middle, as the bar\'s tabs');
  ctx.DISP.on = false; ctx.mqLens(s, 101, 0, 60, 40, 1.15); assert.equal(attr(o.erode, 'radius'), 0);
  s.clear = 0; ctx.mqLens(s, 102, 0, 60, 40, 1);
  assert.equal(attr(o.dm, 'scale'), 0, 'no glass, no bend');
  assert.equal(s.opt.style.filter, 'url(#xc-mq-optics)', 'but the filter stays on while the row moves (no filter toggled on an animated layer)');
});

test('quick picks: a tap from rest flies on the bar\'s keyframes, fits the row and hands over to the static pill exactly', () => {
  const h = harness({ lot: .1 }), { s, ctx } = h, from = LOTS[1][2] - 26, to = LOTS[4][2] - 26;
  h.optics();
  h.box.fire('pointerdown', h.ev(4));
  assert.equal(s.opt.style.filter, 'url(#xc-mq-optics)', 'bent from the first frame of the motion');
  const t0 = h.T.now;
  assert.ok(h.moving(), 'the static pill hands over in the press\'s own frame');
  const first = h.lens();
  assert.ok(Math.abs(first.x + first.w / 2 - from) < .01 && Math.abs(first.w - LOTS[1][3]) < .01 && first.grey === 1, 'it starts as the chosen value\'s pill');
  let released = false, stopped = 0, flown = 0;
  for(let i = 0; i < 240; i++){
    if(!released && h.T.now - t0 >= 70){ h.box.fire('pointerup', h.ev(4)); released = true; }
    h.frame(DT);
    const f = (h.T.now - t0) * .03;
    if(f < 15 && s.trip){ flown++; assert.ok(Math.abs(s.c - (from + (to - from) * ctx.navSample(ctx.NAV_TAP_X, f))) < 1e-6, 'frame ' + i); }
    if(!h.moving()){ stopped = h.T.now - t0; break; }
    const L = h.lens();
    assert.ok(L.h <= 40 + 1e-6 && L.h >= 8, 'fits the row: ' + L.h);
    assert.ok(L.x >= -1e-6 && L.x + L.w <= 360 + 1e-6, 'inside the row');
  }
  assert.ok(flown >= 55, 'the whole measured flight (500 ms) is played: ' + flown + ' frames');
  assert.deepEqual(h.clicks, ['5.00']);
  assert.equal(ctx.S.ui.lot, 5);
  assert.ok(stopped > 0 && stopped < 1300, 'settles and stops: ' + stopped + ' ms');
  const L = h.lens();
  assert.ok(Math.abs(L.x - (LOTS[4][2] - 26 - LOTS[4][3] / 2)) < .05 && Math.abs(L.w - LOTS[4][3]) < .05 && Math.abs(L.h - 34) < .05 && Math.abs(L.y - 3) < .05,
    'its last frame is the chosen value\'s pill: ' + JSON.stringify(L));
  assert.ok(L.grey > .98 && L.glass < .02);
  assert.equal(s.opt.style.filter, '', 'still again, the filter comes off');
});

test('quick picks: clear, the drop never cuts the value it carries, landing past it included', () => {
  for(const [lot, to] of [[.1, 4], [.1, 5], [30, 0], [1, 6]]){
    const h = harness({ lot }), { s, ctx } = h, home = LOTS[to][2] - 26, tw = LOTS[to][4];
    h.box.fire('pointerdown', h.ev(to));
    let checked = 0;
    for(let i = 0; i < 200; i++){
      if(i === 8) h.box.fire('pointerup', h.ev(to));
      h.frame(DT);
      if(!h.moving()) break;
      const L = h.lens(), cx = L.x + L.w / 2, k = Math.min(1, s.clear), mag = +s.mm;
      if(Math.abs(cx - home) > .15 * s.unit) continue;          // in flight it passes over two values, as the bar's drop does
      const e = Math.abs(cx - home) + tw * mag / 2;
      assert.ok(e <= L.w / 2 + .05, `${LOTS[to][0]} frame ${i}: the value pokes out of the drop (${e} > ${L.w / 2})`);
      if(k > .9) assert.ok(e <= .75 * L.w / 2 + .05, `${LOTS[to][0]} frame ${i}: clear, the value reaches the rim (${e} / ${L.w / 2})`);
      checked++;
    }
    assert.ok(checked > 20, 'landing frames checked: ' + checked);
  }
});

test('quick picks: a drag holds the bar\'s lifted capsule under the finger, a release settles at once', () => {
  const h = harness({ lot: 1 }), { s } = h, a = LOTS[3][2] - 26, b = LOTS[5][2] - 26;
  h.box.fire('pointerdown', h.ev(3));
  for(let i = 0; i < 8; i++) h.frame(DT);
  for(let k = 1; k <= 36; k++){ h.box.fire('pointermove', { ...h.ev(3), clientX: 26 + a + (b - a) * k / 36 }); h.frame(DT); }
  for(let i = 0; i < 40; i++) h.frame(DT);
  const held = h.lens();
  assert.ok(Math.abs(s.c - b) < .5, 'follows the finger: ' + s.c);
  assert.ok(s.dl > .99 && Math.abs(held.h - 40) < .5, 'lifted, as tall as the row: ' + held.h);
  assert.ok(held.w > LOTS[5][3] * 1.1, 'longer than its pill, as the bar\'s NAV_LIFT capsule');
  h.box.fire('pointerup', { ...h.ev(5) });
  const t0 = h.T.now;
  let near = 0, stopped = 0, maxOff = 0;
  for(let i = 0; i < 200; i++){
    h.frame(DT);
    const off = Math.abs(s.c - b);
    maxOff = Math.max(maxOff, off);
    if(!near && h.lens().h < 34.6 && s.clear < .05) near = h.T.now - t0;
    if(!h.moving()){ stopped = h.T.now - t0; break; }
  }
  assert.deepEqual(h.clicks, ['10.00']);
  assert.ok(maxOff < 1, 'no crawl back across the row: ' + maxOff);
  assert.ok(near > 0 && near < 450, 'deflated and clear within the bar\'s clocks: ' + near + ' ms');
  assert.ok(stopped > 0 && stopped < 1300, 'stops: ' + stopped + ' ms');
});

test('quick picks: a flick released on a value stops on it, never runs on to the next and back', () => {
  const h = harness({ lot: 10 }), { s } = h, a = LOTS[5][2] - 26, b = LOTS[1][2] - 26;
  h.box.fire('pointerdown', h.ev(5));
  for(let i = 0; i < 3; i++) h.frame(DT);
  for(let k = 1; k <= 10; k++){ h.box.fire('pointermove', { ...h.ev(5), clientX: 26 + a + (b - a) * k / 10 }); h.frame(DT); }
  h.box.fire('pointerup', { ...h.ev(1) });
  let far = 0;
  for(let i = 0; i < 200 && h.moving(); i++){ h.frame(DT); far = Math.max(far, b - s.c); }
  assert.deepEqual(h.clicks, ['0.10']);
  assert.ok(far < .3 * s.unit, 'overshoot past 0.10: ' + far.toFixed(1) + ' px');
  assert.ok(!h.moving());
});

test('quick picks: the next gesture starts from the chosen value\'s own pill, whatever the last one left', () => {
  const h = harness({ lot: .1 });
  h.box.fire('pointerdown', h.ev(6));
  for(let i = 0; i < 6; i++) h.frame(DT);
  h.box.fire('pointerup', h.ev(6));
  for(let i = 0; i < 300 && h.moving(); i++) h.frame(DT);
  assert.ok(!h.moving() && h.ctx.S.ui.lot === 30);
  h.T.now += 5000;
  h.ctx.S.ui.lot = .01; h.ctx.mqMarkLots();                       // typed into the field meanwhile
  h.box.fire('pointerdown', h.ev(3));
  const L = h.lens();
  assert.ok(Math.abs(L.w - LOTS[0][3]) < .01 && Math.abs(L.x - (LOTS[0][2] - 26 - LOTS[0][3] / 2)) < .01 && Math.abs(L.h - 34) < .01, JSON.stringify(L));
});

test('quick picks: a custom lot has no chosen value and a row of actions lets the drop go after the click', () => {
  const h = harness({ lot: .3 });
  assert.equal(h.box.buttons.filter(b => b.classList.contains('on')).length, 0, 'a custom lot between presets selects nothing');
  const a = harness({ kind: 'actions' });
  a.box.fire('pointerdown', a.ev(2));
  for(let i = 0; i < 6; i++) a.frame(DT);
  a.box.fire('pointerup', a.ev(2));
  let stopped = 0;
  for(let i = 0; i < 200; i++){ a.frame(DT); if(!a.moving()){ stopped = i; break; } }
  assert.deepEqual(a.clicks, ['0.50']);
  assert.ok(stopped > 0, 'the drop goes');
  assert.equal(a.box.buttons.filter(b => b.classList.contains('on')).length, 0);
  assert.equal(a.s.opt.style.filter, '', 'its filter goes with it');
});

test('quick picks: reduced motion jumps straight to the value, with no glass', () => {
  const h = harness({ lot: .1, soft: true });
  h.box.fire('pointerdown', h.ev(4));
  h.frame(DT);
  assert.ok(Math.abs(h.s.c - (LOTS[4][2] - 26)) < 1e-9);
  h.box.fire('pointerup', h.ev(4));
  for(let i = 0; i < 5 && h.moving(); i++) h.frame(DT);
  assert.ok(!h.moving());
  assert.equal(h.ctx.S.ui.lot, 5);
});
