// THE SWITCH AND THE SLIDER, onlymoein/liquidglass's (the user, 2026-12-29: «с этого сайта … сделай такие же ползунки»; MIT), that is iOS 27's. The real code of the page runs here over a small stand-in for the page;
// their own springs and their jelly (src/internal/spring.ts, jelly.ts, src/switch.tsx, slider.tsx) stand beside it as the measure, written as they are there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} ~ ${b}`);
const JS = cut('const CT = { w: 59', '// the button that opens a sheet morphs into it') + '\n' + cut('function lgsBind(el, v0, onInput, onDone', '\n/* the switch to / from liquid glass re-draws');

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
  remove() { this.up.kids = this.up.kids.filter(k => k !== this); this.up = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); } setPointerCapture() {} hasPointerCapture() { return false; }
  getBoundingClientRect() { return { left: 100, top: 0, width: this.clientWidth, height: 46 }; }
  click() { this.clicks++; this.world.fire('click', { target: this, isTrusted: false }); }
}
// the page's clock, frames and pointers by hand; the page's own handler turns a switch by its class, as every one of ours does
function world({ glass = true, off = '' } = {}) {
  const on = {}, W = { t: 1000, q: [], timers: [], page: [], glass }, warned = [];
  const fire = (type, e) => { let stop = false; const ev = { button: 0, pointerId: 1, isTrusted: true, stopImmediatePropagation() { stop = true; }, preventDefault() {}, ...e }; for (const f of on[type] || []) { if (stop) return; f(ev); } if (stop) return; if (type === 'click') { const s = ev.target.closest('.switch') || ev.target.closest('.ot-ck')?.querySelector('.switch'); if (s && s.turn !== false) { s.onturn ? s.onturn(s) : s.classList.toggle('on'); } } };
  const c = vm.createContext({ Math, Number, Set, console: { warn: (...a) => warned.push(a) }, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), CSS: { escape: s => s }, performance: { now: () => W.t }, glassOn: f => W.glass && !(f && off.includes(f)),
    document: { documentElement: { dataset: { lgoff: off } }, addEventListener: (t, f) => (on[t] = on[t] || []).push(f), querySelector: sel => W.page.find(e => e.isConnected && (sel === '.switch#' + e.id || sel === '.switch' + e.attributes.filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${a.value}"]`).join(''))) || null },
    requestAnimationFrame: f => W.q.push(f), setTimeout: (f, ms) => { W.timers.push({ f, at: W.t + ms }); return W.timers.length; }, clearTimeout: k => { if (W.timers[k - 1]) W.timers[k - 1].f = null; } });
  vm.runInContext(JS + '\nthis.F = { swAfter, lgsBind, ctFlow, ctBall, live: _ctLive, ctHole, CT };', c);
  W.fire = fire; W.F = c.F; W.warned = warned;
  W.run = ms => { for (let k = 0; k < Math.round(ms / 8); k++) { W.t += 8; W.q.splice(0).forEach(f => f(W.t)); for (const x of W.timers) if (x.f && x.at <= W.t) { const f = x.f; x.f = null; f(); } } };
  W.sw = (isOn, attrs = { 'data-lgf': 'nav' }) => { const s = new El('switch' + (isOn ? ' on' : ''), attrs); s.world = W; s.put(new El('knob')); W.page.push(s); return s; };
  W.down = (s, x = 0) => fire('pointerdown', { target: s, clientX: x }); W.move = x => fire('pointermove', { clientX: x });
  W.up = (s, x = 0) => { fire('pointerup', { target: s, clientX: x }); fire('click', { target: s }); };
  return W;
}
const num = (e, k) => parseFloat(e.vars.get(k));

// theirs: one spring's step, and the shape of a lens that trails its place
const advance = (s, dt) => { const x = s.value - s.target, v = s.velocity, half = s.damping / 2, D = half * half - s.stiffness; if (Math.abs(D) < 1e-4) { const d = Math.exp(-half * dt), b = v + half * x; s.value = s.target + d * (x + b * dt); s.velocity = d * (v - half * b * dt); } else if (D > 0) { const root = Math.sqrt(D), r1 = -half + root, r2 = -half - root, a = (v - r2 * x) / (r1 - r2), b = x - a; s.value = s.target + a * Math.exp(r1 * dt) + b * Math.exp(r2 * dt); s.velocity = a * r1 * Math.exp(r1 * dt) + b * r2 * Math.exp(r2 * dt); } else { const w = Math.sqrt(-D), d = Math.exp(-half * dt), cos = Math.cos(w * dt), sin = Math.sin(w * dt); s.value = s.target + d * (x * cos + ((v + half * x) / w) * sin); s.velocity = d * (v * cos - ((half * v + s.stiffness * x) / w) * sin); } };
const spring = (value, stiffness, damping) => ({ value, target: value, velocity: 0, stiffness, damping, tune(k, c) { this.stiffness = k; this.damping = c; } }), LIFT = [1400, 46], DROP = [520, 32], unit = v => Math.min(1, Math.max(0, v));
const squash = (lag, length, trail) => { if (!lag) return { x: 1, y: 1, shift: 0 }; const amount = .18 * Math.tanh(Math.abs(lag) / (length * 1.2)); return amount < 1e-4 ? { x: 1, y: 1, shift: 0 } : { x: 1 + amount, y: 1 - .55 * amount, shift: -lag * trail }; };

test('it moves as theirs, frame for frame: a tap on the switch, a slider taken, thrown and let go', () => {
  const dt = 1 / 60, F = world().F, same = (q, x, z, sh, face, tone, n) => { near(q.x, x + sh.shift, 2e-2, 'place at ' + n); near(q.w, 59 * z * sh.x, 4e-2, 'width at ' + n); near(q.h, 38.3 * z * sh.y, 4e-2, 'height at ' + n); near(1 - q.clear, face, 4e-3, 'its white at ' + n); if (tone !== null) near(q.tone, tone, 5e-3, 'the colour at ' + n); };
  { const pos = spring(1, 1000, 80), col = spring(1, 300, 35), lift = spring(0, ...LIFT), jelly = spring(22, 650, 24), b = F.ctBall({}, 1, false); lift.target = 1; b.take(0); let widest = 0;
    for (let n = 1; n < 70; n++) { const ms = n * 1000 / 60; if (n === 9) { pos.target = col.target = 0; b.go.to = b.s.tone.to = 0; b.drop((n - 1) * 1000 / 60); } if (ms - 1000 / 60 >= 300 - 1e-6 && lift.target) { lift.tune(...DROP); lift.target = 0; } for (const s of [pos, col, lift]) advance(s, dt); jelly.target = pos.value * 22; advance(jelly, dt); b.flow.step(dt); const sh = squash(pos.value * 22 - jelly.value, 59, 0), q = b.flow.where(); same(q, pos.value * 22, .627 + .373 * lift.value, sh, 1 - unit(lift.value), unit(col.value), n); widest = Math.max(widest, q.w / 59); }
    assert.ok(widest > 1.015 && widest < 1.06); const e = b.flow.where(); near(e.w, 37, .1); near(e.h, 24, .1); near(e.x, 0, .02); }
  { const way = 300, at = n => n < 11 ? 120 : n < 19 ? 120 + (n - 10) * 15 : 240, lift = spring(0, ...LIFT), jelly = spring(120, 650, 24), b = F.ctBall({}, .4, true); b.o.way = way; b.s.tail.x = b.s.tail.to = 120; lift.target = 1; b.take(0); b.flow.hand = true; let out = 0, back = 0;
    for (let n = 1; n < 80; n++) { if (n === 33) { b.drop(32 * 1000 / 60); lift.tune(...DROP); lift.target = 0; } b.go.to = at(n) / way; jelly.target = at(n); advance(lift, dt); advance(jelly, dt); b.flow.step(dt); const lag = at(n) - jelly.value, sh = squash(lag, 59, .35); same(b.flow.where(), at(n), .627 + .373 * lift.value, sh, 1 - unit(lift.value), null, n); out = Math.min(out, sh.shift); back = Math.max(back, sh.shift); }
    assert.ok(out < -12, 'it trails the finger by ' + out); assert.ok(back > 2, 'and swings past it as it stops: ' + back); }
});

test('a tap: it answers the touch, flies as glass, and stands still again as plain CSS; however quick the tap, the lens is up for .3 s', () => {
  const W = world(), s = W.sw(false); W.down(s); assert.ok(s.classList.contains('live'), 'at the touch, before any click');
  W.run(200); near(num(s, '--cth'), 38.3, .8, 'lifted'); near(num(s, '--ctw'), 59, 1.2); assert.ok(num(s, '--ctc') > .98, 'its white is gone'); near(num(s, '--ctx'), 20.5, .01, 'where it was'); assert.equal(num(s, '--cton'), 0);
  let applied = null; s.onturn = e => { e.classList.toggle('on'); W.F.swAfter(e, () => { applied = [W.t, e.classList.contains('on')]; }); }; const t0 = W.t;
  W.up(s); W.run(60); assert.ok(num(s, '--ctw') / num(s, '--cth') > 1.57, 'drawn out as it goes'); assert.equal(applied, null, 'what it switches waits for it'); assert.ok(num(s, '--cton') > .1 && num(s, '--cton') < .8, 'the colour takes its time');
  W.run(500); assert.ok(applied && applied[1] === true); assert.ok(applied[0] - t0 > 120 && applied[0] - t0 < 420, 'applied ' + (applied[0] - t0) + ' ms after');
  W.run(900); assert.equal(s.classList.contains('live'), false); assert.equal(s.vars.size, 0, 'no inline number left'); assert.equal(W.F.live.size, 0); assert.equal(W.q.length, 0, 'no loop at rest'); assert.equal(W.warned.length, 0);
  const q = W.sw(false, { 'data-lgf': 'quick' }); W.down(q); W.run(24); W.up(q); W.run(240); assert.ok(num(q, '--ctc') > .9, 'a tap of 24 ms shows the lens too'); W.run(200); assert.ok(num(q, '--ctc') < .2); W.run(900);
});

test('a finger drags it, tight at the ends; let go a third of the way on it is clicked, a slip of a thumb is a tap, taken away nothing changes', () => {
  const W = world(), s = W.sw(false);
  W.down(s, 100); W.move(110); W.run(400); near(num(s, '--ctx'), 30.5, .3, 'after the finger'); assert.equal(num(s, '--cton'), 0); W.move(115); W.run(300); assert.ok(num(s, '--cton') > .9, 'past the middle it is coloured'); W.move(160); W.run(500); assert.ok(num(s, '--ctx') > 42.6 && num(s, '--ctx') < 46, 'a little past its end: ' + num(s, '--ctx')); W.up(s, 160); assert.equal(s.clicks, 1); assert.ok(s.classList.contains('on'), 'once: the browser\'s own click after a drag is not another'); W.run(1500);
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
  const W = world(), row = new El('ot-ck'), s = W.sw(false, {}); row.put(s); row.world = W; W.fire('click', { target: row }); assert.ok(s.classList.contains('on')); W.run(60); assert.ok(num(s, '--cth') > 30 && num(s, '--ctc') > .5, 'glass on its way'); W.run(1500); assert.equal(W.F.live.size, 0);
  const a = W.sw(false, { id: 'crSw' }); let n = 0; a.onturn = e => { e.isConnected = false; const b = W.sw(true, { id: 'crSw' }); b.name = 'new'; W.next = b; W.F.swAfter(e, () => { n++; }); };
  W.down(a); W.run(100); W.up(a); W.run(24); const b = W.next; assert.ok(b.classList.contains('live'), 'the new page\'s switch goes on from there'); assert.ok(num(b, '--ctx') < 40); W.run(1500); assert.equal(b.classList.contains('live'), false); assert.equal(n, 1, 'and what was asked is done once');
  const h = W.sw(true); let kept = 0; h.onturn = e => { e.classList.toggle('on'); W.F.swAfter(e, () => { kept++; }); }; W.down(h); W.up(h); W.q.length = 0; for (const x of W.timers) if (x.f) { const f = x.f; x.f = null; f(); } assert.equal(kept, 1, 'no frames, no matter');
});

test('with the glass off nothing of it is glass: the white pill swells inside its track; the glass\'s own switch stays liquid', () => {
  const W = world({ glass: false }), s = W.sw(false); W.down(s); let most = 0; for (let k = 0; k < 40; k++) { W.run(8); most = Math.max(most, num(s, '--cth')); assert.equal(num(s, '--ctc'), 0); } assert.ok(most > 25 && most < 27.5, 'inside 28: ' + most); W.up(s); W.run(1500); assert.ok(s.classList.contains('on')); assert.equal(W.F.live.size, 0);
  const m = W.sw(false, { 'data-glass-toggle': '' }); W.down(m); W.run(200); assert.ok(num(m, '--ctc') > .9); W.up(m); W.run(1500);
  const N = world({ off: 'switches' }), q = N.sw(false); N.down(q); N.run(200); assert.equal(num(q, '--ctc'), 0, '«Переключатели» off in «Настройки стекла»');
});

// a slider 206 px wide: its pill's middle goes from 18.5 to 187.5, so 40 stands at 86.1
test('the slider: taken as it lies, called from afar, whole steps once a frame, a pull past the end, keys', () => {
  const W = world(), el = new El('lgs'); el.put(new El('lgs-track')); el.put(new El('lgs-knob')); const said = [], kept = [], at = v => 100 + 18.5 + 1.69 * v, ev = (x, type = 'pointermove') => ({ button: 0, pointerId: 3, clientX: x, type });
  W.F.lgsBind(el, 40, v => said.push(v), v => kept.push(v)); assert.equal(el.vars.get('--v'), '0.4000'); assert.equal(el._v, 40); assert.deepEqual(said, []);
  el.onpointerdown(ev(at(40) + 10)); W.run(60); assert.equal(el._v, 40, 'pressed ten pixels off its middle: it does not jump'); assert.deepEqual(said, []);
  el.onpointermove(ev(at(40) + 14)); el.onpointermove(ev(at(60) + 10)); W.run(8); assert.deepEqual(said, [60], 'two moves, one frame, one word'); assert.ok(num(el, '--ctx') < 119.5 && num(el, '--ctx') > 105, 'its body trails: ' + num(el, '--ctx')); assert.ok(num(el, '--ctw') / num(el, '--cth') > 1.6); W.run(700); near(num(el, '--ctx'), 119.9, .3); assert.ok(num(el, '--ctc') > .9);
  el.onpointermove(ev(at(200))); W.run(500); assert.equal(el._v, 100); assert.ok(num(el, '--cttw') > 212 && num(el, '--cttw') < 222, 'drawn out: ' + num(el, '--cttw')); assert.ok(num(el, '--ctth') < 5, 'and thinner'); el.onpointerup(ev(at(200), 'pointerup')); assert.deepEqual(kept, [100]); W.run(1500); assert.equal(el.classList.contains('live'), false); assert.deepEqual([...el.vars], [['--v', '1.0000']]);
  el.onpointerdown(ev(at(25))); assert.equal(el._v, 25, 'pressed far from it: it comes'); W.run(32); assert.ok(num(el, '--ctx') > 70, 'on its spring, not at once'); el.onpointerup(ev(at(25), 'pointerup')); W.run(1500); const key = k => el.onkeydown({ key: k, preventDefault() {} }); key('ArrowRight'); assert.equal(el._v, 30); W.run(60); assert.ok(num(el, '--ctc') > .5, 'a key lifts it too'); key('Home'); assert.equal(el._v, 0); key('End'); key('PageDown'); assert.equal(el._v, 90); assert.deepEqual(kept.slice(-4), [30, 0, 100, 90]); W.run(1500); el._put(10); assert.equal(el.vars.get('--v'), '0.1000'); assert.equal(W.F.live.size, 0);
  // «Тиков в секунду»: 0.1 … 20 in steps of 0.1
  const t = new El('lgs'); t.put(new El('lgs-knob')); let tps = 0; W.F.lgsBind(t, (2 - .1) * 10, () => {}, n => { tps = (n + 1) / 10; }, 199); assert.equal(t._v, 19); t.onkeydown({ key: 'End', preventDefault() {} }); assert.equal(tps, 20); t.onkeydown({ key: 'Home', preventDefault() {} }); assert.equal(tps, .1);
  assert.match(html, /lgsBind\(sld, \(S\.market\.ticksPerSecond - \.1\) \* 10, n => apply\(\(n \+ 1\) \/ 10, true\), n => apply\(\(n \+ 1\) \/ 10\), 199, 1\)/); { let v = 0; W.F.lgsBind(t, 9, () => {}, n => { v = n; }, 199, 1); t.onkeydown({ key: 'ArrowRight', preventDefault() {} }); assert.equal(v, 10, 'a key moves it by 0.1'); W.run(1500); }
});

test('a page scroll that begins on a slider is the page\'s; long frames do not shake the pill off the screen', () => {
  const W = world(), el = new El('lgs'); el.put(new El('lgs-track')); el.put(new El('lgs-knob')); const said = [], kept = [], at = v => 100 + 18.5 + 1.69 * v, ev = (x, type = 'pointermove') => ({ button: 0, pointerId: 3, clientX: x, type, pointerType: 'touch' });
  W.F.lgsBind(el, 40, v => said.push(v), v => kept.push(v)); assert.match(html, /\n\.lgs\{[^\n]*touch-action:pan-y;/);
  // beside the pill, and the browser takes the finger for a scroll: nothing moved, nothing said, nothing kept
  el.onpointerdown(ev(at(90))); W.run(64); assert.equal(el._v, 40); assert.equal(W.F.live.size, 0); el.onpointermove(ev(at(90) + 2)); el.onpointercancel(ev(0, 'pointercancel')); W.run(400); assert.deepEqual([el._v, said, kept], [40, [], []]);
  // on the pill itself: what a slip of the finger had moved goes back
  el.onpointerdown(ev(at(40))); el.onpointermove(ev(at(43))); W.run(48); assert.equal(el._v, 43); el.onpointercancel(ev(0, 'pointercancel')); assert.equal(el._v, 40); assert.deepEqual(kept, [40]); W.run(1500); assert.equal(W.F.live.size, 0);
  // a finger that stays or goes along it: it comes; a quick tap too; far along it, taken away by the system, it stays where it was brought
  el.onpointerdown(ev(at(90))); W.run(120); assert.equal(el._v, 90); el.onpointerup(ev(at(90), 'pointerup')); W.run(1500); el.onpointerdown(ev(at(30))); el.onpointermove(ev(at(33))); assert.equal(el._v, 30); W.run(8); assert.equal(el._v, 33); el.onpointermove(ev(at(50))); W.run(40); el.onpointercancel(ev(0, 'pointercancel')); assert.equal(el._v, 50); W.run(1500);
  el.onpointerdown(ev(at(5))); el.onpointerup(ev(at(5), 'pointerup')); assert.equal(el._v, 5, 'a tap'); assert.equal(kept.at(-1), 5); W.run(1500);
  // twenty frames a second, and fewer
  el.onpointerdown(ev(at(5))); el.onpointermove(ev(at(55))); for (const f of [50, 50, 50, 62, 90, 50, 50, 50, 50, 50]) { W.t += f; W.q.splice(0).forEach(g => g(W.t)); assert.ok(num(el, '--ctx') > 0 && num(el, '--ctx') < 125, 'at ' + num(el, '--ctx')); } near(num(el, '--ctx'), 18.5 + 1.69 * 55, .7); el.onpointerup(ev(at(55), 'pointerup')); W.run(1500);
});

test('a slider whose sheet closes under the finger keeps what it was brought to; a tap in the middle of the whole-screen fade is not lost', () => {
  const W = world(), el = new El('lgs'); el.put(new El('lgs-track')); el.put(new El('lgs-knob')); const kept = [], ev = (x, type = 'pointermove') => ({ button: 0, pointerId: 3, clientX: x, type, pointerType: 'touch' });
  W.F.lgsBind(el, 40, () => {}, v => kept.push(v)); el.onpointerdown(ev(186)); el.onpointermove(ev(152.2)); W.run(40); assert.equal(el._v, 20); assert.deepEqual(kept, []); el.isConnected = false; W.run(16); assert.deepEqual(kept, [20], '«Back» has closed the sheet'); assert.equal(W.F.live.size, 0); el.onpointerup(ev(152.2, 'pointerup')); assert.deepEqual(kept, [20], 'once');
  // (the fading picture lies over the page and every touch lands on the root)
  const on = {}, hit = [], root = { classList: { add() {}, remove() {} } }, under = { click: () => hit.push('the switch') }; let now = 1000, skipped = 0, end; const vt = () => ({ finished: new Promise(r => { end = r; }), ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition() { skipped++; } });
  const c = vm.createContext({ performance: { now: () => now }, matchMedia: () => ({ matches: false }), document: { documentElement: root, addEventListener: (t, f) => { on[t] = f; }, startViewTransition: f => { f(); return vt(); }, elementFromPoint: () => under }, thGo() {}, thVtName() {}, TH: {} });
  vm.runInContext(cut('let _swapVT = null', '\nfunction applyGlass(on){') + '\nthis.swap = smoothSwap;', c); const click = t => on.click({ isTrusted: true, target: t, clientX: 5, clientY: 5 });
  on.pointerdown({ target: root }); click(root); assert.deepEqual([skipped, hit.length], [0, 0], 'no fade: nothing of ours'); c.swap(() => {}); on.pointerdown({ target: under }); assert.equal(skipped, 0, 'a touch that reaches the page is the page\'s'); on.pointerdown({ target: root }); assert.equal(skipped, 1); now += 60; click(root); assert.equal(hit.length, 1, 'the tap goes to what lies there'); click(root); assert.equal(hit.length, 1, 'once');
  c.swap(() => {}); click(root); assert.deepEqual([skipped, hit.length], [2, 2], 'the finger was down before the fade began'); c.swap(() => {}); end(); return Promise.resolve().then(() => Promise.resolve()).then(() => { click(root); assert.equal(hit.length, 2, 'the fade is over: a tap beside everything is nothing'); });
});

test('the look: at rest the CSS and the springs say the same place and size; the pill\'s glass is clear to its rim, which bends by their law; one pair of rules, nothing of the glass is scaled', () => {
  const css = cut('/* THE SWITCH AND THE SLIDER, onlymoein', '\n/* ---- the sheets\' own scroll indicator');
  assert.match(css, /\.switch\{[^}]*width:63px;height:28px;/); assert.match(css, /\.switch \.knob\{position:absolute;left:2px;top:2px;width:37px;height:24px;/); assert.match(css, /\.switch\.on \.knob\{left:24px\}/);   // 20.5 − 18.5, 42.5 − 18.5
  assert.match(css, /\.lgs-knob\{position:absolute;left:calc\(\(100% - 37px\)\*var\(--v\)\);top:calc\(50% - 12px\);width:37px;height:24px;/); assert.match(css, /width:calc\(18\.5px \+ \(100% - 37px\)\*var\(--v\)\)/);
  for (const c of ['--sw-on:#34c759;--sw-off:rgba(59,59,66,.3)', '--sw-on:#30d158;--sw-off:rgba(235,235,245,.3)', '--sl-on:#0088ff;--sl-off:rgba(0,0,0,.1)', '--sl-on:#0091ff;--sl-off:rgba(255,255,255,.1)']) assert.ok(css.includes(c), c);
  assert.match(css, /\.lgs\{--v:\.5;--sl-sh:\.06;--sl-ln:0;/); assert.match(css, /:root:not\(\[data-glass="on"\]\) \.lgs,\.card \.lgs\{--sl-sh:\.13;--sl-ln:\.09\}/, 'white on white: its edge is seen'); assert.match(html, /sh: slider \? parseFloat\(st\.getPropertyValue\("--sl-sh"\)\) \|\| 0 : 0,/, 'and the card draws the same shadow');
  assert.ok(!/\.knob[^{}]*\{[^}]*(transform|backdrop-filter)/.test(css), 'the glass is sized, never scaled');
  // the shader's own arithmetic against their table of the rim (paint.ts, profile): how far it throws, by how deep one looks
  const G = cut('const CT_GLSL = `', '`;'), line = /float t=clamp\(d\/\(4\.6\*z\),\.001,1\.\),s=(.*?),a=(.*?),b=t<1\.\?(.*?):0\.;/.exec(G); assert.ok(line); const js = e => e.replace(/\bpow\b/g, 'Math.pow').replace(/\batan\b/g, 'Math.atan').replace(/\basin\b/g, 'Math.asin').replace(/\bsin\b/g, 'Math.sin').replace(/\btan\b/g, 'Math.tan').replace('K.w', '1');
  const f = new Function('d', 'z', `const t=Math.min(1,Math.max(.001,d/(4.6*z))),s=${js(line[1])},a=${js(line[2])};return t<1?${js(line[3])}:0;`);
  for (let d = 0; d < 6; d += .23) { const t = Math.max(.001, d / 4.6), surface = (1 - (1 - t) ** 4) ** .25, incident = Math.atan((1 - t) ** 3 / surface ** 3), refracted = Math.asin(Math.sin(incident) / 1.5); near(f(d, 1), t >= 1 ? 0 : Math.tan(incident - refracted) * (8 + surface * 4.6), 1e-6, 'at ' + d); } assert.ok(f(0, 1) > 9 && f(2.3, 1) < 1, 'the last pixels, and no more'); near(f(0, .5) * 2, f(0, 1), 1e-9, 'with its size');
  for (const n of ['clamp(1.+d/(.8*z),0.,1.)', '.27*K.y', 'clamp(1.1-d/z,0.,1.)*.34*K.z', 'clamp(1.-d/(1.6*z),0.,1.)*.1', 'b*1.035', 'b*.965', 'mix(C.z-1.,.08,B.w)']) assert.ok(G.includes(n), n); assert.ok(html.includes('K: [LG_UI.shadow, LG_UI.line, LG_UI.light, Math.min(1.5, LG_UI.refract)]'), 'the dials of the glass');
  for (const gone of ['.switch.press', '.switch.frost', '.lgs.press', '.lgs.rel', 'lgx-sl', 'lgxSlider', '_lgxSl', 'swLens', '--kxp', 'type="range"', 'input[type=range]', '.switch:not(.press)', 'ct-in', '--cthole', '--cttint']) assert.ok(!html.includes(gone), gone);
  assert.equal((html.match(/^\.switch\{/gm) || []).length, 1); assert.equal((html.match(/<span class="knob"><\/span>/g) || []).length >= 7, true);
});
