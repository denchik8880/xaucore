// The library github.com/millkivey/liquid-glass in our app (2026-12-17 a test of the owner's: «У нас стекло работает как
// тут? Если нет сделайте тест версию … 1 в 1»; 2026-12-18/19 the real thing: our glass with their bend and rainbow, our tab
// bar with their drop). It is vendored with its licences, changed in one marked line, loaded in one place and only for the
// owner's tab bar; the test that put their glass on our screens is gone, its switch and its mark with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const V = new URL('../public/vendor/liquid-glass/', import.meta.url);

test('the library is vendored with its licences, changed in eight marked lines, and nothing in it calls out or runs strings', () => {
  const lib = fs.readFileSync(new URL('liquid-glass.js', V), 'utf8').replaceAll('\r\n', '\n');   // (a checkout may write CRLF)
  assert.match(fs.readFileSync(new URL('LICENSE', V), 'utf8'), /MIT License/);
  assert.match(fs.readFileSync(new URL('NOTICE', V), 'utf8'), /Apache/);
  assert.match(lib, /^\/\*! liquid-glass 1\.4\.1 \| MIT \| github\.com\/millkivey\/liquid-glass[^\n]*\*\/\n\/\* Changed for XAUCORE, each line marked «XAUCORE»: one in Tabs \(addStyle, 2026-12-19\), two in the maps of live glass \(cutOf, boxBend, 2026-12-23\), one in the drop's rehearsal \(rehearse, 2026-12-25\), two in the bar's edge seen through the drop \(Edge, 2026-12-25\), one in the bend of the letters \(print, 2026-12-25\), one in how the drop gives \(water, 2026-12-25\)\. \*\/\n/);
  assert.equal(lib.split('\n').filter(l => l.includes('XAUCORE')).length, 9, 'the note and the eight lines');
  // the rest is upstream 1.4.1 to the byte (sha-256 of the file as vendored on 2026-12-17)
  assert.equal(crypto.createHash('sha256').update(lib.split('\n').filter(l => !l.includes('XAUCORE')).join('\n'), 'utf8').digest('hex'),
    '7153aba25a318c0cc55aa9712774d530e1cea9b8a9cbf059f755307971ce5aca', 'nothing else in it changed');
  // tabs with no bar of their own (ours) had no stylesheet: only a pane, a control or a scrubber added it
  assert.match(lib, /var Tabs = class \{\n  constructor\(el, options = \{\}\) \{\n    var _a;\n    addStyle\(\);  \/\/ XAUCORE: /);
  // the maps of live glass: whole, at one map pixel a CSS pixel (tests/glass-optics.test.mjs weighs why)
  assert.match(lib, /function cutOf\(w, h, r, edge, k\) \{\n  return null;  \/\/ XAUCORE: /); assert.match(lib, /light = false, aside = 0\) \{\n  if \(light\) dpr2 = 1;  \/\/ XAUCORE: /);
  // a bar with no size yet (its page still being laid out) has no glass to rehearse the drop on: it threw, and that kind of drop was never rehearsed again (2026-12-25)
  assert.match(lib, /\]\.join\(\);\n  if \(!\(W > 3 && H > 3\) \|\| pane && !pane\.b\) return;  \/\/ XAUCORE: [^\n]*\n  if \(flown\.has\(kind2\)\) return;\n  flown\.add\(kind2\);/);
  assert.match(lib, /export \{\n  auto,\n  config,\n  defaults,\n  glass2 as glass,\n  play\n\};\s*$/, 'the ES module build: nothing starts by itself');
  assert.ok(!/\b(eval|new Function|XMLHttpRequest|WebSocket|sendBeacon|document\.cookie|localStorage|sessionStorage|indexedDB)\b/.test(lib));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(lib), 'no address of its own to call');
});

test('loaded in one place, only for the owner\'s tab bar', () => {
  assert.match(sec('function lgxLoad(){', '\n}\n'), /import\("\/vendor\/liquid-glass\/liquid-glass\.js" \+ \(_lgxTries \? "\?retry=" \+ _lgxTries : ""\)\)/);
  // (and one line of the head asks for the same file early, 2026-12-23: the opening grinds the drop with it)
  assert.equal((html.match(/liquid-glass\/liquid-glass\.js/g) || []).length, 2, 'one place loads it');
  assert.equal((html.match(/import\("\/vendor\//g) || []).length, 1); assert.ok(html.includes('\n<link rel="modulepreload" href="/vendor/liquid-glass/liquid-glass.js">\n'));
  const apply = sec('function lgxNavApply(){', '\n}\n');
  assert.match(apply, /^function lgxNavApply\(\)\{\n  const bar = lgxNavOn\(\) \? document\.querySelector\("#app > \.bottomnav\.lgx-drop"\) : null;/);
  assert.match(apply, /if\(_lgxBar && _lgxBar !== bar\)\{ try\{ if\(_lgx\)\{ from = lgxNavWhere\(_lgx\.glass\.get\(_lgxBar\)\); _lgx\.glass\.remove\(_lgxBar\); \} \}catch\(e\)\{\} _lgxBar = null; \}[\s\S]*v\.inst\.set\(settings\);[\s\S]*\n  if\(!bar\) return;\n  if\(!_lgx\)\{ lgxLoad\(\)/, 'a rebuilt or gone bar takes their tabs with it (where its drop was is kept for the new one: nav-tab-flight)');
  assert.match(sec('function lgxNavOn(){', '\n'), /lgNewOn\(\)/);
  // our lenses, our press: no test in their way any more
  assert.ok(!/lgmk/.test(html.replace('localStorage.removeItem("xc_lgmk")', '')), 'the test glass is gone, all of it');
  assert.ok(!html.includes('Тест: стекло liquid-glass'), 'its switch and its words');
  assert.match(html, /try\{localStorage\.removeItem\("xc_lgmk"\);/, 'a device left in the test leaves it');
  assert.match(html, /  if\(glassOn\(\)\)\{\n    lgxNavApply\(\);\n    glassDrops\(app\(\)\);/);
  // the one class name the library shares with us was an unused rule of ours: renamed, it cannot reach the library's layers
  assert.ok(!html.includes('.lg-ghost'));
});

test('the corner menu goes home to its button: no black disc, no X left over another page', () => {
  // the X alone rides in the glass, in a drop of the button's own size (the library's 44 px floor taken off)
  assert.ok(html.includes('.xc-menu-lens .lg-key svg circle{display:none}'));
  assert.match(html, /\n\.xc-menu-lens\{position:absolute;min-width:0;/);
  const el = (box = [0, 0, 0, 0]) => ({
    style: { setProperty(k, v){ this[k] = v; }, removeProperty(k){ delete this[k]; } }, isConnected: true, kids: [],
    classList: { s: new Set(), add(c){ this.s.add(c); }, remove(c){ this.s.delete(c); } },
    offsetLeft: box[0], offsetTop: box[1], offsetWidth: box[2], offsetHeight: box[3],
    getBoundingClientRect: () => ({ left: box[0], top: box[1], width: box[2], height: box[3] }),
    setAttribute(){}, append(...e){ this.kids.push(...e); }, insertBefore(e){ this.kids.push(e); }, remove(){ this.isConnected = false; }
  });
  function open(){
    const it = { p: { x: 0 }, up: { x: 0 }, opened: false, drawn: 0, open(){ this.opened = true; }, close(){ this.opened = false; }, draw(){ this.drawn++; }, rest(){}, refresh(){} };
    const page = { mark: null }, m = el([0, 0, 412, 915]), sh = el([8, 6, 330, 890]), mark = el([12, 11, 42, 42]);
    mark.getBoundingClientRect = () => ({ left: 13.13, top: 12.13, width: 39.74, height: 39.74 });     // under the finger
    let glass = 0;
    const c = vm.createContext({
      document: { createElement: () => el([0, 0, 42, 42]), querySelector: () => page.mark, body: el() },
      ownerPreview: () => ({}), lgxSupported: () => true, glassOn: () => true, MO: { soft: false }, SHD: {}, LG_UI: { refract: 1 }, LGQ: { b: 1 }, lgq: () => ({ b: 1 }),
      _lgx: { glass: Object.assign(() => { glass++; return it; }, { remove(){ glass--; } }) }, xcLogoSVG: () => '<svg></svg>',
      getComputedStyle: () => ({ backgroundColor: '#fff', borderTopLeftRadius: '28px' }), ResizeObserver: class { observe(){} disconnect(){} },
      clamp: (v, a, b) => Math.max(a, Math.min(b, v)), console
    });
    vm.runInContext(sec('function amGlassMenu(m, sh, mark, open, done){', '\n}\n') + '\n}', c);
    assert.equal(c.amGlassMenu(m, sh, mark, true), true);
    mark.style.opacity = '0';
    let done = 0;
    return { it, page, m, sh, mark, host: m.kids[0], close(){ c.amGlassMenu(m, sh, mark, false, () => { done++; }); }, done: () => done, glass: () => glass };
  }
  const near = (a, b) => assert.ok(Math.abs(parseFloat(a) - b) < .01, a + ' is not ' + b);
  const step = (e, p, up) => { e.it.p.x = p; e.it.up.x = up; e.it.draw(false); };

  let e = open();
  near(e.host.style.left, 12); near(e.host.style.top, 11); near(e.host.style.width, 42); near(e.host.style.height, 42);
  step(e, .001, 0);
  assert.equal(e.done(), 0, 'still opening: the first frames are not the last');
  e.close();
  step(e, .4, -.5); step(e, 0, -.2);
  assert.equal(e.done(), 0, 'the drop is still coming in');
  step(e, -.004, -.02);
  assert.equal(e.done(), 1, 'home: the button takes over without waiting for the rest of the spring');
  assert.equal(e.host.isConnected, false); assert.equal(e.glass(), 0); assert.equal(e.m._glassMenu, null); assert.ok(!('opacity' in e.mark.style));
  e.it.rest();
  assert.equal(e.done(), 1, 'once');

  e = open(); e.close(); step(e, .3, -.5);                            // a tab tapped while it closes: that page has no such button
  e.mark.isConnected = false;
  const drawn = e.it.drawn;
  step(e, .2, -.5);
  assert.equal(e.done(), 1, 'gone with its page'); assert.equal(e.host.isConnected, false); assert.equal(e.it.drawn, drawn, 'not one frame more');

  e = open(); e.close(); step(e, .3, -.5);                            // the same page drawn anew: into the new button
  e.mark.isConnected = false; e.page.mark = el([12, 11, 42, 42]);
  step(e, .2, -.5);
  assert.equal(e.done(), 0); assert.equal(e.page.mark.style.opacity, '0', 'one X, not two');
  step(e, 0, 0);
  assert.equal(e.done(), 1); assert.ok(!('opacity' in e.page.mark.style));
});
