// Our glass with the optics of github.com/millkivey/liquid-glass (2026-12-18, owner: «вот такое должно быть у нас, один в
// один … переделать именно на нашем стекле переломление и дисперсию … кнопки и всё остальное оставить нашими … каплю нижнюю
// с видео такую же»; 2026-12-19, on the owner-only deploy: «нужно все то же что было раньше только переломление и дисперсию
// другую сделать как на сайте … мой с трейдер не полностью накрывает капля … настройки стекла … должна работать каждая
// функция»). The bend must be theirs to the thousandth of a pixel; everything else of our glass stays exactly as it was (the
// same tail of frost, colour and brightness, our rim light, our press); the sheets' edge strips carry their bend; the tab bar
// is ours with their drop, which holds every caption whole and follows our dials.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const optics = sec('const LGO_PROFILES = {', '\nconst lgoGrain =');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(optics + '\nthis.lgoBend = lgoBend; this.lgoTable = lgoTable; this.lgoField = lgoField; this.P = LGO_PANE; this.B = LGO_BUTTON; this.D = LGO_DROP;', ctx);

// the library's own numbers (src/optics.js bendAt / bendTable, run on 2026-12-18)
const REF = {
  pane: { at: [11.0498, 17.6102, 11.0703, 5.4553, 1.9406, 0.3032, 0.0014], max: 19.4016 },
  button: { at: [6.6315, 8.8594, 3.9111, 1.0064, 0.036, 0, 0], max: 10.7547 },
  drop: { at: [-0.0107, -0.7561, -2.0949, -3.1839, -2.4723, 0, 0], max: 3.2341 },
};
const DS = [0, 1, 3, 6, 10, 15, 20];

test('the bend is theirs: Snell\'s law over a soft rim (pane, button) and the turned-up lip of the drop', () => {
  for (const [k, o] of [['pane', ctx.P], ['button', ctx.B], ['drop', ctx.D]]) {
    DS.forEach((d, i) => assert.ok(Math.abs(ctx.lgoBend(d, o) - REF[k].at[i]) < 1e-3, `${k} at ${d}px: ${ctx.lgoBend(d, o)} vs ${REF[k].at[i]}`));
    assert.ok(Math.abs(ctx.lgoTable(o).max - REF[k].max) < 1e-3, `${k} max`);
  }
  assert.deepEqual({ ...ctx.P }, { bezel: 21, depth: 24, gap: 10, ior: 1.5, profile: 'soft' });
  assert.deepEqual({ ...ctx.B }, { bezel: 12, depth: 14, gap: 6, ior: 1.5, profile: 'soft' });
  assert.deepEqual({ ...ctx.D }, { bezel: 14, depth: 9, gap: 22, ior: 1.5, profile: 'lip', zoom: 1.13 });
  // past the curved rim the glass is flat: nothing bends
  assert.equal(ctx.lgoBend(21, ctx.P), 0);
  // the way in, at a straight edge and in a corner
  const q = { x: 0, y: 0 };
  assert.equal(ctx.lgoField(50, 1, 100, 40, 20, q), 1); assert.deepEqual({ ...q }, { x: 0, y: 1 });
  ctx.lgoField(2, 2, 100, 40, 20, q); assert.ok(q.x > 0 && q.y > 0 && Math.abs(Math.hypot(q.x, q.y) - 1) < 1e-9);
});

test('their map and filter: 128 is «stay», the shift scattered, no last blur, the rainbow along the rim, our rim light kept', () => {
  const map = sec('function lgoMap(kind, w, h, r, o, k, edge){', '\n}\n');
  assert.match(map, /p\[ix\] = Math\.max\(0, Math\.min\(255, Math\.floor\(127\.5 \+ 127\.5 \* vx \/ max \+ lgoGrain\(i, j\)\)\)\);/);
  assert.match(map, /if\(kind === "turn"\)\{ if\(d < band\)\{ const f = lgoFade\(Math\.max\(0, d\), band\) \* \(edge \? lgoEdge\(y, h, edge\) : 1\); vx = q\.y \* f; vy = -q\.x \* f; \} \}/, 'the turn map runs along the rim');
  assert.match(map, /p\[ix \+ 2\] = kind === "turn" \? 0 : lgGlowAt\(d\);/, 'blue: our rim light\'s mask, exact');
  assert.match(map, /const m = \{ parts: \[\{ x: 0, y: 0, w, h, url: cv\.toDataURL\(\) \}\], scale: 2 \* max \};/, 'one picture; feDisplacementMap\'s scale undoes the encoding');
  const fl = sec('function lgoFilterId(w, h, r, o, opt){', '\n}\n');
  for (const k of ['pass("SourceGraphic", "m", map.scale * str, false, rb ? "bent" : "o");', 'pass("bent", "turn", -2 * rb, true, "t0");',
    'pass("bent", "turn", 2 * rb, true, "t2");', 'result: "o" });\n  }', 'if(gl) lgGlowStage(fl, el, gl);', '_lgoDms.push(d);',
    'if(pad) el("feFlood", { "flood-color": "rgb(128,128,0)", result: res + "p" });', 'if(pad){ const mg = el("feMerge", { result: res });'])
    assert.ok(fl.includes(k), k);
  assert.ok(!fl.includes('feGaussianBlur'), 'crystal inside: no last blur over what is seen through the glass');
  assert.ok(!/LG_UI\.refract/.test(fl), '«Преломление» is no part of a filter\'s name: lgScaleAll sets it in place');
  assert.ok(!html.includes('function lgoCss('), 'their order (frost before the bend) went with their frost');
  // the strength of a pass and the edge the rainbow favours, run
  const c = { LG_UI: { refract: 1 } }; vm.createContext(c);
  vm.runInContext(sec('const lgoEdge = ', '\n') + '\n' + sec('const lgoScale = ', '\n') + '\nthis.lgoEdge = lgoEdge; this.lgoScale = lgoScale;', c);
  assert.equal(c.lgoScale({ _lgoB: 10, _lgoFix: false }), '10.00');
  c.LG_UI.refract = 1.5; assert.equal(c.lgoScale({ _lgoB: 10, _lgoFix: false }), '15.00', '«Преломление» scales the bend');
  c.LG_UI.refract = 2; assert.equal(c.lgoScale({ _lgoB: 10, _lgoFix: false }), '15.00', 'never past 1.5');
  assert.equal(c.lgoScale({ _lgoB: -4.4, _lgoFix: true }), '-4.40', 'the rainbow\'s passes keep their width');
  assert.ok(Math.abs(c.lgoEdge(40, 40, 'b') - 1) < 1e-9 && Math.abs(c.lgoEdge(0, 40, 'b') - .3) < 1e-9, 'fullest at the bottom edge');
  assert.ok(Math.abs(c.lgoEdge(0, 40, 't') - 1) < 1e-9 && Math.abs(c.lgoEdge(40, 40, 't') - .3) < 1e-9, '«Верхний край»: the top');
  assert.match(sec('function lgScaleAll(){', '\n}\n'), /for\(const dm of _lgoDms\)\{ const scale = lgoScale\(dm\); if\(dm\.getAttribute\("scale"\) !== scale\) dm\.setAttribute\("scale", scale\); \}/);
  assert.match(html, /MIT License, Copyright \(c\) 2026 millkivey; the licence is in\n   \/vendor\/liquid-glass\/LICENSE/);
});

// lgoMap run for real on a canvas stand-in
function mapRig() {
  const ctx = { Math, Object, window: { devicePixelRatio: 3.5 }, Map, Float32Array, Uint8Array, Uint32Array, Uint8ClampedArray };
  ctx.document = { createElement: () => { const cv = { width: 0, height: 0 }; cv.getContext = () => ({ createImageData: (W, H) => ({ data: new Uint8ClampedArray(W * H * 4) }), putImageData: img => { cv.img = img; } });
    cv.toDataURL = () => { const u = 'map:' + (ctx.n = (ctx.n || 0) + 1); ctx.store[u] = { W: cv.width, H: cv.height, d: cv.img.data }; return u; }; return cv; } };
  ctx.store = {};
  vm.createContext(ctx);
  vm.runInContext(optics + '\n' + sec('const lgoGrain =', '\n') + '\n' + sec('const lgoFade =', '\n') + '\n' + sec('const _lgoMaps = ', '\n') + '\n' + sec('const lgoEdge = ', '\n') + '\n' + sec('const lgoDensity = ', '\n') + '\n'
    + sec('const lgGlowAt = ', '\n') + '\n' + sec('function lgoMap(kind, w, h, r, o, k, edge){', '\n}\n') + '\n}\nthis.map = lgoMap; this.density = lgoDensity; this.P = LGO_PANE; this.B = LGO_BUTTON; this.glow = lgGlowAt; this.grain = lgoGrain; this.lgoField = lgoField; this.lgoTable = lgoTable;', ctx);
  return ctx;
}
test('a map is one light picture (2026-12-23, «жидкое стекло фризит на телефоне»): one map pixel a CSS pixel, never cut and merged again - ours and the library\'s', () => {
  const c = mapRig();
  assert.equal(c.density('bend', 174, 56), 1, 'whatever the screen: each frame hands every map to the graphics card again');
  // every pixel of it is the bend itself, the flat middle too (a row's middle is skipped, not left empty)
  for (const [w, h, r, o] of [[174, 56, 28, c.B], [300, 120, 28, c.P], [44, 44, 22, c.B], [328, 56, 28, c.B]]) {
    const m = c.map('bend', w, h, r, o, 1, ''), q = m.parts[0], s = c.store[q.url]; assert.equal(m.parts.length, 1); assert.deepEqual([q.x, q.y, q.w, q.h, s.W, s.H], [0, 0, w, h, w, h]);
    const T = c.lgoTable(o), bz = Math.min(o.bezel, h / 2), r2 = Math.min(Math.max(r, bz), w / 2, h / 2), e = { x: 0, y: 0 }, n = { x: 0, y: 0 }; let worst = 0;
    assert.ok(Math.abs(m.scale - 2 * T.max) < 1e-6);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const d2 = c.lgoField(i + .5, j + .5, w, h, r2, e), d = c.lgoField(i + .5, j + .5, w, h, r, n), b = d < bz ? T.at(Math.max(0, d)) : 0, ix = (j * w + i) * 4;
      worst = Math.max(worst, Math.abs(s.d[ix] - Math.floor(127.5 + 127.5 * e.x * b / T.max + c.grain(i, j))), Math.abs(s.d[ix + 1] - Math.floor(127.5 + 127.5 * e.y * b / T.max + c.grain(i + 47, j + 17))));
      if (d < 20) worst = Math.max(worst, Math.abs(s.d[ix + 2] - Math.round(c.glow(d))));
      assert.equal(s.d[ix + 3], 255); void d2;
    }
    assert.ok(worst <= 1, `${w}x${h}: worst ${worst} of 255`);
  }
  // in the filter: one feImage where the glass is, and a merge only round a plate that is smaller than its box
  const fl = sec('function lgoFilterId(w, h, r, o, opt){', '\n}\n'); assert.equal((fl.match(/el\("feImage"/g) || []).length, 1); assert.ok(!/lgoSpan|LGO_MID/.test(html));
  // the library's drop and panes: the same two lines in its own file, marked
  const lib = fs.readFileSync(new URL('../public/vendor/liquid-glass/liquid-glass.js', import.meta.url), 'utf8');
  assert.match(lib, /function cutOf\(w, h, r, edge, k\) \{\n {2}return null; {2}\/\/ XAUCORE: /); assert.match(lib, / {2}if \(light\) dpr2 = 1; {2}\/\/ XAUCORE: /);
});

test('glass that lies on the page itself keeps its colour and light and no bend: there is only the page\'s even ground under it', () => {
  const b = lensRig(true), tile = { ...piece(), matches: q => q === '.still' }; tile.rainTail = 'x';
  b.lgGlass(tile, 158, 180, 18, 0, false, false, 19); assert.equal(tile.style.backdropFilter, 'saturate(1.35) brightness(1.03)'); assert.equal(tile.rainTail, null, 'nothing to part while the page moves either');
  b.lgGlass(tile, 320, 52, undefined, 16); assert.equal(tile.style.backdropFilter, 'saturate(1.8) brightness(1.03)');
  assert.match(html, /\nconst LGO_STILL = "#app :is\(\.mc-act-ic,\.mc-pill,\.mc-acsel,\.mc-tile\)";\n/);
});

// lgGlass run for real, the owner's way and everyone's: the same piece must get the same material - only the filter
// (the bend) may differ
function lensRig(newOn) {
  const ctx = {
    Math, JSON, LG_LENS: true, LGQ: { b: .31 }, LG_UI: { refract: 1 }, DISP: { on: true, drops: true, str: 50, top: false },
    document: { documentElement: { dataset: {} } }, _lgEls: new Set(),
    glassOn: () => true, lgFeat: () => 'headers', clamp: (v, a, b) => Math.max(a, Math.min(b, v)), dispWants: () => true,
    lgNewOn: () => newOn, LGO_PANE_SEL: '.pane', LGO_STILL: '.still', LGO_PANE: { bezel: 21 }, LGO_BUTTON: { bezel: 12 }, LGO_DROP: { bezel: 14 },
    lgoFilterId: (w, h, r, o, opt) => 'lgo' + o.bezel + JSON.stringify(opt), lgFilterId: (...a) => 'lg' + a.join('-'),
    lgoRainBind: (el, p, tail) => { el.rainTail = tail; }, lgRainBind: (el, w, h, sc, rad, rm, tail) => { el.rainTail = tail; }, lgRainUnbind: el => { el.rainTail = null; },
  };
  vm.createContext(ctx);
  vm.runInContext(sec('function lgGlass(el, w, h, scale, blur, force, fixed, rad, rim, chroma){', '\n}\n') + '\n}\nthis.lgGlass = lgGlass;', ctx);
  return ctx;
}
const piece = (cls = []) => ({ classList: { contains: c => cls.includes(c) }, matches: () => false, style: { backdropFilter: '', removeProperty() {} } });
const tailOf = f => f.replace(/ ?url\([^)]*\)/, '').trim();              // (the material without its lens: a heavy frost stands before it, a light one after, 2026-12-24)

test('everything of our glass but its bend is as it was: the same frost, colour, brightness, tail of its own and rim in motion', () => {
  const cases = [
    ['«Новый ордер»', [], [174, 56, 26, .6, false, false, undefined, undefined, true]],
    ['a capsule (frosted 16)', [], [120, 36, undefined, 16]],
    ['a banner', ['toast'], [300, 60, 0, 6]],
    ['a pressed button', ['pressing'], [44, 44, 32, .6]],
    ['the slider\'s knob', [], [56, 36, 26, .3, true, true, undefined, 7]],
    ['the sub-tab drop', [], [80, 30, 7, .12, false, true, 0, -8, true]],
  ];
  for (const tone of [undefined, 'aurora']) for (const [name, cls, args] of cases) {
    const a = lensRig(false), b = lensRig(true);
    a.document.documentElement.dataset.tone = b.document.documentElement.dataset.tone = tone;
    const pa = piece(cls), pb = piece(cls);
    a.lgGlass(pa, ...args); b.lgGlass(pb, ...args);
    assert.ok(pb.style.backdropFilter.startsWith(cls.includes('toast') ? 'blur(20.00px) url(#lgo' : 'url(#lgo'), name + ': the owner\'s bend is theirs');
    assert.equal(tailOf(pb.style.backdropFilter), tailOf(pa.style.backdropFilter), name + (tone ? ' (Сияние)' : '') + ': the same material');
    assert.equal(pb.rainTail, pa.rainTail, name + ': the same material in motion');
  }
  // a lens of its own tail keeps it (the sub-tab drop in the light theme)
  const b = lensRig(true), pb = piece(); pb._lgTail = ' blur(0px) saturate(1.1)';
  b.lgGlass(pb, 80, 30, 7, .12, false, true, 0, -8, true);
  assert.ok(pb.style.backdropFilter.endsWith(') blur(0px) saturate(1.1)'));
  // which of their glass: a pane for a tile or anything taller than a finger, a button for the rest; a drop's lip for drops
  const g = sec('function lgGlass(el, w, h, scale, blur, force, fixed, rad, rim, chroma){', '\n}\n');
  assert.match(g, /const pane = el\.matches\(LGO_PANE_SEL\) \|\| Math\.min\(w, h\) > 80/);
  assert.match(g, /o: pane \? LGO_PANE : LGO_BUTTON,/);
  assert.match(g, /lgoFilterId\(w, h, r, LGO_DROP, \{ k: clamp\(\(scale \|\| 22\) \/ 22, \.5, 1\.5\), rainbow: rb, stretch: !!el\._lgStretch \}\)/);
  assert.match(g, /rb = DISP\.on && DISP\.drops \? 1\.1 \* DISP\.str \/ 50 : 0/);
  assert.match(g, /glow: el\.classList\.contains\("pressing"\) \? 2 : 1/, 'our rim light, brighter pressed');
  // the owner's branches first, everyone else's as deployed after them
  assert.ok(g.indexOf('  if(fixed && lgNewOn()){') > 0 && g.indexOf('  }else if(!fixed && lgNewOn()){') > g.indexOf('  if(fixed && lgNewOn()){'));
  assert.ok(g.indexOf('sc = Math.max(3, Math.round(md * .18') > g.indexOf('  }else if(!fixed && lgNewOn()){'), 'everyone else: the glass as it was');
  assert.ok(!/LGQ\.b \* 3\.2/.test(html), 'their frost is gone');
  // the sheets' edge strips carry their pane's bend, at its own scale
  assert.match(sec('function lgPanelMap(w, h, rad, band, x0, y0, sw, sh){', '\n}\n'), /const T = lgoPane\(w, h\), MX = T\.max \|\| 1/);
  assert.match(sec('function lgPanelFilter(w, h, rad, band, scale){', '\n}\n'), /scale = \+\(2 \* \(lgoPane\(w, h\)\.max \|\| 1\)\)\.toFixed\(2\);/);
});

test('the tab bar is ours with their drop, and every dial reaches the drop', () => {
  assert.match(sec('function lgxNavOn(){', '\n'), /lgxSupported\(true\) && lgNewOn\(\) && glassOn\(\) && glassOn\("nav"\);/, 'enabled for every glass dock');
  const c = { LG_UI: { refract: 1, depth: 1, light: 1, line: 1 }, DISP: { on: true, drops: true, str: 50 }, on: true }; vm.createContext(c);
  c.glassOn = () => c.on;
  vm.runInContext(sec('function lgxNavOpts(row = false){', '\n}\n') + '\n}\n' + sec('function lgxLitAngle(){', '\n}\n') + '\n}\nthis.f = lgxNavOpts;', c);
  const opts = () => JSON.parse(JSON.stringify(c.f(true)));
  assert.deepEqual(opts(), { bar: false, drop: { depth: 9, smear: 1, rainbow: 1.1, grow: .107, wide: 1.25, shine: .26, shade: 0, rim: 1, speed: 28, light: 330 } }, 'ordinary rows keep the bare drop');
  Object.assign(c.LG_UI, { refract: 1.5, depth: 2, light: 2, line: 0 }); c.DISP.str = 100;
  assert.deepEqual(opts().drop, { depth: 13.5, smear: 1, rainbow: 2.2, grow: .214, wide: 1.25, shine: .52, shade: 0, rim: .05, speed: 28, light: 330 }, '«Преломление», «Глубина», «Блик», «Обводка», «Дисперсия»');
  c.on = false;
  assert.deepEqual([opts().drop.depth, opts().drop.rainbow, opts().drop.smear], [.01, 0, 0], '«Преломление по краям» off: a flat drop, its letters too (2026-12-24)');
  c.LIT = { wa: 241 };
  assert.equal(opts().drop.light, 60, '«Свет от наклона»: lit from where our light is (10° steps)');
  const light = sec('function lgxNavLight(){', '\n}\n');
  assert.match(light, /if\(!d \|\| d\.busy\) return;/, 'never in flight');
  assert.match(light, /if\(d\.o\.light === a \|\| now - _lgxLitT < 250\) return;/, 'in steps, four a second at most');
  assert.match(light, /d\.set\(\{ light: a \}\)/, 'the drop alone: no refresh of the bar, no jump');
  assert.match(html, /  if\(typeof lgxNavLight === "function"\) lgxNavLight\(\);[^\n]*\n\};/, 'our light\'s every step reaches it');
  const apply = sec('function lgxNavApply(){', '\n}\n');
  assert.match(apply, /g\(bar, Object\.assign\(\{ type: "tabs" \}, o\)\)/);
  assert.match(apply, /if\(bar\._lgxKey !== key\)\{ bar\._lgxKey = key; try\{ it\.set\(o\); \}catch\(e\)\{\} \}/, 'a changed dial reaches the drop');
  assert.match(sec('function lgUiApply(hard){', '\n}\n'), /lgxNavSoon\(\);/, 'every dial of «Настройки стекла»');
  assert.match(html, /function dispSave\(\)\{[^\n]*lgxNavApply\(\);/, '«Дисперсия»');
  assert.match(html, /  navLens\(NB\.clear\);\n  if\(typeof lgxNavApply === "function"\) lgxNavApply\(\);/, 'the clarity (lgRefresh)');
  // our bar, with no drop of ours
  const bar = sec('function bottomNav(){', '\n}\n'), own = bar.slice(bar.indexOf('if(typeof lgxNavOn === "function" && lgxNavOn()){'), bar.indexOf('  const ti = navIndexOf(t);'));
  assert.match(own, /<div class="bottomnav lgx-drop\$\{navLoss\(\) \? " pnl-loss" : ""\}" style="--nrsx:1;--nrsy:1;--nry:0px;--nrgx:0px;--nrgy:0px;--nrtx:0px"><span class="nav-shadow" aria-hidden="true"><\/span><span class="nav-surface" aria-hidden="true"><\/span><span class="nav-neutral"><span class="nav-panel">\$\{row\}<\/span><\/span><\/div>/);
  for (const ours of ['nav-rest', 'nav-bub', 'nav-red', 'nav-lens', 'nav-backdrop']) assert.ok(!own.includes(ours), 'no ' + ours);
  assert.match(own, /\$\{on \? ' aria-current="page"' : ""\} style="\$\{navSlotStyle\(i\)\}"><span class="ic\$\{pos\}">/, 'their tabs find the chosen one; our slots');
  assert.match(own, /<span class="lb\$\{pos\}">\$\{L\(x\[2\]\)\}<\/span>/);
  // kept between screens, so the drop flies; our hands on it
  assert.match(html, /if\(keepBar\.classList\.contains\("lgx-drop"\) && b\.hasAttribute\("aria-current"\) !== on\)/);
  assert.match(html, /html\.replace\(\/\^<div class="bottomnav\[\^"\]\*" style="\[\^"\]\*">\/, ""\)\.replace\(\/ class="\(on\)\?"\/g, ""\)\.replace\(\/ aria-current="page"\/g, ""\)/);
  assert.match(html, /  if\(navBar && navBar\.classList\.contains\("lgx-drop"\)\) lgxNavBind\(navBar\);[^\n]*\n  else if\(navBar && navBar\._kept\) navBubKick\(\); else navBind\(navBar\);/);
  // our own drop's hands never go on their bar - the fonts, a resize, a turned phone refit it instead
  assert.match(sec('function navBind(bar){', '\n}\n'), /^function navBind\(bar\)\{\n  if\(!bar\) return;\n  if\(bar\.classList\.contains\("lgx-drop"\)\)\{ lgxNavRefit\(bar\); return; \}/);
  assert.match(sec('function lgxNavRefit(bar){', '\n}\n'), /if\(!lgxNavFit\(bar\)\) return;\n  bar\._lgxFit = true;\n  const it = _lgx && _lgx\.glass\.get\(bar\); if\(it\) try\{ it\.refresh\(\); \}catch\(e\)\{\}/);
  // a bar built hidden (the full-screen chart, the wallet) is fitted once it has a size
  assert.match(sec('function lgxNavApply(){', '\n}\n'), /if\(!bar\._lgxFit && lgxNavFit\(bar\)\)\{ bar\._lgxFit = true; if\(it\) try\{ it\.refresh\(\); \}catch\(e\)\{\} \}/);
  assert.match(sec('function lgxNavFit(bar){', '\n}\n'), /if\(!bs\.length \|\| !W \|\| !Hb\) return false;/);
  // the row laid out as our bar lays it: the captions' size fitted, an end tab moved in
  assert.match(sec('function lgxNavFit(bar){', '\n}\n'), /const tr = navTrackBuild\(bar\.clientWidth, bar\.clientHeight, bs\.map\(b => \{ const l = b\.querySelector\("\.lb"\); return l \? l\.getBoundingClientRect\(\)\.width \/ sc : 0; \}\)\);/);
  const hands = sec('function lgxNavBind(bar){', '\n}\n');
  assert.match(hands, /if\(tb === S\.ui\.tab && !\(tb === "markets" && S\.ui\.marketOpen\) && !\(tb === "more" && S\.ui\.moreView\)\) return;/, 'the tab you are on, as on our bar');
  assert.match(hands, /Math\.abs\(e\.clientX - \(r\.left \+ r\.width \/ 2\)\) < r\.width \* \.2/, 'pulled up from the middle…');
  assert.match(hands, /openNavCard\(\);/, '…the account card');
  // the layers: their drop between our slab and our row; our grey resting pill, our accent, the red «Позиции»
  for (const css of ['.bottomnav.lgx-drop{touch-action:none!important;--glass-accent:var(--nav-on);--glass-pill:var(--nav-rest)}',
    '.bottomnav.lgx-drop .nav-surface{z-index:-1}', '.bottomnav.lgx-drop button>.ic{color:inherit}',
    '.bottomnav.lgx-drop.lgx-fit button{left:var(--dl);width:var(--dw);top:var(--dt,2.5px);bottom:var(--dt,2.5px);border-radius:var(--dr);padding:0 var(--dpr,0px) 0 var(--dpl,0px)}',
    '.bottomnav.lgx-drop.pnl-loss .lg-ink .npos{color:var(--nav-loss)!important}',
    '.bottomnav.lgx-drop.pnl-loss:not([data-lg-live=""]) button[data-nav="positions"][data-lg-on]{color:var(--nav-loss)!important}',
    '.bottomnav.lgx-drop:not(.pnl-loss) .lg-ink .npos .navpill{background:var(--blue)!important}'])
    assert.ok(html.includes(':root[data-glass="on"]:not([data-lgoff~="nav"]) ' + css), css);
  // the white plate as the owner's cTrader screenshot: a darker hairline at the round ends, a white hairline inside all round,
  // a soft shade cast in along the ends; the slab clipped to the capsule itself (a 30 px corner on the 32 px capsule stood past
  // the outline round both ends and painted it out, 2026-12-20)
  assert.ok(html.includes(':root.lgnew:not([data-theme="dark"])[data-glass="on"]:not([data-lgoff~="nav"]) .bottomnav.lgx-drop .nav-surface::after{content:"";position:absolute;inset:10px;border-radius:999px;'));
  assert.match(html, /:root\.lgnew\[data-glass="on"\]:not\(\[data-lgoff~="nav"\]\) \.bottomnav\.lgx-drop \.nav-surface\{\n  clip-path:inset\([^\n]*round calc\(32px \* var\(--nrsx,1\)\) \/ calc\(32px \* var\(--nrsy,1\)\)\)\}/);
  // every white glass of ours with the screenshot's edge (the owner's, light): one crisp hairline darker at the round ends, no
  // white line there, a grey fill inside the ends, white lines under the top and over the foot
  const edge = html.match(/:root\.lgnew:not\(\[data-theme="dark"\]\)\[data-glass="on"\]\{\n  --lg-ring:[^}]*\}/);
  assert.ok(edge, 'the owner\'s light glass tokens');
  assert.match(edge[0], /--lg-ring:0 0 0 \.5px rgba\(20,24,32,calc\(\.085 \* var\(--lgln,1\)\)\),-1\.3px 0 \.5px -\.75px rgba\(20,24,32,calc\(\.24 \* var\(--lgln,1\)\)\),1\.3px 0 \.5px -\.75px/);
  const tok = name => { const m = edge[0].match(new RegExp('--' + name + ':([^;}]*)')); assert.ok(m, name); return m[1]; };
  const cap = tok('lg-cap'), orb = tok('lg-orb'), panel = tok('lg-body');
  assert.match(cap, /inset 28px 0 22px -17px rgba\(16,24,40,calc\(\.016 \* var\(--lgdk,1\) \* var\(--lgd,1\)\)\),inset -28px 0 22px -17px/, 'the capsule\'s end fill');
  assert.match(orb, /inset 9px 0 8px -5px rgba\(16,24,40,calc\(\.02 \* var\(--lgdk,1\) \* var\(--lgd,1\)\)\),inset -9px 0 8px -5px/, 'a circle\'s, gone 10 px in');
  for (const [nm, t] of [['capsule', cap], ['circle', orb]]) {
    assert.ok(!/inset 0 0 0 \.5px rgba\(255,255,255/.test(t), nm + ': no white line inside the round ends');
    // the white over what the glass bends stays a crisp line along the rim (the review, 2026-12-20: 4-5 px bands at .9 white hid
    // the refraction under the top and over the foot): its inner edge (offset + spread) at most 1.5 px in, blurred at most .5 px
    const lines = [...t.matchAll(/inset 0 (-?[\d.]+)px ([\d.]+)px (-?[\d.]+)px rgba\(255,255,255,/g)];
    assert.equal(lines.length, 2, nm + ': a line under the top and one over the foot');
    for (const [, y, b, s] of lines) {
      assert.ok(Math.abs(+y) + +s <= 1.5, nm + ': the white line reaches ' + (Math.abs(+y) + +s) + ' px in');
      assert.ok(+b <= .5, nm + ': the white line blurred ' + b + ' px');
    }
    assert.match(t, /rgba\(255,255,255,calc\(\.9 \* var\(--lgh,1\)\)\)/, nm + ': «Блик» owns the white');
  }
  // the panels, menus, dialogs, the drawer, the lot drum and the drops keep the body they had: no capsule end fill down their sides
  assert.ok(panel.startsWith('inset 0 0 0 .5px rgba(255,255,255,calc(.85 * var(--lgln,1))),inset 0 1.3px .8px -.5px var(--lg-spec)'), 'the panels\' body');
  assert.ok(!/inset 28px 0/.test(panel), 'no end fill on a panel');
  // who wears which: the capsules and pills the capsule's edge, the round buttons the circle's
  assert.ok(html.includes(':root.lgnew:not([data-theme="dark"])[data-glass="on"] :is(.wl-search,.ab-bal,.chpill,.chlast,.chtrade,.lw-bar button,.mc-pill,.mc-acsel,.subtabs > .sub-glass),\n:root.lgnew:not([data-theme="dark"])[data-glass="on"] .subtabs::before{--lg-body:var(--lg-cap)}'));
  assert.ok(html.includes(':root.lgnew:not([data-theme="dark"])[data-glass="on"] .appbar .ttl{--crys-body:var(--lg-cap)}'));
  assert.ok(html.includes(':root.lgnew:not([data-theme="dark"])[data-glass="on"] :is(.wl-logo,.chfs,.chzoom button,.mini-tools button,.sheet .close,.ot-g .ot-st,.am-mark,.am-acl,.mc-logo){--lg-body:var(--lg-orb)}'));
  // the X is a glass ball wherever it stands, never the flat black disc (the owner 2026-11-28, 2026-12-22: «так нельзя»): every
  // place the app draws it in is in the rule that takes its disc away
  const X = [...html.matchAll(/class="([\w-]+)"[^>]*>\$\{xcLogoSVG\(\)\}/g)].map(m => m[1]);
  assert.deepEqual([...new Set(X)].sort(), ['am-acl', 'am-mark', 'mc-logo', 'wl-logo']);
  for (const c of X) assert.ok(c === 'wl-logo' ? html.includes(':root[data-glass="on"] .wl-logo svg circle{display:none}') : new RegExp('\\[data-glass="on"\\]:not\\(\\[data-lgoff~="headers"\\]\\) :is\\([^)]*\\.' + c + '[^)]*\\) svg circle\\{display:none\\}').test(html), c);
  // and without the glass it is flat as the search beside it: its fill, no rim, no shadow (the owner 2026-12-23)
  const flat = ':is(:root:not([data-glass="on"]),:root[data-lgoff~="headers"]) :is(.wl-logo,.am-mark,.am-acl,.mc-logo)';
  assert.ok(html.includes('\n' + flat + '{border-radius:50%;background:var(--line);box-shadow:none}\n')); assert.ok(html.includes('\n' + flat + ' svg circle{display:none}\n'));
  assert.ok(!/\n:root:not\(\[data-theme="dark"\]\) :is\(\.wl-logo/.test(html), 'no white ball of its own in the light theme');
  assert.match(html, /applyGlass\(want\); if\(!want\) applyClarity\(saved\); render\(\); otReform\(\); if\(!want\) say\(\); \}\);/, 'the message of the switch-off is a flat one');
  assert.ok(html.includes(':root.lgnew:not([data-theme="dark"])[data-glass="on"] :is(.appbar .iconbtn,.mc-act-ic){--crys-body:var(--lg-orb)}'));
  // the tab bar's white hairline along its top and its foot only - none just inside the outline at the round ends
  const after = html.match(/\.bottomnav\.lgx-drop \.nav-surface::after\{content:"";position:absolute;inset:10px;border-radius:999px;pointer-events:none;\n  box-shadow:[^}]*\}/);
  assert.ok(after, 'the light plate\'s inner light');
  assert.ok(after[0].includes('box-shadow:inset 0 .5px 0 0 rgba(255,255,255,calc(.8 * var(--lgln,1))),inset 0 -.5px 0 0 rgba(255,255,255,calc(.8 * var(--lgln,1))),'));
  assert.ok(!/inset 0 0 0 [\d.]+px rgba\(255,255,255/.test(after[0]), 'no white all the way round');
  // one glass for every plate (the owner's, every theme): the sub-tabs' inner light on their glass layer, above its frost
  assert.ok(html.includes(':root.lgnew[data-glass="on"]:not([data-lgoff~="headers"]) .subtabs{box-shadow:var(--lg-ring),var(--lg-lift1)}'));
  assert.ok(html.includes(':root.lgnew[data-glass="on"]:not([data-lgoff~="headers"]) .subtabs > .sub-glass,:root.lgnew[data-glass="on"]:not([data-lgoff~="headers"]) .subtabs::before{box-shadow:var(--lg-body)}'));
  const plates = html.match(/:root\.lgnew\[data-glass="on"\],:root\.lgnew\[data-theme="dark"\]\[data-glass="on"\],:root\.lgnew\[data-theme="dark"\]\[data-tone="aurora"\]\[data-glass="on"\]\{\n  --crys-body:var\(--lg-body\);[^}]*\}/);
  assert.ok(plates, 'the plates\' shared tokens');
  assert.ok(html.includes(':root.lgnew[data-theme="dark"][data-glass="on"],:root.lgnew[data-theme="dark"][data-tone="aurora"][data-glass="on"]{--crys-cap:var(--cap-glass)}'), 'the dark plates the top capsules\' body');
  // one veil in every theme (2026-12-21, the owner agreed): the light plates wear the capsules' veil too
  assert.ok(html.includes('\n:root.lgnew[data-glass="on"],:root.lgnew[data-theme="dark"][data-glass="on"],:root.lgnew[data-theme="dark"][data-tone="aurora"][data-glass="on"]{--crys-cap:var(--cap-glass)}'), 'one veil: the light plates the top capsules\' veil');
  // the pieces that wear the outline alone (the owner's, light) carry 588de35's two white lines on it, «Блик» owning them; the
  // ticket's ± steps (which wear the circle's lines) keep the plain outline
  const lit = html.match(/:root\.lgnew:not\(\[data-theme="dark"\]\)\[data-glass="on"\]\{--lg-ring-0:var\(--lg-ring\);\n  --lg-ring-lit:([^}]*)\}/);
  assert.ok(lit, 'the lit outline');
  assert.ok(lit[1].startsWith('var(--lg-ring),'), 'the outline itself first');
  assert.equal([...lit[1].matchAll(/inset 0 -?1\.25px 1px -\.25px rgba\(255,255,255,calc\(\.9 \* var\(--lgh,1\)\)\)/g)].length, 2, 'a line under the top and one over the foot');
  assert.ok(html.includes(':root.lgnew:not([data-theme="dark"])[data-glass="on"] :is(.cht-lot,.mc-act-ic.dark,.mc-tile,.ot-g .otf,.ot-g .ot-opts,.ot-g .ot-go){--lg-ring:var(--lg-ring-lit)}'));
  assert.ok(html.includes(':root.lgnew:not([data-theme="dark"])[data-glass="on"] .ot-g .ot-st{--lg-ring:var(--lg-ring-0)}'));
  // the quick picks' resting pill in the dark themes: a light one over the capsules' dark track (a black one was nearly lost)
  assert.ok(html.includes(':root.lgnew[data-theme="dark"][data-glass="on"] .mq-track{--glass-pill:rgba(255,255,255,.06);--mq-rest:rgba(255,255,255,.06)}'));
  assert.ok(html.includes(':root.lgnew[data-theme="dark"][data-tone="aurora"][data-glass="on"] .mq-track{--glass-pill:rgba(195,207,230,.08);--mq-rest:rgba(195,207,230,.08)}'));
  // a row whose choice our own white thumb or bubble marks keeps iOS's grey track; the white capsule track only under a drop's
  // grey pill (.mq-track)
  assert.ok(!/--opt-track/.test(plates[0]), 'no white track for every strip');
  assert.ok(html.includes(':root.lgnew[data-glass="on"] .mq-track{--opt-track:var(--cap-glass);--opt-rim:var(--lg-ring),var(--lg-lift1),var(--lg-cap)}'));
  assert.ok(!html.includes('.seg:not(.seg-drag){background:var(--cap-glass)'), 'the segmented controls keep their grey track');
});

// lgxNavFit run on a bar laid out as on the phone (measured in Chrome, 2026-12-19: our slots, icons, counts and the captions
// of every language): every drop holds its icon, its count and its whole caption, stays inside the bar, and moves nothing
function fitRig(labels, badge, centres) {
  const C = centres || [38.4, 115.2, 192, 268.8, 341.6], rect = (l, t, w, h) => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h });
  const props = el => ({ setProperty(k, v) { el.vars[k] = v; }, removeProperty(k) { delete el.vars[k]; } });
  const buttons = C.map((c, i) => {
    const b = { vars: {}, getBoundingClientRect: () => rect(c - 38.4, 0, 76.8, 64) }; b.style = props(b);
    const parts = [{ getBoundingClientRect: () => rect(c - 15, 10.4, 30, 30) }, { getBoundingClientRect: () => rect(c - labels[i] / 2, 43.3, labels[i], 10.5) }];
    if (badge === i) parts.push({ getBoundingClientRect: () => rect(c + 9, 6.4, 16, 13) });
    b.querySelectorAll = () => parts; b.c = c; b.parts = parts; return b;
  });
  const bar = { vars: {}, offsetWidth: 384, offsetHeight: 64, getBoundingClientRect: () => rect(0, 0, 384, 64), querySelectorAll: () => buttons,
    classList: { add() {}, remove() {} } };
  bar.style = props(bar);
  const ctx = { Math, Object }; vm.createContext(ctx);
  vm.runInContext(sec('const LGX_DROP = ', '\n') + '\n' + sec('function lgxNavFit(bar){', '\n}\n') + '\n}\nthis.fit = lgxNavFit;', ctx);
  ctx.fit(bar);
  return buttons;
}
const CAPTIONS = { ru: [33.8, 44.9, 45.6, 63.8, 57.1], en: [41.4, 34, 46.7, 57.3, 41.9], fr: [44.2, 58.7, 46.7, 63.8, 58.1], tr: [46.4, 44, 59.1, 54.3, 36.3], uk: [32, 41.2, 38.8, 60.2, 77.4] };
test('each tab\'s drop holds its icon, its count and its whole caption - «Мой cTrader» too - and stays in the bar', () => {
  for (const [lang, labels] of Object.entries(CAPTIONS)) for (const badge of [null, 2, 3]) {
    const bs = fitRig(labels, badge), e = 2.5, B = 32 - e;
    bs.forEach((b, i) => {
      const l = parseFloat(b.vars['--dl']), w = parseFloat(b.vars['--dw']), r = parseFloat(b.vars['--dr']), cx = l + w / 2;
      assert.ok(l >= e - .02 && l + w <= 384 - e + .02, lang + ': inside the bar');
      assert.ok(w >= 72 - .01, lang + ': never narrower than 72');
      assert.equal(r, B, 'a capsule, as round as the bar\'s ends');
      // «Налаштування» is wider than the bar's own end: held as far as the bar allows
      if (!(lang === 'uk' && i === 4)) for (const part of b.parts) {
        const q = part.getBoundingClientRect();
        for (const [x, y] of [[q.left, q.top], [q.right, q.top], [q.left, q.bottom], [q.right, q.bottom]]) {
          const dx = Math.abs(x - cx) - (w / 2 - r), dy = Math.abs(y - 32) - (B - r);
          const inside = (dx <= .01 && Math.abs(y - 32) <= B + .01) || (dy <= .01 && Math.abs(x - cx) <= w / 2 + .01) || Math.hypot(dx, dy) <= r + .01;
          assert.ok(inside, `${lang} tab ${i}: a corner (${x.toFixed(1)}, ${y.toFixed(1)}) out of the drop (${l.toFixed(1)}+${w.toFixed(1)})`);
        }
      }
      // what is drawn stays where the slot has it: the padding takes the box's shift
      const pl = parseFloat(b.vars['--dpl']), pr = parseFloat(b.vars['--dpr']);
      assert.ok(Math.abs(l + pl + (w - pl - pr) / 2 - b.c) < .02, lang + ': the content centre unmoved');
    });
    assert.ok(parseFloat(bs[3].vars['--dw']) >= labels[3] + 1, lang + ': «Мой cTrader» held whole');
  }
  // a row not fitted yet (the default end centre 345.6, captions at 10.5 px): the end drop moves in, never balloons
  for (const labels of Object.values(CAPTIONS)) {
    const bs = fitRig(labels.map(w => w * 10.5 / 10.12), 3, [38.4, 115.2, 192, 268.8, 345.6]), B = 29.5;
    for (const b of bs) {
      // what it needs about its own tab: never more (the old clamp loop grew an end drop to 130-300 px)
      const own = b.parts.reduce((a, part) => { const q = part.getBoundingClientRect();
        return [[q.left - .5, q.top - .5], [q.right + .5, q.top - .5], [q.left - .5, q.bottom + .5], [q.right + .5, q.bottom + .5]].reduce((a2, [x, y]) => {
          const dx = Math.abs(x - b.c), dy = Math.abs(y - 32); return Math.max(a2, dx - Math.sqrt(Math.max(0, B * B - dy * dy)) + B); }, a); }, 36);
      assert.ok(parseFloat(b.vars['--dw']) <= 2 * own + .02, `moved in, never widened: ${b.vars['--dw']} vs ${(2 * own).toFixed(2)}`);
    }
  }
});

test('the sub-tab drop and the dials scale every lens at its full strength, ours and theirs', () => {
  assert.match(html, /SB\.dmB = SB\.dms \? SB\.dms\.map\(lgDmFull\) : null;/);
  assert.match(sec('function lgScaleAll(){', '\n}\n'), /SB\.dmB = SB\.dms\.map\(d => typeof lgDmFull === "function" \? lgDmFull\(d\) : \+d\.getAttribute\("scale"\)\);/);
  const c = { LG_UI: { refract: 1.2 }, lgDmScale: d => (d._s * 2).toFixed(1) }; vm.createContext(c);
  vm.runInContext(sec('const lgoScale = ', '\n') + '\n' + sec('function lgDmFull(d){', '\n') + '\nthis.full = lgDmFull;', c);
  assert.equal(c.full({ _lgoB: 10, _lgoFix: false, getAttribute: () => '0' }), 12, 'theirs: its base, not what a resting drop left on it');
  assert.equal(c.full({ _s: 7, getAttribute: () => '0' }), 14, 'ours: its own numbers');
  assert.equal(c.full({ getAttribute: () => '5.5' }), 5.5);
});

test('the new glass is everyone\'s (2026-12-21, before the APK): on from the first frame, never taken off; the owner\'s tools stay the server\'s answer', () => {
  assert.match(html, /try\{localStorage\.removeItem\("xc_lgmk"\);document\.documentElement\.classList\.add\("lgnew"\)\}/, 'every device, before the first paint');
  const set = sec('function lgNewSet(on){', '\n}\n');
  assert.ok(!/classList\.(remove|toggle)\("lgnew"/.test(set), 'never taken off');
  assert.match(set, /lgRefresh\(\);/); assert.match(set, /S\._needRender = true;/);
  assert.match(sec('function ownerSet(on, profile){', '\n}\n'), /lgNewSet\(on\);/);
  assert.ok(!/lgnew|lgNewOn/.test(sec('function isOwnerHere(){', '\n')), 'the glass mark is a look, never the owner\'s right');
  assert.ok(html.indexOf('function lgNewSet(on){') < html.indexOf('var _xcOwner = null'), '(kept apart from the owner flag, which is never remembered)');
  assert.match(sec('async function ownerProbe(force){', '\n}\n'), /catch\(e\)\{ return isOwnerHere\(\); \}/, 'no answer changes nothing');
  assert.match(html, /setTimeout\(\(\) => ownerProbe\(\), 0\);/, 'probe alongside sign-in, before the first tap');
  const pm = sec('function lgPanelMap(w, h, rad, band, x0, y0, sw, sh){', '\n}\n');
  assert.match(pm, /const NEW = lgNewOn\(\), key = \(NEW \? "Po" : "P"\)/);
  assert.match(pm, /const val = NEW \? \(x, y\) => \{/);
  assert.match(sec('function lgPanelFilter(w, h, rad, band, scale){', '\n}\n'), /const id = \(NEW \? "lgPo" : "lgP"\)/);
});

test('the bar\'s plate bends at its rim, their pane, in their order, measured only when something changed', () => {
  const plate = sec('function lgxNavPlate(bar){', '\n}\n');
  assert.ok(plate.indexOf('if(sl._plate === key) return;') < plate.indexOf('bar.offsetWidth'), 'no read of the layout on a render that changes nothing');
  assert.match(plate, /lgoFilterId\(W, H, H \/ 2, LGO_PANE, \{ pad: 10 \}\)/, 'their pane, 10 px in (the slab reaches past the bar)');
  assert.match(plate, /const f = m \? m\[1\] \+ " " \+ url \+ " " \+ m\[2\]/, 'their order: the frost, the bend, the colour');
  assert.match(sec('function lgxNavApply(){', '\n}\n'), /lgxNavPlate\(bar\);/);
  // variant «Б» (the owner's choice): a plate as clear as their bar, the dials still on it
  assert.match(html, /\.bottomnav\.lgx-drop \.nav-surface\{\n  background:linear-gradient[^\n]*\n[^\n]*\n    color-mix\(in srgb,rgba\(255,255,255,calc\(\.58 \+ \.14 \* var\(--lgk,1\)\)\)/, 'light: our lines over a thin veil');
  assert.match(html, /color-mix\(in srgb,rgba\(72,72,76,calc\(\.58 \+ \.14 \* var\(--lgk,1\)\)\)/, 'dark: the grey of cTrader\'s «Quotes» bar over black');
  assert.match(html, /:root\.lgnew\[data-theme="dark"\]:not\(\[data-tone="aurora"\]\)\[data-glass="on"\]\{--lg-ring:[^}]*0 0 0 \.6px rgba\(255,255,255,calc\(\.17 \* var\(--lgln,1\)\)\)\}/, 'dark glass: an outline all the way round');
  const fl = sec('function lgoFilterId(w, h, r, o, opt){', '\n}\n');
  assert.match(fl, /const pad = st \? 0 : Math\.max\(0, Math\.round\(opt\.pad \|\| 0\)\);/);
  assert.match(fl, /if\(pad\) el\("feFlood", \{ "flood-color": "rgb\(128,128,0\)", result: res \+ "p" \}\);/, 'around the glass: «stay»');
  assert.match(fl, /x: st \? 0 : pad, y: st \? 0 : pad/);
});

test('our other rows take the tab bar\'s drop (the owner\'s); the sliders are ours again, the iPhone\'s (tests/iphone-switch.test.mjs)', () => {
  assert.match(sec('function lgxRowsOn(){', '\n'), /lgxSupported\(\) && lgNewOn\(\) && glassOn\(\);/);
  assert.match(sec('function subGlass(bar){', '\n}\n'), /if\(typeof lgxRowsOn === "function" && lgxRowsOn\(\)\)\{[\s\S]*lgxRow\(bar, "sub:"[\s\S]*return;\n  \}/, 'the sub-tabs: our capsule, their drop');
  assert.match(sec('function quickLens(root){', '\n}\n'), /if\(typeof lgxRowsOn === \"function\" && lgxRowsOn\(\)\)\{ box\.classList\.add\("mq-track"\); if\(feature === "lots"\) mqMarkLots\(\); lgxRow\(box, "mq:" \+ key\); return; \}/, 'every row of quick picks');
  const row = sec('function lgxRow(row, kind){', '\n}\n');
  assert.match(row, /g\(row, Object\.assign\(\{ type: "tabs" \}, lgxRowOpts\(row\)\)\)/);
  assert.match(row, /const prev = old && old\.host !== row \? old\.inst : null, from = prev && !prev\.dead \? lgxNavWhere\(prev\) : null;/, 'read before it goes');
  assert.match(row, /  lgxSkin\(lgxNavSure\(lgxNavCalm\(it\), true\), row\);\n  _lgxRows\.set\(kind, \{ host: row, inst: it \}\);\n  if\(from\) lgxNavFrom\(it, from\);/, 'the drop flies on from the screen before, and no refresh of the new row cuts its flight');
  assert.match(row, /if\(old && old\.host !== row\)\{ try\{ g\.remove\(old\.host\); \}catch\(e\)\{\}/, 'the old row\'s tabs leave with it');
  assert.match(sec('function lgxMark(row){', '\n}\n'), /b\.setAttribute\("aria-selected", String\(on\)\)/, 'our «on» read as their mark');
  assert.match(sec('function lgxRowOpts(row){', '\n}\n'), /const o = lgxNavOpts\(true\);\n  o\.drop\.grow = \+\(\.16 \* LG_UI\.depth\)\.toFixed\(3\); o\.drop\.wide = 1\.33;[^\n]*\n  if\(o\.bar === false \|\| \(row && row\.dataset && row\.dataset\.lgxBare\)\) return \{ bar: false, drop: o\.drop \};/, 'our dials, as on the bar');
  for (const css of [':root[data-glass="on"] .subtabs.lgx-row > .sub-glass{z-index:-1}', ':root[data-glass="on"] .subtabs.lgx-row > button{margin-block:4px;height:38px;min-height:0}',
    // the line is as tall as the box, nothing else in it: the count's frame cannot push «Позиции» under «Ордера»
    '\n:root[data-glass="on"] .subtabs.lgx-row > button{padding-block:0;border-bottom-width:0;line-height:38px}\n']) assert.ok(html.includes(css), css);
  assert.match(html, /^var _lgxRows = new Map\(\);/m, '(var: read before its line may run)');
});

test('the public dock uses the same optics in all three palettes and respects reduced transparency', () => {
  const dataset = {}, profile = { revision: 1, blur: .4, frost: 0, veil: .85, tint: .5 };
  const c = {
    LG_UI: { refract: 1, depth: 1, light: 1, line: 1 }, DISP: { on: true, drops: true, str: 50 },
    LGQ: { b: .31, k: 1 }, lgq: v => ({ b: v === 100 ? .1 : .31, k: 1 }),
    LG_LENS: false, CSS: { supports: () => true }, window: {}, document: { documentElement: { dataset } },
    lgNewOn: () => true, glassOn: () => true, ownerPreview: () => null
  };
  vm.createContext(c);
  vm.runInContext(sec('function lgxSupported(dock = false){', 'function lgxNavOpts(row = false){') +
    ['lgxNavOpts(row = false)', 'lgxLitAngle()', 'lgxRowOpts(row)'].map(n => sec('function ' + n + '{', '\n}\n') + '\n}\n').join(''), c);
  assert.equal(c.lgxNavOn(), true, 'ordinary session on the copy engine');
  assert.equal(c.lgxSupported(), false, 'unrelated glass controls keep their own availability');
  assert.equal(c.lgxRowOpts().bar, false, 'the dock does not activate preview rows');
  c.glassOn = key => key !== 'nav';
  assert.equal(c.lgxNavOn(), false, 'the device can opt out');
  c.glassOn = () => true;
  c.ownerPreview = () => profile;
  assert.equal(c.lgxNavOn(), true, 'copy engine');
  c.matchMedia = c.window.matchMedia = () => ({ matches: true });
  assert.equal(c.lgxNavOn(), false);
  c.matchMedia = c.window.matchMedia = () => ({ matches: false });
  for (const [theme, tone, rgb] of [['light', '', '255,255,255'], ['dark', '', '72,72,76'], ['dark', 'aurora', '52,62,104']]) {
    Object.assign(dataset, { theme, tone });
    c.ownerPreview = () => profile;
    const o = c.lgxNavOpts();
    c.ownerPreview = () => null;
    assert.deepEqual(c.lgxNavOpts(), o, 'same optics for all accounts');
    assert.equal(c.lgxNavOn(), true);
    c.ownerPreview = () => profile;
    assert.ok(o.tint.includes('rgba(' + rgb + ',0.5)'));
    assert.deepEqual([o.bezel, o.depth, o.gap, o.blur, o.light], [21, 24, 10, .4, 0]);
    assert.deepEqual([o.drop.frost, o.drop.veil, o.drop.grow, o.drop.rainbow, o.drop.light], [0, .85, .107, 1.1, 0]);
    assert.deepEqual([c.lgxRowOpts().drop.rainbow, c.lgxRowOpts().drop.grow, c.lgxRowOpts().drop.wide], [1.1, .16, 1.33], 'the other rows keep the library\'s own lift');
  }
  c.DISP.on = false;
  c.LGQ = c.lgq(100);
  assert.equal(c.lgxNavOpts().blur, 0);
  assert.equal(c.lgxRowOpts().drop.rainbow, 0);
  c.ownerPreview = () => null;
  assert.equal(c.lgxNavOpts().drop.veil, .85);
  assert.equal(c.lgxRowOpts().bar, false);
  c.CSS.supports = () => false;
  assert.equal(c.lgxNavOn(), false, 'fallback on unsupported devices');
});
