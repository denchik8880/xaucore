// THE FIRST TAP IS NOT KEPT WAITING (2026-12-22, the owner: «когда сразу заходим … и нажимаем в нижней плашке …, то оно не сразу
// реагирует а с задержкой, через пару секунд это проходит»). Right after the opening the page made the tab bar's lenses, printed
// its labels several times, laid the big windows out ahead and drew the screen twice more for nothing. That work now waits for
// a calm moment, one piece at a time, and never runs under a finger; what changes nothing is not drawn again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };

// the calm queue on a clock run by hand
function page(){
  const timers = [], on = {}, cls = new Set(['booting']);
  const c = { t: 0, console, _xcPtrs: new Map(), _rainRaf: 0, _lgOpenUntil: 0, window: {}, Date: { now: () => c.t } };
  c.performance = { now: () => c.t };
  c.document = { addEventListener: (n, f) => { on[n] = f; }, documentElement: { classList: { contains: x => cls.has(x) }, dataset: {} } };
  c.setTimeout = (f, ms) => { const h = { f, at: c.t + ms }; timers.push(h); return h; };
  c.clearTimeout = h => { const i = timers.indexOf(h); if(i >= 0) timers.splice(i, 1); };
  vm.createContext(c);
  vm.runInContext(sec('const CALMQ = {', 'var _lgx = null') + '\nthis.calmDo = calmDo; this.Q = CALMQ;', c);
  c.run = ms => { const end = c.t + ms; for(;;){ timers.sort((a, b) => a.at - b.at); const h = timers[0]; if(!h || h.at > end) break; timers.shift(); c.t = Math.max(c.t, h.at); h.f(); } c.t = end; };
  c.opened = () => cls.delete('booting');
  c.down = () => { c._xcPtrs.set(1, c.t); on.pointerdown(); }; c.up = () => { c._xcPtrs.delete(1); on.pointerup(); };
  c.timers = timers;
  return c;
}

test('work ahead waits for the opening to end, runs piece by piece, and stops', () => {
  const c = page(), at = []; let left = 3;
  c.calmDo('a', () => { at.push(c.t); return --left > 0; });
  c.run(3000);
  assert.equal(at.length, 0, 'nothing under the opening');
  c.opened(); c.run(3000);
  assert.equal(at.length, 3);
  assert.ok(at[0] >= 5200, 'two seconds after it and more: half a second was just when the first finger comes (2026-12-30)');
  assert.ok(at[1] > at[0] && at[2] > at[1], 'a piece each time, the page free between them');
  assert.equal(c.timers.length, 0, 'the queue sleeps once it is empty');
});

// (2200 ms since 2026-12-23: tabs tapped one after another, 0.6-0.75 s apart, met a piece of it in each pause)
test('a finger down holds all of it, and two seconds after it lifts; so do a scroll and a window opening', () => {
  const c = page(), at = [];
  c.opened(); c.run(1); c.calmDo('a', () => { at.push(c.t); return true; });
  c.run(3500);
  const n = at.length; assert.ok(n > 3);
  c.down(); const t0 = c.t; c.run(2000); assert.equal(at.length, n, 'never under a finger');
  c.up(); c.run(2150); assert.equal(at.length, n, 'nor right after it, nor before the next tap');
  c.run(500); assert.ok(at.length > n && at[n] >= t0 + 4200);
  let k = at.length; c._rainRaf = 7; c.run(1000); assert.equal(at.length, k, 'a scroll'); c._rainRaf = 0;
  c.run(400); k = at.length; c._lgOpenUntil = c.t + 900; c.run(850); assert.equal(at.length, k, 'a window opening');
  c.run(500); assert.ok(at.length > k);
});

test('a piece may be asked for later, asked again it takes the first one\'s place, and one that fails is dropped', () => {
  const c = page(), log = []; c.console = { error: () => log.push('err') };
  c.opened(); c.run(1);
  c.calmDo('later', () => { log.push('old'); }, 2500); c.calmDo('later', () => { log.push('new'); }, 2500);
  c.calmDo('bad', () => { throw new Error('x'); });
  c.run(2480); assert.deepEqual(log, ['err']);
  c.run(1500); assert.deepEqual(log, ['err', 'new']);
  assert.equal(c.Q.jobs.size, 0);
});

// their Drop as far as its lenses go: shape() makes one and keeps it by its size
function drops(){
  const c = page(); c.opened(); c.run(1);
  vm.runInContext(sec('function lgxEase(it){', '/* THE LABELS ARE PRINTED ONCE') + '\nthis.ease = lgxEase; this.lens = lgxLens;', c);
  const made = [];
  class Drop {
    constructor(){ this.shapes = new Map(); this.way = 'live'; this.host = { isConnected: true }; this.busy = this.lifted = false; }
    gainOf(h){ return { x: 5, y: 4 }; }
    step(w, now){ return Math.abs(now - w) < 1 ? w : Math.ceil(now / 10) * 10; }
    shape(w, h, r){ const W = Math.ceil(w / 2) * 2, H = Math.ceil(h / 2) * 2, R = Math.min(r, W / 2, H / 2), key = W + 'x' + H + 'x' + R.toFixed(1);
      let s = this.shapes.get(key); if(!s){ s = { W, H, R, key }; this.shapes.set(key, s); made.push(key); } return s; }
    lensFor(w, h, r, now = w){ const g = this.gainOf(h); return this.shape(this.step(w, now) + g.x * 2, h + g.y * 2, r + g.y); }
    warm(){ throw new Error('theirs: at once'); }
  }
  const items = [72, 78, 101, 74].map((w, i) => ({ x: i * 80, y: 3, w, h: 58, r: 29 }));
  const d = new Drop(); d.lensFor(72, 58, 29);
  return { c, d, made, it: { drop: d, items, roundness: t => t.r }, Drop, items };
}

test('the drop\'s lenses are made one at a time in calm moments: every size a flight passes through', () => {
  const { c, d, made, it } = drops();
  c.ease(it);
  assert.equal(made.length, 1, 'nothing made at once');
  c.down(); c.run(3000); assert.equal(made.length, 1, 'nor under a finger'); c.up();
  c.run(6000);
  for(const w of [72, 78, 101, 74]) assert.ok(c.lens(d, w, 58, 29, w), 'the tab ' + w);
  for(const now of [80, 90, 100]) assert.ok(c.lens(d, 101, 58, 29, now), 'on the way, ' + now);
  assert.equal(new Set(made).size, made.length, 'each once');
  const n = made.length; d.warm(it.items); c.run(3000); assert.equal(made.length, n, 'asked again: all there');
});

test('a flight never builds a lens in its own frame: the nearest one is drawn until the exact one is made', () => {
  const { c, d, made, it } = drops();
  c.ease(it);
  d.busy = true; c.down();
  const s = d.lensFor(78, 58, 29, 75);
  assert.equal(made.length, 1); assert.equal(s, [...d.shapes.values()][0], 'the made one, stretched as the drop is anyway');
  // (their put() writes the resting pill's size only when the lens is another one: the pill of «Мой cTrader» kept the width of
  // «Рынки» under a stand-in)
  assert.equal(d.lying, null, 'the resting pill is sized for its own tab');
  c.up(); c.run(2000); assert.equal(made.length, 1, 'not while it flies');
  d.busy = false; c.run(4000);
  const e = d.lensFor(78, 58, 29, 75); assert.equal(e.W, 90, 'the exact one from then on');
  // another height (the sub-tabs' row) or far too different a width is never stood in for: made exactly, as theirs
  const n = made.length; assert.equal(d.lensFor(72, 40, 20).H, 48); assert.equal(d.lensFor(200, 58, 29).W, 210); assert.equal(made.length, n + 2);
  // a bar that is gone asks for nothing more
  d.shapes.clear(); d.lensFor(72, 58, 29); d.warm(it.items); d.host.isConnected = false; const m = made.length; c.run(5000); assert.equal(made.length, m);
});

test('the labels are printed again only when something in the print changed', () => {
  const c = { console, _fitGen: 1, devicePixelRatio: 3, innerWidth: 412, timers: [], getComputedStyle: () => ({ font: '10px Inter' }) };
  c.document = { documentElement: { dataset: { theme: 'light' } }, fonts: { status: 'loaded' } };
  c.setTimeout = f => { c.timers.push(f); return f; }; c.clearTimeout = f => { const i = c.timers.indexOf(f); if(i >= 0) c.timers.splice(i, 1); };
  vm.createContext(c); vm.runInContext(sec('function lgxInkKeep(it){', '\n}\n') + '\n}\nthis.keep = lgxInkKeep;', c);
  // their tabs: a refresh reads the row, marks the print stale and asks for it 160 ms later
  const items = [{ x: 0, y: 3, w: 72, h: 58, r: 29, el: { outerHTML: '<button class="on">Рынки</button>' } }];
  const it = { key: 'k', night: false, el: { style: { cssText: '--lg-idle:#111' } }, items, ink: null, stale: undefined, prints: 0,
    print(){ if(this.ink && !this.stale) return; this.stale = false; this.ink = {}; this.prints++; }, live(){ this.print(); },
    refresh(){ this.stale = true; c.clearTimeout(this.early); this.early = c.setTimeout(() => this.print()); return this; } };
  const flush = () => { for(const f of c.timers.splice(0)) f(); };
  assert.equal(c.keep(it), it); it.refresh(); flush(); assert.equal(it.prints, 1);
  for(let i = 0; i < 4; i++) assert.equal(it.refresh(), it); flush();
  assert.equal(it.prints, 1, 'the fonts, the first size, a class of <html>: the same labels');
  items[0].el.outerHTML = '<button class="on" data-lg-item="" style="">Рынки</button>'; it.refresh(); flush(); assert.equal(it.prints, 1, 'their own marks are not a change');
  const change = (f, what) => { const n = it.prints; f(); it.refresh(); flush(); assert.equal(it.prints, n + 1, what); };
  change(() => { items[0].el.outerHTML = '<button class="on">Markets</button>'; }, 'the language');
  change(() => { items[0].w = 80; }, 'a width'); change(() => { c._fitGen++; }, 'the fonts');
  change(() => { c.document.documentElement.dataset.theme = 'dark'; }, 'the theme'); change(() => { it.el.style.cssText = '--lg-idle:#eee'; }, 'a colour'); change(() => { it.key = 'k2'; }, 'a dial');
  // with the fonts on their way it waits for them, unless the drop goes up now
  const n = it.prints; c.document.fonts.status = 'loading'; items[0].w = 90; it.refresh(); flush(); assert.equal(it.prints, n);
  c.document.fonts.status = 'loaded'; flush(); assert.equal(it.prints, n + 1);
  c.document.fonts.status = 'loading'; items[0].w = 91; it.refresh(); it.live(); assert.equal(it.prints, n + 2, 'a tap prints at once');
});

test('nothing is drawn again for nothing: the first «not the owner», the first look at the tables', () => {
  const c = { S: { ui: {} }, XC: {} }; vm.createContext(c);
  vm.runInContext('function lgNewSet(){}\n' + sec('var _xcOwner = null', 'var _ownerQ = null;') + '\nthis.set = ownerSet;', c);
  c.set(false); assert.ok(!c.S._needRender, 'every player\'s answer 2.5 s after the start');
  c.set(true); assert.equal(c.S._needRender, true, 'the owner\'s row appears'); c.S._needRender = false;
  c.set(false); assert.equal(c.S._needRender, true, 'and goes');
  const r = sec('function render(){', '\n}\n');
  assert.ok(r.indexOf('_lastCounts = countsKey();') > r.indexOf('bindScreen();'), 'a render has drawn the tables as they are');
  assert.match(sec('function uiFrame(){', '\n}\n'), /const key = countsKey\(\);\n    if\(key !== _lastCounts && !modalEl && !held\)\{/);
  // the big windows are laid out ahead in the same queue, after the drop's lenses
  assert.match(sec('function sheetWarm(){', '\n}\n'), /calmDo\("sheets", \(\) => \{\n    if\(modalEl \|\| document\.querySelector\("body > \.modal"\)\)\{ _sheetWarm = ""; return false; \}[\s\S]*\}, 2500\);/);
});
