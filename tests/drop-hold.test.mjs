// WHAT IS LET GO ON IS CHOSEN, AND NO DROP HANGS (user 2026-12-23: «почему-то 1 год каплей завис», «капля … идёт на позиции и
// сразу назад на рынки»). lgxNavSure round a model of the library's tabs (its own lines, Tabs in liquid-glass.js): a long press
// brings no click on Android, a row with nothing chosen has no tab to go back to, a scroll begun on a row is no press.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const lib = fs.readFileSync(new URL('../public/vendor/liquid-glass/liquid-glass.js', import.meta.url), 'utf8');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };

function bar({ on = 0, inPage = false, strip = false } = {}) {
  const timers = []; let now = 0, clicks = [];
  const c = { setTimeout: (f, ms) => { timers.push({ f, at: now + ms }); return timers.length; }, clearTimeout: n => { if (n) timers[n - 1].f = null; }, performance: { now: () => now } };
  vm.createContext(c);
  vm.runInContext(sec('const LGX_CLICK_MS', '// where a bar\'s drop is: its tab') + '\nthis.sure = lgxNavSure;', c);
  const L = {}, el = { dataset: strip ? { lgxScroll: '1' } : {}, addEventListener: (t, f) => (L[t] ||= []).push(f) };
  const items = [0, 1, 2].map(i => ({ el: { isConnected: true, marks: new Set(), removeAttribute(a) { this.marks.delete(a); }, click() { clicks.push(i); (L.click || []).forEach(f => f({})); it.go(i); } } }));
  const drop = { lifted: false, busy: false, lift(v) { this.lifted = v; } };
  // the library's own go / release / grab, as far as they matter here
  const it = { el, items, drop, on, p: null, dead: false, landing: 0,
    go(i) { if (i < 0 || !this.items[i]) return; this.on = i; this.items[i].el.marks.add('data-lg-on'); drop.lifted = false; delete el.dataset.lgLive; },
    grab() { this.p.on = true; el.dataset.lgLive = ''; drop.lifted = true; },
    release(i, p) { if (i === this.on) this.go(i); else if (p.moved) this.items[i].el.click(); },
    point: e => ({ x: e.x, y: e.y }) };
  c.sure(it, inPage);
  const at = t => { now = t; for (const x of timers) if (x.f && x.at <= now) { const f = x.f; x.f = null; f(); } };
  const down = (i, x = 0, y = 0) => { (L.pointerdown || []).forEach(f => f({ clientX: x, clientY: y })); it.p = { id: 1, i, from: { x, y }, at: { x, y } }; it.grab(); };
  const move = (x, y) => (L.pointermove || []).forEach(f => f({ pointerId: 1, x, y, clientX: x, clientY: y }));
  const up = (moved = false) => { const p = it.p; it.p = null; if (p.on) it.release(p.i, { ...p, moved }); };
  const cancel = () => { const p = it.p; it.p = null; if (p.on) it.go(it.on); };   // (theirs: back to its tab)
  // the browser's own click lands on the row (it holds the finger): theirs hands it on to the tab, unless we stop it first
  const browser = i => { const e = { isTrusted: true, on: true, stopImmediatePropagation() { this.on = false; }, preventDefault() {} }; for (const f of L.click || []) if (e.on) f(e); if (e.on) items[i].el.click(); };
  return { it, drop, el, clicks, at, down, move, up, cancel, browser };
}

test('the model is the library\'s: a cancelled touch goes back to the chosen tab, and «nothing chosen» only hides the pill', () => {
  assert.match(lib, /if \(i < 0 \|\| !this\.items\[i\]\) \{\n {6}this\.drop\.rest\.style\.display = "none";\n {6}return;/);
  assert.match(lib, /if \(p\.on\) this\.go\(this\.on\);/);
  assert.match(lib, /release\(i, p\) \{\n {4}this\.thrown = p\.moved;\n {4}if \(i === this\.on\) this\.go\(i\);\n {4}else \{\n {6}if \(p\.moved\) this\.items\[i\]\.el\.click\(\);/);
});

test('a tab held and let go opens though the browser sends no click; a click that comes is the only one', () => {
  const b = bar(); b.down(2); assert.ok(b.drop.lifted, 'the bar\'s drop goes up at once'); b.up();
  assert.deepEqual(b.clicks, [], 'the browser\'s click is waited for a moment'); b.at(79); assert.deepEqual(b.clicks, []);
  b.at(81); assert.deepEqual(b.clicks, [2], 'none came: opened by us'); assert.equal(b.it.on, 2);
  const c = bar(); c.down(1); c.up(); c.it.items[1].el.click(); c.at(500); assert.deepEqual(c.clicks, [1], 'one tap, one opening');
  const same = bar({ on: 1 }); same.down(1); same.up(); same.at(500); assert.deepEqual(same.clicks, [], 'the tab one is on: nothing to open');
  const gone = bar(); gone.down(2); gone.up(); gone.it.items[2].el.isConnected = false; gone.at(500); assert.deepEqual(gone.clicks, [], 'a bar rebuilt meanwhile answers for itself');
});

test('a thumb that slides a little on the tab that is open still presses it; a drop carried away and back does not (2026-12-24)', () => {
  const b = bar({ on: 1 }); b.down(1, 100, 700); b.move(108, 703); b.at(40); b.move(112, 704); b.up(true); b.at(41);
  assert.deepEqual(b.clicks, [1], 'the open tab answers: the library made no click of a slid press on it'); b.browser(1); assert.deepEqual(b.clicks, [1], 'the browser\'s own, if it comes, is the same tap');
  const far = bar({ on: 1 }); far.down(1, 100, 700); far.move(190, 700); far.move(101, 700); far.up(true); far.at(200); assert.deepEqual(far.clicks, [], 'carried off and brought back: no press');
  const sum = bar({ on: 1, inPage: true }); sum.down(1, 60, 300); sum.at(61); sum.move(67, 301); sum.up(true); sum.at(70); assert.deepEqual(sum.clicks, [1], '«+10 000» a second time, the finger not quite still');
});

test('tabs that the click itself has drawn anew are not woken by the library\'s own timer (2026-12-25: an error 0.4 s after a tab was thrown to)', () => {
  assert.match(lib, /this\.lost = setTimeout\(\(\) => \{\n {8}if \(!this\.p && !this\.landing && this\.drop\.lifted\) this\.go\(this\.on\);\n {6}\}, 400\);/, 'their timer, set after the click');
  const src = sec('function lgxNavSure(it, inPage){', '\n}\n'); assert.match(src, /release\.apply\(it, arguments\)[^\n]*\n    clearTimeout\(wait\); wait = 0;\n    if\(it\.dead\)\{ clearTimeout\(it\.lost\); return res; \}/);
  const b = bar(); b.down(2); b.it.items[2].el.click = () => { b.clicks.push(2); b.it.dead = true; }; b.up(true); b.at(900); assert.deepEqual(b.clicks, [2], 'one opening, and nothing after it');
});

test('a busy phone\'s click that comes after ours is the same tap: nothing is pressed twice («+10 000» once)', () => {
  assert.match(lib, /else if \(e\.isTrusted\) \{\n {8}const n2 = this\.nearest\(this\.point\(e\)\);\n {8}if \(n2 >= 0\) this\.items\[n2\]\.el\.click\(\);/, 'theirs hands the row\'s click on');
  const b = bar({ on: -1, inPage: true }); b.down(1); b.at(61); b.up(); b.at(150); assert.deepEqual(b.clicks, [1], 'ours');
  b.at(300); b.browser(1); assert.deepEqual(b.clicks, [1], 'and the late one is swallowed');
  b.it.on = -1; b.at(400); b.down(1); b.up(); b.browser(1); b.at(900); assert.deepEqual(b.clicks, [1, 1], 'the next tap, quick as it is, counts once');
  const far = bar({ on: -1 }); far.down(2); far.up(); far.at(81); far.it.on = -1; far.at(1000); far.browser(2); assert.deepEqual(far.clicks, [2, 2], 'a click long after is another one');
});

test('with nothing chosen the lifted drop sinks where it is: it used to hang on «1Г» for good', () => {
  const b = bar({ on: -1 }); b.it.items[1].el.marks.add('data-lg-on');
  b.down(2); assert.ok(b.drop.lifted); b.cancel();
  assert.equal(b.drop.lifted, false, 'let down'); assert.equal(b.it.landing, 0);
  assert.equal(b.it.items[1].el.marks.has('data-lg-on'), false, 'and no tab is marked as chosen');
  const h = bar({ on: -1 }); h.down(2); h.up(); h.at(100); assert.equal(h.it.on, 2, 'held and let go: chosen, as anywhere');
  const rest = bar({ on: -1 }); rest.it.go(-1); assert.equal(rest.drop.lifted, false, 'a row that opens with nothing chosen: nothing to do');
});

test('a row in a page: a scroll begun on it lifts nothing, a finger that stays or goes along it does', () => {
  const b = bar({ inPage: true }); b.down(2); assert.equal(b.drop.lifted, false);
  b.at(30); b.move(1, 14); b.cancel(); b.at(200); assert.equal(b.drop.lifted, false, 'a scroll'); assert.equal(b.it.on, 0);
  const s = bar({ inPage: true }); s.down(2); s.at(61); assert.ok(s.drop.lifted, 'the finger stayed');
  const d = bar({ inPage: true }); d.down(2); d.at(20); d.move(4, 1); assert.equal(d.drop.lifted, false); d.move(9, 2); assert.ok(d.drop.lifted, 'along the row: the drop goes with it at once');
  const k = bar({ inPage: true, strip: true }); k.down(2); k.at(20); k.move(30, 1); assert.equal(k.drop.lifted, false, 'a strip that scrolls sideways keeps that move for itself');
  // where they are wrapped: the bar at once, the rows as rows
  assert.ok(html.includes('  lgxSkin(lgxNavSure(lgxNavCalm(it)), bar);\n  if(bar._lgxKey !== key)') && html.includes('  lgxSkin(lgxNavSure(lgxNavCalm(it), true), row);\n  _lgxRows.set(kind, { host: row, inst: it });'));
});

test('one answer to a finger: in a row with a drop the button under it is never pulled along as a second plate (user: «что за баги со слоями»)', () => {
  const line = html.split('\n').find(l => l.startsWith('const LG_OWN_GESTURE = ')), c = vm.createContext({ glassOn: () => true, lgFeat: () => 'x', GLASS_SEL: 'button' });
  vm.runInContext(line + sec('function glassTarget(node){', 'function glassKind(') + '\nthis.target = glassTarget;', c);
  // (a page in miniature: a button, the row it stands in)
  const button = attr => { const b = { matches: () => false, closest: sel => sel.split(',').some(q => q.trim() === attr) ? {} : sel === 'button' ? b : null }; return b; };
  const plain = button(''); assert.equal(c.target(plain), plain, 'a button on its own answers');
  for (const row of ['[data-lgx-row]', '.bottomnav', '.subtabs', '.mq-track']) assert.equal(c.target(button(row)), null, row);
  // every row that gets their drop carries the mark, before the library is even there
  assert.match(html, /\nfunction lgxRow\(row, kind\)\{\n  row\.dataset\.lgxRow = kind;\n  if\(!_lgx\)/);
  assert.match(html, /\.per-glass :is\(\.per-kinds,\.per-grid\)>button:active\{transform:none;background:none;filter:none\}/);
});
