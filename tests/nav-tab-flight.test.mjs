// Every tap on the owner's tab bar flies (owner 2026-12-20, video 13718: «когда мы нажимаем на вкладку любую, анимация может
// пропуститься, то есть сразу открыться, такого не должно быть, она должна всегда работать»). Their tabs (the vendored
// liquid-glass) lay the drop on its tab at once on every refresh, and refreshes came mid-hop from a new light on the render,
// <html>'s class or style, a resize, the fonts and their own watch of the row; a count badge rebuilt the bar in the tap's own
// render. lgxNavCalm holds a refresh until the drop rests, lgxNavWhere / lgxNavFrom carry the drop over a rebuilt bar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };

// lgxNavCalm on a page clock: frames are run by hand
function calmPage(){
  const queue = [];
  const c = { t: 0, queue };
  c.performance = { now: () => c.t };
  c.requestAnimationFrame = f => { queue.push(f); return queue.length; };
  vm.createContext(c);
  vm.runInContext(sec('function lgxNavCalm(it){', '\n}\n') + '\n}\nthis.calm = lgxNavCalm;', c);
  c.frame = (ms = 16) => { c.t += ms; const run = queue.splice(0); run.forEach(f => f(c.t)); return run.length; };
  return c;
}
// their tabs as far as the guard reads them: a finger (p), the drop's flag, its lift and how far it still has to go
function tabs(){
  const it = { on: 2, p: null, dead: false, runs: 0, drop: { busy: false, lifted: false, left: 0 } };
  it.refresh = function(){ it.runs++; return this; };
  return it;
}

test('a refresh at rest runs at once, as theirs did', () => {
  const c = calmPage(), it = tabs();
  assert.equal(c.calm(it), it);
  assert.equal(it.refresh(), it);
  assert.equal(it.runs, 1);
  assert.equal(c.queue.length, 0, 'nothing waits');
});

test('a refresh while the drop flies waits until it rests, then runs once - however many came', () => {
  const c = calmPage(), it = tabs();
  c.calm(it);
  it.drop.busy = true; it.drop.lifted = true; it.drop.left = 120;           // the hop under way
  assert.equal(it.refresh(), it, 'their set() returns what refresh() returns');
  it.refresh(); it.refresh();                                                // the light, <html>, their watch of the row
  assert.equal(it.runs, 0, 'never in flight');
  for(let i = 0; i < 10; i++) c.frame();
  assert.equal(it.runs, 0);
  it.drop.lifted = false; it.drop.left = .3;                                 // landed, its springs settling
  c.frame();
  assert.equal(it.runs, 0, 'still busy');
  it.drop.busy = false;
  c.frame();
  assert.equal(it.runs, 1, 'once, at rest');
  for(let i = 0; i < 5; i++) c.frame();
  assert.equal(it.runs, 1);
  assert.equal(c.queue.length, 0, 'the watch ends');
});

test('each sign of a hop holds it: the flag, the lift, the way still to go, a finger', () => {
  for(const [k, v] of [['busy', true], ['lifted', true], ['left', 3]]){
    const c = calmPage(), it = tabs(); c.calm(it);
    it.drop[k] = v; it.refresh(); c.frame();
    assert.equal(it.runs, 0, k);
    it.drop[k] = k === 'left' ? 0 : false; c.frame();
    assert.equal(it.runs, 1, k);
  }
  const c = calmPage(), it = tabs(); c.calm(it);
  it.p = { on: true }; it.refresh();
  for(let i = 0; i < 300; i++) c.frame();                                    // ~5 s held: a finger is waited for, however long
  assert.equal(it.runs, 0, 'under a finger');
  it.p = null; c.frame();
  assert.equal(it.runs, 1, 'let go: at once');
});

test('a drop that never rests is refreshed after 3 s anyway; a removed bar never', () => {
  let c = calmPage(), it = tabs(); c.calm(it);
  it.drop.busy = true; it.refresh();
  for(let i = 0; i < 180; i++) c.frame();
  assert.equal(it.runs, 0);
  for(let i = 0; i < 20; i++) c.frame();
  assert.equal(it.runs, 1, 'past 3 s');
  // tab after tab for 5 s, the drop never at rest between them: each touch starts the count again - never one mid-hop
  c = calmPage(); it = tabs(); c.calm(it);
  it.drop.busy = true; it.refresh();
  for(let k = 0; k < 10; k++){ it.p = { on: true }; c.frame(); it.p = null; for(let i = 0; i < 30; i++) c.frame(); }
  assert.equal(it.runs, 0, 'a hop after every touch');
  it.drop.busy = false; c.frame();
  assert.equal(it.runs, 1);
  c = calmPage(); it = tabs(); c.calm(it);
  it.drop.busy = true; it.refresh(); it.dead = true; it.drop.busy = false;
  for(let i = 0; i < 10; i++) c.frame();
  assert.equal(it.runs, 0, 'their tabs gone with the bar');
  c = calmPage(); it = tabs();
  const own = it.refresh; c.calm(it); const once = it.refresh; c.calm(it);
  assert.notEqual(once, own); assert.equal(it.refresh, once, 'wrapped once');
});

// lgxNavWhere / lgxNavFrom on a bar of five tabs
function carry(){
  const c = {}; vm.createContext(c);
  vm.runInContext(sec('function lgxNavWhere(it){', '\n}\n') + '\n}\n' + sec('function lgxNavFrom(it, from){', '\n}\n') + '\n}\nthis.where = lgxNavWhere; this.from = lgxNavFrom;', c);
  return c;
}
const spring = (x, v = 0) => ({ x, to: x, v });
function oldBar(on, at){
  const d = { m: { x: spring(at[0]), y: spring(at[1]) }, w: spring(at[2]), h: spring(at[3]), radius: 28, busy: false, lifted: false };
  return { on, drop: d };
}
function newBar(on){
  const log = [];
  const items = [0, 1, 2, 3, 4].map(i => ({ x: 8 + 77 * i, y: 4, w: 72, h: 56 }));
  const it = { on, items, log, roundness: () => 28, p: null, landing: 3,
    drop: { aim: (b, r) => log.push(['aim', b, r]), jump: () => log.push(['jump']), lift: up => log.push(['lift', up]), m: { x: spring(0), y: spring(0) }, up: spring(0) },
    go(i){ log.push(['go', i, 'from', this.on]); this.on = i; },
    live(){ log.push(['live']); }, drag(inHand){ log.push(['drag', inHand, this.p && this.p.i]); } };
  return it;
}

test('a bar rebuilt in the tap\'s own render: the new drop sets off where the old one was', () => {
  const c = carry();
  const rest = oldBar(2, [192, 32, 72, 56]);
  assert.deepEqual(JSON.parse(JSON.stringify(c.where(rest))), { on: 2, box: null, r: 28, up: 0, upv: 0, vx: 0, vy: 0, lifted: false, press: null }, 'at rest: its tab');
  const flying = oldBar(2, [230, 32, 90, 60]); flying.drop.lifted = true;
  flying.drop.up = spring(0.7, 3); flying.drop.m.x.v = 400; flying.drop.m.y.v = -20;
  assert.deepEqual(JSON.parse(JSON.stringify(c.where(flying))), { on: 2, box: { x: 185, y: 2, w: 90, h: 60 }, r: 28, up: 0.7, upv: 3, vx: 400, vy: -20, lifted: true, press: null },
    'lifted toward the finger: where it is, how high and how fast');
  assert.equal(c.where(null), null);
  assert.equal(c.where({ on: -1, drop: rest.drop }), null, 'a drop with no tab');
  let it = newBar(3);
  c.from(it, c.where(rest));
  assert.deepEqual(it.log, [['aim', it.items[2], 28], ['jump'], ['go', 3, 'from', 2]], 'from the old tab to the new one, flying');
  it = newBar(3);
  c.from(it, c.where(flying));
  assert.deepEqual(JSON.parse(JSON.stringify(it.log)), [['aim', { x: 185, y: 2, w: 90, h: 60 }, 28], ['jump'], ['go', 3, 'from', 2]]);
  assert.equal(it.drop.up.x, 0.7, 'it goes on as high as it was'); assert.equal(it.drop.up.v, 3);
  assert.equal(it.drop.m.x.v, 400, 'and as fast'); assert.equal(it.drop.m.y.v, -20);
  it = newBar(2); c.from(it, c.where(flying));
  assert.deepEqual(JSON.parse(JSON.stringify(it.log)), [['aim', { x: 185, y: 2, w: 90, h: 60 }, 28], ['jump'], ['go', 2, 'from', -1]],
    'rebuilt while flying to this very tab (a count changed mid-hop): it goes on flying, lifted');
  assert.equal(it.drop.up.x, 0.7);
  it = newBar(2); c.from(it, c.where(rest));
  assert.deepEqual(it.log, [], 'the same tab (a theme, a language): nothing moves');
  it = newBar(-1); c.from(it, c.where(rest));
  assert.deepEqual(it.log, [], 'no tab chosen');
  it = newBar(3); c.from(it, { on: 7, box: null, r: 28 });
  assert.deepEqual(it.log, [], 'no such tab');
});

// the final review (2026-12-21): a rebuild late in a hop re-lifted a drop that had begun to land (a second puff), and a rebuild
// under a finger flew the drop back to the old tab and on again after the click
test('a bar rebuilt as its drop lands on this very tab: it lands on, never lifted again', () => {
  const c = carry();
  const landing = oldBar(2, [196, 32, 76, 57]); landing.drop.busy = true; landing.drop.lifted = false;   // (their land(): up.to 0, still moving)
  landing.drop.up = spring(0.4, -6); landing.drop.m.x.v = 60;
  const w = c.where(landing);
  assert.equal(w.lifted, false); assert.ok(w.box, 'still on its way');
  let it = newBar(2); c.from(it, w);
  assert.deepEqual(JSON.parse(JSON.stringify(it.log)), [['aim', { x: 158, y: 3.5, w: 76, h: 57 }, 28], ['jump'], ['go', 2, 'from', 2]],
    'their go() to the tab it is on already: aimed, no lift - it lands');
  assert.equal(it.drop.up.x, 0.4, 'as high as it still was'); assert.equal(it.drop.up.v, -6, 'and coming down as fast');
  assert.equal(it.drop.m.x.v, 60);
  // the very same drop on its way to ANOTHER tab now chosen: a new hop, lifted as before
  it = newBar(4); c.from(it, w);
  assert.deepEqual(JSON.parse(JSON.stringify(it.log.at(-1))), ['go', 4, 'from', 2]);
  // a where() from before this change (no lift state): the old way, lifted
  it = newBar(2); const old = Object.assign({}, w); delete old.lifted; c.from(it, old);
  assert.deepEqual(JSON.parse(JSON.stringify(it.log.at(-1))), ['go', 2, 'from', -1]);
});

test('a bar rebuilt under a finger: the press goes on in the new tabs, the drop stays up where the finger holds it', () => {
  const c = carry();
  const held = oldBar(2, [230, 32, 80, 58]); held.drop.busy = true; held.drop.lifted = true;
  held.drop.up = spring(0.9, 1); held.drop.m.x.v = 250;
  held.p = { id: 7, i: 3, on: true, at: { x: 239, y: 30 }, from: { x: 236, y: 31 }, dx: 0, dy: -2, trail: [[1, { x: 236, y: 31 }]] };
  const w = c.where(held);
  assert.ok(w.press && w.press !== held.p && w.press.trail !== held.p.trail, 'a copy of their press');
  assert.deepEqual(JSON.parse(JSON.stringify(w.press)), JSON.parse(JSON.stringify(held.p)));
  assert.equal(c.where(Object.assign({}, held, { p: { i: 3, on: false } })).press, null, 'a press their tabs never took (no lift): none');
  let it = newBar(2); c.from(it, w);
  assert.deepEqual(JSON.parse(JSON.stringify(it.log)), [['aim', { x: 190, y: 3, w: 80, h: 58 }, 28], ['jump'], ['live'], ['lift', true], ['drag', false, 3]],
    'set off where the old drop was, lifted, aimed where the finger holds it - no flight back to the old tab');
  assert.equal(it.p, w.press, 'their window listeners take the finger\'s moves and its lift from here');
  assert.equal(it.on, 2, 'the tab stays chosen until the click picks the pressed one');
  assert.equal(it.landing, 0);
  assert.equal(it.drop.up.x, 0.9); assert.equal(it.drop.m.x.v, 250);
  // a new bar that has a finger of its own already, or no such tab: the old way
  it = newBar(2); it.p = { i: 1, on: true }; c.from(it, w);
  assert.deepEqual(JSON.parse(JSON.stringify(it.log.at(-1))), ['go', 2, 'from', -1]);
  it = newBar(2); it.items.length = 3; c.from(it, w);
  assert.equal(it.p, null); assert.deepEqual(JSON.parse(JSON.stringify(it.log.at(-1))), ['go', 2, 'from', -1]);
});

test('the bar applies it: every instance of theirs calmed, a rebuilt bar carried, the library asked for early', () => {
  const apply = sec('function lgxNavApply(){', '\n}\n');
  assert.match(apply, /if\(_lgxBar && _lgxBar !== bar\)\{ try\{ if\(_lgx\)\{ from = lgxNavWhere\(_lgx\.glass\.get\(_lgxBar\)\); _lgx\.glass\.remove\(_lgxBar\); \} \}catch\(e\)\{\} _lgxBar = null; \}/, 'read before it goes');
  assert.match(apply, /const n = lgxSkin\(lgxNavSure\(lgxNavCalm\(lgxInkKeep\(lgxEase\(g\(bar, Object\.assign\(\{ type: "tabs" \}, o\)\)\)\)\)\), bar\); bar\._lgxKey = key; _lgxBar = bar; if\(n\.bar\) bar\.classList\.add\("xc-pane"\); else lgxNavPlate\(bar\); if\(from\) lgxNavFrom\(n, from\);/);
  assert.ok(apply.indexOf('  lgxSkin(lgxNavSure(lgxNavCalm(it)), bar);\n') > 0 && apply.indexOf('  lgxSkin(lgxNavSure(lgxNavCalm(it)), bar);\n') < apply.indexOf('it.set(o)'), 'a bar made before this is calmed before a dial or the light reaches it');
  // their 330 KB on the way while the market is made ready - the owner's alone (html.lgnew before the first paint)
  assert.match(html, /function lgxLoad\(\)\{[\s\S]*?\n\}\n(\/\/[^\n]*\n)+if\(lgNewOn\(\)\) lgxLoad\(\);\n/);
  assert.match(html, /<script>document\.documentElement\.classList\.add\("booting"\);try\{[^<]*document\.documentElement\.classList\.add\("lgnew"\)/, 'everyone\'s since 2026-12-21');
  // the vendored file is not touched for it (pinned in glass-liquid-lib.test.mjs)
  assert.ok(!/lgxNavCalm|_lgxCalm/.test(fs.readFileSync(new URL('../public/vendor/liquid-glass/liquid-glass.js', import.meta.url), 'utf8')));
});

test('the public glass bar always marks one tab - R7\'s channel is «Мой cTrader»\'s - and everyone else\'s marks as before', () => {
  const c = {}; vm.createContext(c);
  vm.runInContext(sec('const NAV_TABS = ', '\n') + '\n' + sec('function navIndexOf(t){', '\n') + '\nthis.at = navIndexOf; this.tabs = NAV_TABS;', c);
  // every screen render() draws lies under one tab
  const r = sec('function render(){', '\n}\n'), screens = [...new Set([...r.matchAll(/t === "(\w+)"/g)].map(m => m[1]))];
  assert.ok(screens.includes('channel') && screens.length >= 14, screens.join());
  for(const s of screens){ const i = c.at(s); assert.ok(i >= 0 && i < 5, s); }
  assert.equal(c.at('channel'), 3, 'the channel opens from «Мой cTrader»');
  const own = sec('function bottomNav(){', '  const ti = navIndexOf(t);');
  assert.match(own, /const cur = navIndexOf\(t\);\n    const row = NAV_ICONS\.map\(\(x, i\) => \{ const on = i === cur, /);
  assert.match(r, /const lgxOn = keepBar\.classList\.contains\("lgx-drop"\) \? navIndexOf\(t\) : -1;/);
  assert.match(r, /const on = lgxOn >= 0 \? i === lgxOn : NAV_ICONS\[i\]\[3\]\.includes\(t\);/, 'our own bar: its lists, as before');
  const rest = sec('function bottomNav(){', '\n}\n').split('  const ti = navIndexOf(t);')[1];
  assert.match(rest, /class="\$\{x\[3\]\.includes\(t\) \? "on" : ""\}"/, 'our own bar\'s row: as before');
  assert.match(sec('const NAV_ICONS = [', '\n];\n'), /\["more","stats","wallet","crowd","trader","channel"\]/, 'with the glass off the channel marks its tab as well (202, 2026-12-24)');
});
