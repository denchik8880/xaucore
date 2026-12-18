// The test glass (2026-12-17, owner: «У нас стекло работает как тут? Если нет сделайте тест версию … как бы у нас было 1 в 1
// github.com/millkivey/liquid-glass»): a switch of the owner's puts the library's glass on our screens. Off, nothing of it is
// loaded or changed; on, our lenses and press stand aside, the tab bar is a plain row for its tabs, and its licences come with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const V = new URL('../public/vendor/liquid-glass/', import.meta.url);

test('the library is vendored with its licences, untouched, and nothing in it calls out or runs strings', () => {
  const lib = fs.readFileSync(new URL('liquid-glass.js', V), 'utf8');
  assert.match(fs.readFileSync(new URL('LICENSE', V), 'utf8'), /MIT License/);
  assert.match(fs.readFileSync(new URL('NOTICE', V), 'utf8'), /Apache/);
  assert.match(lib, /export \{\n  auto,\n  config,\n  defaults,\n  glass2 as glass,\n  play\n\};\s*$/, 'the ES module build: nothing starts by itself');
  assert.ok(!/\b(eval|new Function|XMLHttpRequest|WebSocket|sendBeacon|document\.cookie|localStorage|sessionStorage|indexedDB)\b/.test(lib));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(lib), 'no address of its own to call');
});

test('loaded only in the test, before first paint the class, and the switch is the owner\'s', () => {
  assert.match(html, /try\{if\(localStorage\.getItem\("xc_lgmk"\)==="1"\)document\.documentElement\.classList\.add\("lgmk"\);/);
  const load = sec('function lgmkLoad(){', '\n}\n');
  assert.match(load, /import\("\/vendor\/liquid-glass\/liquid-glass\.js"\)/);
  assert.equal((html.match(/liquid-glass\/liquid-glass\.js/g) || []).length, 1, 'one place loads it');
  assert.match(sec('function lgmkApply(){', '\n}\n'), /^function lgmkApply\(\)\{\n  if\(!lgmkOn\(\)\) return;/);
  const prefs = sec('function screenPrefs(){', '\n}\n');
  assert.ok(prefs.includes('${g && typeof isOwnerHere === "function" && (isOwnerHere() || (typeof lgmkOn === "function" && lgmkOn())) ? row("lgmk", pfIc("drop", "#ff9f0a"), L("Тест: стекло liquid-glass")'),
    'only an owner device sees it (and a device in the test, to leave it)');
  assert.match(html, /act\("lgmk", \(\)=> lgmkSet\(!lgmkOn\(\)\)\);/);
  assert.match(sec('function lgmkSet(on){', '\n}\n'), /location\.reload\(\);/);
  assert.match(html, /^"Тест: стекло liquid-glass":\["[^"]+","[^"]+","[^"]+","[^"]+"\],$/m);
});

test('in the test our lenses, press, drop and bar stand aside; out of it they are as they were', () => {
  assert.match(sec('function lgGlass(el, w, h, scale, blur, force, fixed, rad, rim, chroma){', '\n}\n'), /if\(\(typeof lgmkOn === "function" && lgmkOn\(\)\)\)\{ el\._lg = null; el\.style\.removeProperty\("backdrop-filter"\); _lgEls\.delete\(el\); return; \}/);
  assert.match(sec('function glassTarget(node){', '\n}\n'), /if\(\(typeof lgmkOn === "function" && lgmkOn\(\)\)\) return null;/);
  assert.match(html, /  if\(glassOn\(\) && \(typeof lgmkOn === "function" && lgmkOn\(\)\)\) lgmkApply\(\);\n  else if\(glassOn\(\)\)\{\n    lgxNavApply\(\);\n    glassDrops\(app\(\)\);/);
  const bar = sec('function bottomNav(){', '\n}\n');
  assert.ok(bar.indexOf('if(typeof lgxNavOn === "function" && lgxNavOn()){') < bar.indexOf('navLayoutScale();'), 'their bar is built before our drop is touched');
  assert.match(bar, /<nav class="bottomnav lgx-nav\$\{navLoss\(\) \? " pnl-loss" : ""\}\$\{t === "positions" \? " on-pos" : ""\}">/, 'the bar of their drop (the test and, since 2026-12-18, the glass bar itself)');
  assert.match(bar, /\$\{on \? ' aria-current="page"' : ""\}/, 'their tabs find the chosen one by aria-current');
  assert.match(html, /if\(keepBar\.classList\.contains\("lgx-nav"\) && b\.hasAttribute\("aria-current"\) !== on\)\{ if\(on\) b\.setAttribute\("aria-current", "page"\); else b\.removeAttribute\("aria-current"\); \}/, 'a kept bar moves its mark');
  assert.match(html, /  if\(navBar && navBar\.classList\.contains\("lgx-nav"\)\)\{\}[^\n]*\n  else if\(navBar && navBar\._kept\) navBubKick\(\); else navBind\(navBar\);/);
  // the test bar's buttons stand side by side whatever our glass bar's rule says
  assert.match(html, /\.bottomnav\.lgx-nav>button\{position:relative!important;left:auto!important;right:auto!important;top:auto!important;bottom:auto!important;width:auto!important;/);
  // the one class name the library shares with us was an unused rule of ours: renamed, it cannot reach the library's layers
  assert.ok(!html.includes('.lg-ghost'));
});
