// THE SWITCH AND THE SLIDER, THE IPHONE'S (the user, 2026-12-25, a video and its file toggle.html: «переделайте у нас ползунки как на видео
// от айфона»). The real code of the page runs here over a small stand-in for the page; the file's own springs stand beside it as the measure.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} ~ ${b}`);
const JS = cut('const CT = { rest: 24', '// the button that opens a sheet morphs into it') + '\n' + cut('function lgsBind(el, v0, onInput, onDone', '\n/* the switch to / from liquid glass re-draws');

class El {
  constructor(cls, attrs = {}) { this.cls = new Set(cls.split(' ')); this.attrs = { ...attrs }; this.kids = []; this.up = null; this.isConnected = true; this.vars = new Map(); this.clientWidth = 206; this.id = attrs.id || ''; this.clicks = 0; }
  get classList() { const c = this.cls; return { contains: x => c.has(x), add: (...x) => x.forEach(y => c.add(y)), remove: (...x) => x.forEach(y => c.delete(y)), toggle: (x, v) => { v === undefined ? (c.has(x) ? c.delete(x) : c.add(x)) : v ? c.add(x) : c.delete(x); } }; }
  get attributes() { return Object.entries(this.attrs).map(([name, value]) => ({ name, value })); }
  get style() { const v = this.vars; return { setProperty: (k, x) => v.set(k, String(x)), removeProperty: k => v.delete(k), getPropertyValue: k => v.get(k) || '' }; }
  put(kid) { kid.up = this; this.kids.push(kid); return kid; }
  has(sel) { return sel.split(',').some(s => { s = s.trim(); return s === '[data-glass-toggle]' ? 'data-glass-toggle' in this.attrs : this.cls.has(s.slice(1)); }); }
  matches(sel) { return this.has(sel); }
  closest(sel) { for (let e = this; e; e = e.up) if (e.has(sel)) return e; return null; }
  querySelectorAll(sel) { const o = []; const go = e => e.kids.forEach(k => { if (k.has(sel)) o.push(k); go(k); }); go(this); return o; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  insertAdjacentHTML(_, h) { assert.equal(h, '<i class="ct-in"></i>'); this.put(new El('ct-in')); }
  remove() { this.up.kids = this.up.kids.filter(k => k !== this); this.up = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); } setPointerCapture() {} hasPointerCapture() { return false; }
  getBoundingClientRect() { return { left: 100, top: 0, width: this.clientWidth, height: 46 }; }
  click() { this.clicks++; this.world.fire('click', { target: this, isTrusted: false }); }
}
// the page's clock, frames and pointers by hand; the page's own handler turns a switch by its class, as every one of ours does
function world({ glass = true, soft = false, off = '' } = {}) {
  const on = {}, W = { t: 1000, q: [], timers: [], page: [], glass }, warned = [];
  const fire = (type, e) => { let stop = false; const ev = { button: 0, pointerId: 1, isTrusted: true, stopImmediatePropagation() { stop = true; }, preventDefault() {}, ...e }; for (const f of on[type] || []) { if (stop) return; f(ev); } if (stop) return; if (type === 'click') { const s = ev.target.closest('.switch') || ev.target.closest('.ot-ck')?.querySelector('.switch'); if (s && s.turn !== false) { s.onturn ? s.onturn(s) : s.classList.toggle('on'); } } };
  const c = vm.createContext({ Math, Number, Set, console: { warn: (...a) => warned.push(a) }, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), CSS: { escape: s => s }, MO: { soft }, performance: { now: () => W.t }, glassOn: f => W.glass && !(f && off.includes(f)),
    document: { documentElement: { dataset: { lgoff: off } }, addEventListener: (t, f) => (on[t] = on[t] || []).push(f), querySelector: sel => W.page.find(e => e.isConnected && (sel === '.switch#' + e.id || sel === '.switch' + e.attributes.filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${a.value}"]`).join(''))) || null },
    requestAnimationFrame: f => W.q.push(f), setTimeout: (f, ms) => { W.timers.push({ f, at: W.t + ms }); return W.timers.length; }, clearTimeout: k => { if (W.timers[k - 1]) W.timers[k - 1].f = null; } });
  vm.runInContext(JS + '\nthis.F = { swAfter, lgsBind, ctSpring, ctBall, live: _ctLive, ctHole };', c);
  W.fire = fire; W.F = c.F; W.warned = warned;
  W.run = ms => { for (let k = 0; k < Math.round(ms / 8); k++) { W.t += 8; W.q.splice(0).forEach(f => f(W.t)); for (const x of W.timers) if (x.f && x.at <= W.t) { const f = x.f; x.f = null; f(); } } };
  W.sw = (isOn, attrs = { 'data-lgf': 'nav' }) => { const s = new El('switch' + (isOn ? ' on' : ''), attrs); s.world = W; s.put(new El('knob')); W.page.push(s); return s; };
  W.down = (s, x = 0) => fire('pointerdown', { target: s, clientX: x }); W.move = x => fire('pointermove', { clientX: x });
  W.up = (s, x = 0) => { fire('pointerup', { target: s, clientX: x }); fire('click', { target: s }); };
  return W;
}
const num = (e, k) => parseFloat(e.vars.get(k));

test('the springs are the file\'s, step for step: a tap in flight is where the iPhone\'s is', () => {
  // toggle.html's own arithmetic (its core), beside ours
  const spring = (x, force, soft) => { const s = { x, to: x, speed: 0 }; s.tune = (f, k) => { s.force = f; s.brake = 2 * k * Math.sqrt(f); }; s.tune(force, soft); s.step = dt => { let { x, to, speed, force, brake } = s; speed += (to - x) * force * dt; x += speed * dt; speed -= speed * brake * dt; s.x = x; s.speed = speed; }; return s; };
  const go = spring(0, 380, .8), size = spring(24, 700, .8), clear = spring(0, 500, 1), wave = spring(0, 330, .34); let held = true; size.to = 36; clear.to = 1;
  const F = world().F, b = F.ctBall({}, 0, true); b.held = true;
  for (let k = 0; k < 260; k++) {
    if (k === 60) { held = b.held = false; go.to = b.go.to = 1; }                                     // let go and turned
    if (!held && Math.abs(go.to - go.x) < .3) { size.to = 24; clear.to = 0; }
    wave.to = .15 * Math.min(1.2, Math.abs(go.speed) * 24 / 230); for (const s of [go, size, clear, wave]) s.step(1 / 480); b.step(1 / 480);
    for (const [o, r, n] of [[b.go, go, 'place'], [b.size, size, 'size'], [b.clear, clear, 'glass'], [b.wave, wave, 'stretch']]) near(o.x, r.x, 1e-9, n + ' at ' + k);
  }
  assert.ok(b.wave.x < .05 && b.size.x < 26);
});

test('a tap: it answers the touch, flies as glass, and stands still again as plain CSS', () => {
  const W = world(), s = W.sw(false); W.down(s); assert.ok(s.classList.contains('live'), 'at the touch, before any click'); assert.equal(s.kids[0].kids.length, 1, 'the track in the lens');
  W.run(200); near(num(s, '--cth'), 36, .6, 'half as big again'); near(num(s, '--ctw'), 54, 1); assert.ok(num(s, '--ctc') > .9, 'its white is gone'); near(num(s, '--ctx'), 20, .01, 'where it was'); assert.match(s.vars.get('--cthole'), /^path\(evenodd,"M-30 -30H94\.00V60H-30ZM/);
  let applied = null; s.onturn = e => { e.classList.toggle('on'); W.F.swAfter(e, () => { applied = [W.t, e.classList.contains('on')]; }); }; const t0 = W.t;
  W.up(s); W.run(80); assert.ok(num(s, '--ctw') / num(s, '--cth') > 1.55, 'drawn out by its speed'); assert.equal(applied, null, 'what it switches waits for it');
  W.run(400); assert.ok(applied && applied[1] === true); assert.ok(applied[0] - t0 > 180 && applied[0] - t0 < 420, 'applied ' + (applied[0] - t0) + ' ms after');
  W.run(900); assert.equal(s.classList.contains('live'), false); assert.equal(s.vars.size, 0, 'no inline number left'); assert.equal(s.kids[0].kids.length, 0); assert.equal(W.F.live.size, 0); assert.equal(W.q.length, 0, 'no loop at rest'); assert.equal(W.warned.length, 0);
});

test('a finger drags it, rubber at the ends; let go a third of the way on it is clicked, a slip of a thumb is a tap, taken away nothing changes', () => {
  const W = world(), s = W.sw(false);
  W.down(s, 100); W.move(110); W.run(80); near(num(s, '--ctx'), 30, 1, 'after the finger'); W.move(160); W.run(200); assert.ok(num(s, '--ctx') > 44 && num(s, '--ctx') < 48, 'a little past its end: ' + num(s, '--ctx')); W.up(s, 160); assert.equal(s.clicks, 1); assert.ok(s.classList.contains('on'), 'once: the browser\'s own click after a drag is not another'); W.run(1500);
  W.down(s, 100); W.move(92); W.run(60); W.move(94); W.run(60); W.up(s, 94); assert.equal(s.clicks, 2, 'eight pixels: a tap'); assert.equal(s.classList.contains('on'), false); W.run(1500); W.t += 500;
  W.down(s, 100); W.move(125); W.run(80); W.move(105); W.run(80); W.up(s, 105); assert.equal(s.clicks, 2, 'brought back before it is let go: as it was'); assert.equal(s.classList.contains('on'), false); W.run(1500); assert.equal(W.F.live.size, 0); W.t += 500;
  W.down(s, 100); W.move(130); W.run(80); W.fire('pointercancel', { target: s, clientX: 130 }); W.run(1500); assert.equal(s.classList.contains('on'), false, 'the page took the finger to scroll'); assert.equal(W.F.live.size, 0);
  // a quick swipe is over before the ball has moved: the finger tells it (2026-12-25: seven of eight such swipes turned nothing)
  for (const [px, ms] of [[24, 8], [32, 16], [12, 24]]) { const was = s.classList.contains('on'), q = was ? -px : px; W.down(s, 100); W.move(100 + q); W.run(ms); W.up(s, 100 + q); assert.equal(s.classList.contains('on'), !was, px + ' px in ' + ms + ' ms'); W.run(1500); W.t += 500; }
  if (s.classList.contains('on')) { W.down(s, 0); W.run(40); W.up(s, 0); W.run(1500); W.t += 500; }
  // let go beside the switch, the browser's click comes to the row the two ends share: it does not turn it once more
  const row = new El('ot-ck'), r = W.sw(true, { 'data-lgf': 'row' }); row.put(r); W.down(r, 100); W.move(60); W.run(60); W.fire('pointerup', { target: row, clientX: 60 }); assert.equal(r.classList.contains('on'), false); W.fire('click', { target: row }); assert.equal(r.classList.contains('on'), false, 'off, and stays off'); W.run(1500); W.t += 500; W.fire('click', { target: row }); assert.equal(r.classList.contains('on'), true, 'a tap on the row a moment later is a tap'); W.run(1500);
  // a second finger on another one lets the first go
  const o = W.sw(true, { 'data-lgf': 'drops' }); W.down(s); W.fire('pointerdown', { target: o, pointerId: 2, clientX: 0 }); W.fire('pointerup', { target: o, pointerId: 2, clientX: 0 }); W.fire('click', { target: o }); W.run(1500); assert.equal(o.classList.contains('on'), false); assert.equal(W.F.live.size, 0, 'neither is left a lens');
});

test('a tap on its row and a key play it too; a page drawn again in the middle hands the movement on; an app put away keeps what was switched', () => {
  const W = world(), row = new El('ot-ck'), s = W.sw(false, {}); row.put(s); row.world = W; W.fire('click', { target: row }); assert.ok(s.classList.contains('on')); W.run(60); assert.ok(num(s, '--cth') > 28 && num(s, '--ctc') > .3, 'glass on its way'); W.run(1500); assert.equal(W.F.live.size, 0);
  const a = W.sw(false, { id: 'crSw' }); let n = 0; a.onturn = e => { e.isConnected = false; const b = W.sw(true, { id: 'crSw' }); b.name = 'new'; W.next = b; W.F.swAfter(e, () => { n++; }); };
  W.down(a); W.run(100); W.up(a); W.run(24); const b = W.next; assert.ok(b.classList.contains('live'), 'the new page\'s switch goes on from there'); assert.ok(num(b, '--ctx') < 40); W.run(1500); assert.equal(b.classList.contains('live'), false); assert.equal(n, 1, 'and what was asked is done once');
  const h = W.sw(true); let kept = 0; h.onturn = e => { e.classList.toggle('on'); W.F.swAfter(e, () => { kept++; }); }; W.down(h); W.up(h); W.q.length = 0; for (const x of W.timers) if (x.f) { const f = x.f; x.f = null; f(); } assert.equal(kept, 1, 'no frames, no matter');
});

test('with the glass off nothing of it is glass: the white pill swells inside its track; the glass\'s own switch stays liquid; less motion is no motion', () => {
  const W = world({ glass: false }), s = W.sw(false); W.down(s); let most = 0; for (let k = 0; k < 40; k++) { W.run(8); most = Math.max(most, num(s, '--cth')); assert.equal(num(s, '--ctc'), 0); assert.equal(s.vars.get('--cthole'), 'none'); } assert.ok(most > 25 && most < 27.5, 'inside 28: ' + most); W.up(s); W.run(1500); assert.ok(s.classList.contains('on')); assert.equal(W.F.live.size, 0);
  const m = W.sw(false, { 'data-glass-toggle': '' }); W.down(m); W.run(200); assert.ok(num(m, '--ctc') > .9); W.up(m); W.run(1500);
  const N = world({ off: 'switches' }), q = N.sw(false); N.down(q); N.run(200); assert.equal(num(q, '--ctc'), 0, '«Переключатели» off in «Настройки стекла»');
  const M = world({ soft: true }), r = M.sw(false); M.down(r); M.run(100); M.up(r); M.run(24); assert.equal(r.classList.contains('live'), false, 'it is simply there'); assert.ok(r.classList.contains('on'));
});

test('the slider: taken as it lies, called from afar, whole steps once a frame, rubber past the end, keys', () => {
  const W = world(), el = new El('lgs'); el.put(new El('lgs-track')); el.put(new El('lgs-knob')); const said = [], kept = [], ev = (x, type = 'pointermove') => ({ button: 0, pointerId: 3, clientX: x, type });
  W.F.lgsBind(el, 40, v => said.push(v), v => kept.push(v)); assert.equal(el.vars.get('--v'), '0.4000'); assert.equal(el._v, 40); assert.deepEqual(said, []);
  el.onpointerdown(ev(100 + 3 + 80 + 10)); W.run(60); assert.equal(el._v, 40, 'pressed ten pixels off its middle: it does not jump'); assert.deepEqual(said, []);
  el.onpointermove(ev(100 + 3 + 80 + 14)); el.onpointermove(ev(100 + 3 + 80 + 50)); W.run(8); assert.deepEqual(said, [60], 'two moves, one frame, one word'); W.run(120); near(num(el, '--ctx'), 123, .5); assert.ok(num(el, '--ctc') > .9);
  el.onpointermove(ev(100 + 3 + 80 + 400)); W.run(300); assert.equal(el._v, 100); assert.ok(num(el, '--cttw') > 212 && num(el, '--cttw') < 222, 'drawn out: ' + num(el, '--cttw')); assert.ok(num(el, '--ctth') < 5, 'and thinner'); el.onpointerup(ev(100 + 3 + 80 + 400, 'pointerup')); assert.deepEqual(kept, [100]); W.run(1500); assert.equal(el.classList.contains('live'), false); assert.deepEqual([...el.vars], [['--v', '1.0000']]);
  el.onpointerdown(ev(100 + 3 + 50)); assert.equal(el._v, 25, 'pressed far from it: it comes'); el.onpointerup(ev(100 + 3 + 50, 'pointerup')); W.run(1500); const key = k => el.onkeydown({ key: k, preventDefault() {} }); key('ArrowRight'); assert.equal(el._v, 30); key('Home'); assert.equal(el._v, 0); key('End'); key('PageDown'); assert.equal(el._v, 90); assert.deepEqual(kept.slice(-4), [30, 0, 100, 90]); W.run(1500); el._put(10); assert.equal(el.vars.get('--v'), '0.1000'); assert.equal(W.F.live.size, 0);
  // «Тиков в секунду»: 0.1 … 20 in steps of 0.1
  const t = new El('lgs'); t.put(new El('lgs-knob')); let tps = 0; W.F.lgsBind(t, (2 - .1) * 10, () => {}, n => { tps = (n + 1) / 10; }, 199); assert.equal(t._v, 19); t.onkeydown({ key: 'End', preventDefault() {} }); assert.equal(tps, 20); t.onkeydown({ key: 'Home', preventDefault() {} }); assert.equal(tps, .1);
  assert.match(html, /lgsBind\(sld, \(S\.market\.ticksPerSecond - \.1\) \* 10, n => apply\(\(n \+ 1\) \/ 10, true\), n => apply\(\(n \+ 1\) \/ 10\), 199, 1\)/); { let v = 0; W.F.lgsBind(t, 9, () => {}, n => { v = n; }, 199, 1); t.onkeydown({ key: 'ArrowRight', preventDefault() {} }); assert.equal(v, 10, 'a key moves it by 0.1'); W.run(1500); }
});

test('a page scroll that begins on a slider is the page\'s; long frames do not shake the pill off the screen', () => {
  const W = world(), el = new El('lgs'); el.put(new El('lgs-track')); el.put(new El('lgs-knob')); const said = [], kept = [], ev = (x, type = 'pointermove') => ({ button: 0, pointerId: 3, clientX: x, type, pointerType: 'touch' });
  W.F.lgsBind(el, 40, v => said.push(v), v => kept.push(v)); assert.match(html, /\n\.lgs\{[^\n]*touch-action:pan-y;/);
  // beside the pill, and the browser takes the finger for a scroll: nothing moved, nothing said, nothing kept
  el.onpointerdown(ev(100 + 3 + 180)); W.run(64); assert.equal(el._v, 40); assert.equal(W.F.live.size, 0); el.onpointermove(ev(100 + 3 + 182)); el.onpointercancel(ev(0, 'pointercancel')); W.run(400); assert.deepEqual([el._v, said, kept], [40, [], []]);
  // on the pill itself: what a slip of the finger had moved goes back
  el.onpointerdown(ev(100 + 3 + 80)); el.onpointermove(ev(100 + 3 + 86)); W.run(48); assert.equal(el._v, 43); el.onpointercancel(ev(0, 'pointercancel')); assert.equal(el._v, 40); assert.deepEqual(kept, [40]); W.run(1500); assert.equal(W.F.live.size, 0);
  // a finger that stays or goes along it: it comes; a quick tap too; far along it, taken away by the system, it stays where it was brought
  el.onpointerdown(ev(100 + 3 + 180)); W.run(120); assert.equal(el._v, 90); el.onpointerup(ev(100 + 3 + 180, 'pointerup')); W.run(1500); el.onpointerdown(ev(100 + 3 + 60)); el.onpointermove(ev(100 + 3 + 66)); assert.equal(el._v, 30); W.run(8); assert.equal(el._v, 33); el.onpointermove(ev(100 + 3 + 100)); W.run(40); el.onpointercancel(ev(0, 'pointercancel')); assert.equal(el._v, 50); W.run(1500);
  el.onpointerdown(ev(100 + 3 + 10)); el.onpointerup(ev(100 + 3 + 10, 'pointerup')); assert.equal(el._v, 5, 'a tap'); assert.equal(kept.at(-1), 5); W.run(1500);
  // twenty frames a second, and fewer
  el.onpointerdown(ev(100 + 3 + 10)); el.onpointermove(ev(100 + 3 + 110)); for (const f of [50, 50, 50, 62, 90, 50, 50, 50, 50, 50]) { W.t += f; W.q.splice(0).forEach(g => g(W.t)); assert.ok(num(el, '--ctx') > 0 && num(el, '--ctx') < 125, 'at ' + num(el, '--ctx')); } near(num(el, '--ctx'), 113, .5); el.onpointerup(ev(100 + 3 + 110, 'pointerup')); W.run(1500);
});

test('a slider whose sheet closes under the finger keeps what it was brought to; a tap in the middle of the whole-screen fade is not lost', () => {
  const W = world(), el = new El('lgs'); el.put(new El('lgs-track')); el.put(new El('lgs-knob')); const kept = [], ev = (x, type = 'pointermove') => ({ button: 0, pointerId: 3, clientX: x, type, pointerType: 'touch' });
  W.F.lgsBind(el, 40, () => {}, v => kept.push(v)); el.onpointerdown(ev(183)); el.onpointermove(ev(143)); W.run(40); assert.equal(el._v, 20); assert.deepEqual(kept, []); el.isConnected = false; W.run(16); assert.deepEqual(kept, [20], '«Back» has closed the sheet'); assert.equal(W.F.live.size, 0); el.onpointerup(ev(143, 'pointerup')); assert.deepEqual(kept, [20], 'once');
  // (the fading picture lies over the page and every touch lands on the root)
  const on = {}, hit = [], root = { classList: { add() {}, remove() {} } }, under = { click: () => hit.push('the switch') }; let now = 1000, skipped = 0, end; const vt = () => ({ finished: new Promise(r => { end = r; }), ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition() { skipped++; } });
  const c = vm.createContext({ performance: { now: () => now }, matchMedia: () => ({ matches: false }), document: { documentElement: root, addEventListener: (t, f) => { on[t] = f; }, startViewTransition: f => { f(); return vt(); }, elementFromPoint: () => under }, thGo() {}, thVtName() {}, TH: {} });
  vm.runInContext(cut('let _swapVT = null', '\nfunction applyGlass(on){') + '\nthis.swap = smoothSwap;', c); const click = t => on.click({ isTrusted: true, target: t, clientX: 5, clientY: 5 });
  on.pointerdown({ target: root }); click(root); assert.deepEqual([skipped, hit.length], [0, 0], 'no fade: nothing of ours'); c.swap(() => {}); on.pointerdown({ target: under }); assert.equal(skipped, 0, 'a touch that reaches the page is the page\'s'); on.pointerdown({ target: root }); assert.equal(skipped, 1); now += 60; click(root); assert.equal(hit.length, 1, 'the tap goes to what lies there'); click(root); assert.equal(hit.length, 1, 'once');
  c.swap(() => {}); click(root); assert.deepEqual([skipped, hit.length], [2, 2], 'the finger was down before the fade began'); c.swap(() => {}); end(); return Promise.resolve().then(() => Promise.resolve()).then(() => { click(root); assert.equal(hit.length, 2, 'the fade is over: a tap beside everything is nothing'); });
});

test('the look: at rest the CSS and the springs say the same place and size; one pair of rules, the glass never scaled, no other slider left', () => {
  const css = cut('/* THE SWITCH AND THE SLIDER, the iPhone\'s', '\n/* ---- the sheets\' own scroll indicator');
  assert.match(css, /\.switch\{[^}]*width:64px;height:28px;/); assert.match(css, /\.switch \.knob\{position:absolute;left:2px;top:2px;width:36px;height:24px;/); assert.match(css, /\.switch\.on \.knob\{left:26px\}/);   // 20 − 18, 44 − 18
  assert.match(css, /\.lgs-knob\{position:absolute;left:calc\(\(100% - 6px\)\*var\(--v\) - 15px\)/); assert.match(css, /--sw-on:#34c759;--sw-off:#dcdce1/);
  assert.match(css, /clip-path:var\(--cthole\)/); assert.match(css, /inset 0 1px 1\.5px var\(--ct-top\),inset 0 -1px 1px var\(--ct-bot\),inset 0 0 \.6px 1\.8px var\(--cttint\)/);
  assert.ok(!/\.knob[^{}]*\{[^}]*(transform|backdrop-filter)/.test(css), 'the glass is sized, never scaled'); assert.match(css, /\.switch \.ct-in\{[^}]*scale\(\.8\)/);
  for (const gone of ['.switch.press', '.switch.frost', '.lgs.press', '.lgs.rel', 'lgx-sl', 'lgxSlider', '_lgxSl', 'swLens', '--kxp', 'type="range"', 'input[type=range]', '.switch:not(.press)']) assert.ok(!html.includes(gone), gone);
  assert.equal((html.match(/^\.switch\{/gm) || []).length, 1); assert.equal((html.match(/<span class="knob"><\/span>/g) || []).length >= 7, true);
  assert.match(html, /:root\[data-theme="dark"\] \.switch\{--sw-on:#30d158;--sw-off:#39393d\}/); assert.match(html, /\[data-tone="aurora"\] \.switch\{--sw-off:rgba\(120,120,128,\.36\)\}/);
});
