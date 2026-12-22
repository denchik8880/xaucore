// The library github.com/millkivey/liquid-glass in our app (2026-12-17 a test of the owner's: «У нас стекло работает как
// тут? Если нет сделайте тест версию … 1 в 1»; 2026-12-18/19 the real thing: our glass with their bend and rainbow, our tab
// bar with their drop). It is vendored with its licences, changed in one marked line, loaded in one place and only for the
// owner's tab bar; the test that put their glass on our screens is gone, its switch and its mark with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const V = new URL('../public/vendor/liquid-glass/', import.meta.url);

test('the library is vendored with its licences, changed in one marked line, and nothing in it calls out or runs strings', () => {
  const lib = fs.readFileSync(new URL('liquid-glass.js', V), 'utf8').replaceAll('\r\n', '\n');   // (a checkout may write CRLF)
  assert.match(fs.readFileSync(new URL('LICENSE', V), 'utf8'), /MIT License/);
  assert.match(fs.readFileSync(new URL('NOTICE', V), 'utf8'), /Apache/);
  assert.match(lib, /^\/\*! liquid-glass 1\.4\.1 \| MIT \| github\.com\/millkivey\/liquid-glass[^\n]*\*\/\n\/\* Changed for XAUCORE \(2026-12-19\): one line in Tabs \(addStyle\), marked «XAUCORE» there\. \*\/\n/);
  assert.equal(lib.split('\n').filter(l => l.includes('XAUCORE')).length, 2, 'the note and the one changed line');
  // the rest is upstream 1.4.1 to the byte (sha-256 of the file as vendored on 2026-12-17)
  assert.equal(crypto.createHash('sha256').update(lib.split('\n').filter(l => !l.includes('XAUCORE')).join('\n'), 'utf8').digest('hex'),
    '7153aba25a318c0cc55aa9712774d530e1cea9b8a9cbf059f755307971ce5aca', 'nothing else in it changed');
  // tabs with no bar of their own (ours) had no stylesheet: only a pane, a control or a scrubber added it
  assert.match(lib, /var Tabs = class \{\n  constructor\(el, options = \{\}\) \{\n    var _a;\n    addStyle\(\);  \/\/ XAUCORE: /);
  assert.match(lib, /export \{\n  auto,\n  config,\n  defaults,\n  glass2 as glass,\n  play\n\};\s*$/, 'the ES module build: nothing starts by itself');
  assert.ok(!/\b(eval|new Function|XMLHttpRequest|WebSocket|sendBeacon|document\.cookie|localStorage|sessionStorage|indexedDB)\b/.test(lib));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(lib), 'no address of its own to call');
});

test('loaded in one place, only for the owner\'s tab bar', () => {
  assert.match(sec('function lgxLoad(){', '\n}\n'), /import\("\/vendor\/liquid-glass\/liquid-glass\.js" \+ \(_lgxTries \? "\?retry=" \+ _lgxTries : ""\)\)/);
  assert.equal((html.match(/liquid-glass\/liquid-glass\.js/g) || []).length, 1, 'one place loads it');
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
