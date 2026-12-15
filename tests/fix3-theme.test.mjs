// THE THEME SWITCH, ROUND 3 (2026-12-15, user video u1215: «когда меняем тему оформления появляется стекло раньше … должен
// быть плавный переход как в настоящем iOS 27 … ползунок после того как опустили багается … стекло должно быть похожим на
// то у нас работает нижняя плашка»). The real knob engine, smoothSwap and setTheme are taken from public/index.html and run
// against a small fake DOM: one knob that lifts and hops on the bottom bar's NAV_HOP, the dissolve that carries it, the
// toast after the change, and the CSS that keeps the generic press and the double knob away.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Source section exists: ${start}`);
  assert.equal(source.indexOf(start, a + 1), -1, `Source section is unique: ${start}`);
  return source.slice(a, b);
}
const line = start => section(start, '\n');
const CODE = [
  line('const clamp = (x,a,b)=>'),
  'const MO = { dt0: 1 / 60 };', line('MO.sp = (v, x, to, p, dt) =>'), line('MO.steps = dt =>'),
  section('const NAV_MO = Object.freeze({', 'function navLightBar(){'),
  line('const NAV_LIFT = Object.freeze({'), line('const navEaseTo = (x, to, tau, dt) =>'),
  section('function navDragShape(dt, lifted, state = NB){', 'function navBox(a, b){'),
  section('const NAV_OPTICS = Object.freeze({', 'const _navLensMaps = {};'),
  section('function smoothSwap(fn, kind){', 'function applyGlass(on){'),
  section('function themeSwitchMarkup(){', '/* canvas can\'t read CSS vars directly'),
].join('\n');

// a style that keeps what is written, as an element's inline style does
function fakeStyle() {
  const v = {};
  return new Proxy(v, {
    get(t, k) {
      if (k === 'setProperty') return (p, x) => { t[p] = String(x); };
      if (k === 'getPropertyValue') return p => t[p] || '';
      if (k === 'removeProperty') return p => { delete t[p]; };
      return t[k] == null ? '' : t[k];
    },
    set(t, k, x) { if (x === '' || x == null) delete t[k]; else t[k] = String(x); return true; },
  });
}
function el(cls, kids = {}) {
  return { className: cls, style: fakeStyle(), isConnected: true, kids, dataset: {}, animations: [],
    querySelector(s) { return kids[s] || null; }, querySelectorAll(s) { return kids['*' + s] || []; },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 186, bottom: 58, width: 186, height: 58 }),
    animate(k, o) { this.animations.push([k, o]); } };
}
function harness({ theme = 'light', vt = null } = {}) {
  const row = el('thsw-row'), acc = el('thsw-acc', { '.thsw-row': row }), ics = el('thsw-ics', { '.thsw-acc': acc, '.thsw-acc>.thsw-row': row });
  const kb = el('thsw-kb'), buttons = ['light', 'dark', 'aurora'].map(t => { const b = el('thsw-st'); b.dataset.th = t; return b; });
  const sw = el('thsw', { '.thsw-kb': kb, '.thsw-ics': ics, '*.thsw-st': buttons });
  const root = { querySelector: s => (s === '.thsw' ? sw : null) };
  const listeners = {}, frames = [], toasts = [], cls = new Set();
  let now = 0;
  const ctx = {
    console, Math, Object, Array, Promise, Set, Map, JSON, Number, String,
    S: { ui: { theme } }, TH_LIST: ['light', 'dark', 'aurora'], thOk: t => (['light', 'dark', 'aurora'].includes(t) ? t : 'light'),
    currentTheme: () => ctx.S.ui.theme, L: s => s, TH_ICO: { light: '<svg/>', dark: '<svg/>', aurora: '<svg/>' }, TH_NAME: { light: 'Светлая', dark: 'Тёмная', aurora: 'Сияние' },
    performance: { now: () => now }, moAdd: fn => { if (!frames.includes(fn)) frames.push(fn); },
    glassOn: () => true, LG_LENS: false, LG_UI: { refract: 1 }, LGQ: { r: 2.155 }, DISP: { on: true, drops: true, str: 50 },
    getComputedStyle: e => ({ color: e === ics ? (ctx.S.ui.theme === 'light' ? 'rgb(100, 100, 100)' : 'rgb(201, 201, 207)') : (ctx.S.ui.theme === 'light' ? 'rgb(0, 122, 255)' : 'rgb(8, 148, 252)') }),
    window: { addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); } },
    document: { documentElement: { classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) } }, startViewTransition: vt || undefined },
    matchMedia: () => ({ matches: false }), tapTick: () => {}, _dropMem: {}, save: () => {}, render: () => {},
    applyTheme: () => {}, applyClarity: () => {}, applyTint: () => {}, glassClarity: () => 85, glassTint: () => 0,
    toast: (k, m) => { toasts.push(m); return { isConnected: true, querySelector: () => null, remove() {} }; }, toastMat: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(CODE + '\n;globalThis.__TH = TH;', ctx);
  // the shared frame: every fn added this frame runs once at time t
  const run = (ms, step = 1000 / 120) => {
    for (let t = 0; t < ms; t += step) {
      now += step;
      const list = frames.splice(0);
      for (const f of list) f(now);
    }
  };
  ctx.themeSwitchWire(root);
  return { ctx, TH: ctx.__TH, sw, kb, ics, acc, row, run, listeners, toasts, cls, at: () => now };
}

test('the knob lifts on a touch and stays where it is until the dissolve starts; then ONE knob hops on the bar\'s NAV_HOP', () => {
  const h = harness({ theme: 'dark' });
  const { TH, run } = h;
  assert.equal(TH.c, 1);
  h.ctx.thHop(0);                                                   // a switch is asked for: held, lifted
  run(250);
  assert.ok(Math.abs(TH.c - 1) < .002, 'held at its stop while the dissolve is not there yet');
  assert.ok(TH.it > .9, 'lifted while it waits');
  const lifted = parseFloat(h.kb.style.width);
  assert.ok(Math.abs(lifted - 58 * Math.sqrt(1.08 * 1.25)) < 1, 'the bar\'s lifted lens, as a round lens of the same area: ' + lifted);
  h.ctx.thGo(null);                                                 // the dissolve starts
  const t0 = h.at(), path = [], at = ms => path.reduce((b, p) => Math.abs(p[0] - ms) < Math.abs(b[0] - ms) ? p : b)[1];
  for (let i = 0; i < 72; i++){ run(1000 / 120); path.push([h.at() - t0, TH.c]); }
  // the bar's switch (u1206: a spring ω 18 ζ .5 chasing a target eased over 70 ms): 0.375 of the way at 100 ms, nearly home by
  // 200 ms, a small overshoot past the stop and back without swinging again
  assert.ok(Math.abs((1 - at(100)) - .375) < .06, 'at 100 ms: ' + at(100).toFixed(3));
  assert.ok(at(200) < .15, 'nearly home at 200 ms: ' + at(200).toFixed(3));
  const over = Math.min(...path.map(p => p[1]));
  assert.ok(over < -.01 && over > -.08, 'a hair past the stop: ' + over.toFixed(3));
  run(1500);
  assert.equal(TH.c, 0); assert.equal(TH.raf, 0, 'the frames stop at rest');
  assert.equal(h.kb.style.transform, '', 'at rest the CSS places it (its stop): nothing left written');
  assert.equal(h.kb.style.width, '');
  assert.equal(h.ics.style.getPropertyValue('--thx'), '', 'the icons\' window rests with it');
});

test('braking on the new stop the drop squashes - narrower and taller - and it lands round', () => {
  const h = harness({ theme: 'light' });
  h.ctx.thHop(2); h.run(60); h.ctx.thGo(null);
  let minW = 1e9, maxH = 0;
  for (let i = 0; i < 80; i++){ h.run(5); const w = parseFloat(h.kb.style.width) || 58, hh = parseFloat(h.kb.style.height) || 58; if (h.TH.cv > 0 && h.TH.c > 1.5){ minW = Math.min(minW, w / hh); maxH = Math.max(maxH, hh); } }
  assert.ok(minW < .85, 'squashed as it brakes (w/h ' + minW.toFixed(3) + ')');
  assert.ok(maxH < 58 * 1.6, 'never blown past the jelly\'s bound: ' + maxH.toFixed(1));
  h.run(1500);
  assert.equal(h.TH.c, 2); assert.equal(h.kb.style.width, '');
});

test('a slide carries the knob under the finger and lets go onto the nearest stop; a slide up or down is the page\'s', () => {
  const h = harness({ theme: 'light' });
  const called = [];
  h.ctx.setTheme = t => called.push(t);                             // the engine's own choice, not the dissolve
  const fire = (t, e) => (h.listeners[t] || []).forEach(f => f(e));
  h.ctx.thDown({ button: 0, pointerId: 7, clientX: 29, clientY: 29 });
  for (let x = 29; x <= 120; x += 7){ fire('pointermove', { pointerId: 7, clientX: x, clientY: 30 }); h.run(16); }
  assert.ok(h.TH.drag && h.TH.drag.slid, 'a slide');
  assert.ok(h.TH.c > .9 && h.TH.c < 1.6, 'under the finger: ' + h.TH.c.toFixed(2));
  assert.ok(h.TH.dl > .5, 'lifted as the bar\'s drop under a dragging finger (NAV_LIFT)');
  fire('pointerup', { pointerId: 7, clientX: 120, clientY: 30 });
  assert.deepEqual(called, ['dark'], 'let go nearest the moon: the dark theme');
  // a vertical swipe that starts on it is a scroll: no theme
  h.ctx.thDown({ button: 0, pointerId: 8, clientX: 157, clientY: 29 });
  fire('pointermove', { pointerId: 8, clientX: 158, clientY: 10 });
  fire('pointerup', { pointerId: 8, clientX: 158, clientY: -40 });
  assert.deepEqual(called, ['dark']);
});

test('smoothSwap: the theme\'s dissolve takes the knob and the icons out of the picture, starts the hop as it starts, cleans up', async () => {
  let ready, finished, cb;
  const vt = fn => { cb = fn; return { ready: new Promise(r => ready = r), finished: new Promise(r => finished = r), updateCallbackDone: Promise.resolve() }; };
  const h = harness({ theme: 'light', vt });
  h.ctx.setTheme('aurora');
  assert.ok(h.cls.has('vt-theme'), 'the theme\'s own dissolve');
  assert.equal(h.kb.style.viewTransitionName, 'thsw-kb', 'the old knob is out of the old picture');
  assert.equal(h.ics.style.viewTransitionName, 'thsw-ics');
  assert.equal(h.TH.wait, true, 'held until the dissolve starts');
  cb();                                                             // the new state (render)
  h.run(50);
  assert.ok(Math.abs(h.TH.c) < .002, 'still at its stop before the dissolve');
  ready(); await new Promise(r => setImmediate(r));
  assert.equal(h.TH.wait, false); assert.equal(h.TH.home, 2, 'the hop goes the moment the dissolve does');
  assert.equal(h.ics.animations.length, 1, 'the plain icons walk their colour on the dissolve\'s clock');
  assert.equal(h.ics.animations[0][1].duration, 450);
  assert.equal(h.toasts.length, 0, 'no toast over the dissolve');
  finished(); await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
  assert.ok(!h.cls.has('vt-theme'));
  assert.equal(h.kb.style.viewTransitionName, '');
  assert.equal(h.ics.style.viewTransitionName, '');
  assert.deepEqual(h.toasts, ['🌌 Тема «Сияние»'], 'the toast once the screen has changed');
});

test('without view transitions the theme changes at once and the knob still hops', async () => {
  const h = harness({ theme: 'light' });
  h.ctx.setTheme('dark');
  assert.equal(h.TH.wait, false); assert.equal(h.TH.home, 1);
  await new Promise(r => setImmediate(r));
  assert.deepEqual(h.toasts, ['🌙 Тёмная тема']);
  h.run(1200);
  assert.equal(h.TH.c, 1);
});

test('the CSS: the switch is its own gesture, one knob of the bar\'s clear lens, a 0.45 s ease-in-out dissolve', () => {
  assert.match(line('const LG_OWN_GESTURE = '), /\.thsw"/, 'no generic press circle on the switch');
  const kb = section('.thsw-kb{position:absolute', '\n.thsw-kb::before');
  assert.doesNotMatch(kb, /scale\(/, 'never a scale on the backdrop-filter element');
  assert.match(kb, /backdrop-filter:blur\(\.5px\) saturate\(1\.5\) brightness\(1\.04\)/, 'the bar\'s .nav-lens backdrop');
  assert.match(kb, /box-shadow:var\(--drop-sh\)/);
  assert.match(source, /:root\.vt-theme::view-transition-old\(root\),:root\.vt-theme::view-transition-new\(root\),\n::view-transition-old\(thsw-kb\),::view-transition-new\(thsw-kb\)\{animation-duration:\.45s;animation-timing-function:cubic-bezier\(\.42,0,\.58,1\)\}/);
  assert.match(source, /::view-transition-group\(thsw-kb\)\{animation:none;border-radius:50%\}/, 'the group rides the live knob, rounded');
  assert.match(source, /::view-transition-old\(thsw-kb\),::view-transition-new\(thsw-kb\)\{animation-fill-mode:both;height:100%;object-fit:fill\}/);
  assert.match(source, /::view-transition-old\(thsw-ics\)\{opacity:0\}/, 'the frozen old icons are never shown');
  assert.match(source, /\.thsw\{[^}]*touch-action:pan-y/);
  const markup = section('function themeSwitchMarkup(){', '/* THE KNOB MOVES');
  assert.doesNotMatch(markup, /thsw-ic"/, 'no hole with an icon of its own in the knob');
  assert.match(markup, /thsw-acc/);
});
