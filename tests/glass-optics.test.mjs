// Our glass with the optics of github.com/millkivey/liquid-glass (2026-12-18, owner: «вот такое должно быть у нас, один в
// один … переделать именно на нашем стекле переломление и дисперсию … кнопки и всё остальное оставить нашими … каплю нижнюю
// с видео такую же»). The bend must be theirs to the hundredth of a pixel; our buttons and capsules lay it with our own rim
// light; the sheets' edge strips carry it; the tab bar's drop is theirs, driven by our settings.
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

test('their map and filter: 128 is «stay», the shift scattered and melted, the rainbow along the rim, our rim light kept', () => {
  const map = sec('function lgoMap(kind, w, h, r, o, k){', '\n}\n');
  assert.match(map, /p\[ix\] = Math\.max\(0, Math\.min\(255, Math\.floor\(127\.5 \+ 127\.5 \* vx \/ max \+ lgoGrain\(i, j\)\)\)\);/);
  assert.match(map, /if\(kind === "turn"\)\{ if\(d < band\)\{ const f = lgoFade\(Math\.max\(0, d\), band\); vx = q\.y \* f; vy = -q\.x \* f; \} \}/, 'the turn map runs along the rim');
  assert.match(map, /p\[ix \+ 2\] = lgGlowAt\(d\);/, 'blue: our rim light\'s mask, exact');
  assert.match(sec('function lgoFilterId(w, h, r, o, opt){', '\n}\n'), /k = w \* h \* dpr \* dpr < 4e5 \? dpr : 1;/, 'their map density, exactly (nothing simplified)');
  assert.match(map, /const m = \{ url: cv\.toDataURL\(\), scale: 2 \* max \};/, 'feDisplacementMap\'s scale undoes the encoding');
  const fl = sec('function lgoFilterId(w, h, r, o, opt){', '\n}\n');
  for (const k of ['scale: (map.scale * str).toFixed(2)', 'scale: (-2 * rb).toFixed(2), result: "t0"', 'scale: (2 * rb).toFixed(2), result: "t2"',
    'el("feGaussianBlur", { stdDeviation: ".4 0" });', 'el("feGaussianBlur", { stdDeviation: "0 .4", result: "o" });', 'if(gl) lgGlowStage(fl, el, gl);'])
    assert.ok(fl.includes(k), k);
  assert.match(fl, /Math\.min\(1\.5, LG_UI\.refract\)/, '«Преломление» scales the bend');
  assert.match(sec('function lgoCss(p, opt){', '\n}\n'), /"blur\(" \+ p\.blur\.toFixed\(2\) \+ "px\) " : ""\) \+ "url\(#" \+ lgoFilterId/, 'their order: frost, bend, colour');
  assert.match(html, /MIT License, Copyright \(c\) 2026 millkivey; the licence is in\n   \/vendor\/liquid-glass\/LICENSE/);
});

test('our buttons and capsules lay their bend: a button\'s or a pane\'s, the clarity\'s frost, a press deeper and brighter', () => {
  const g = sec('function lgGlass(el, w, h, scale, blur, force, fixed, rad, rim, chroma){', '\n}\n');
  assert.match(g, /const pane = el\.matches\(LGO_PANE_SEL\) \|\| Math\.min\(w, h\) > 80/);
  assert.match(g, /o: pane \? LGO_PANE : LGO_BUTTON,/);
  assert.match(g, /str: clamp\(\(scale \|\| 22\) \/ 22, \.5, 1\.5\), blur: el\.classList\.contains\("toast"\) \? 20 : Math\.min\(8, LGQ\.b \* 3\.2\), sat: aur \? 1\.12 : 1\.5/);
  assert.match(g, /const glow = el\.classList\.contains\("pressing"\) \? 2 : 1;/);
  assert.match(g, /lgoRainBind\(el, p, dispWants\(el\) && w \* h <= 60000\);/, 'the rainbow in motion is «Дисперсия»\'s');
  // the owner's first («Деплой для владельца»): their branches only where lgNewOn(), the deployed ones after them for everyone else
  assert.ok(g.indexOf('  if(fixed && lgNewOn()){') > 0 && g.indexOf('  }else if(!fixed && lgNewOn()){') > g.indexOf('  if(fixed && lgNewOn()){'));
  assert.ok(g.indexOf('sc = Math.max(3, Math.round(md * .18') > g.indexOf('  }else if(!fixed && lgNewOn()){'), 'everyone else: the glass as it was');
  // the default clarity 85 frosts 1 px, as their glass; «Кристалл» none
  const lgq = new Function(sec('function lgq(v){', '\n') + '\nreturn lgq;')();
  vm.runInContext('var LG_DEFAULTS={clarity:85};', ctx);
  const frost = c => Math.min(8, lgq(c).b * 3.2);
  assert.ok(Math.abs(frost(85) - 1) < .02 && frost(100) < .06, `clarity 85 → ${frost(85)}, 100 → ${frost(100)}`);
  // the sheets' edge strips carry their pane's bend, at its own scale
  assert.match(sec('function lgPanelMap(w, h, rad, band, x0, y0, sw, sh){', '\n}\n'), /const T = lgoPane\(w, h\), MX = T\.max \|\| 1/);
  assert.match(sec('function lgPanelFilter(w, h, rad, band, scale){', '\n}\n'), /scale = \+\(2 \* \(lgoPane\(w, h\)\.max \|\| 1\)\)\.toFixed\(2\);/);
});

test('the tab bar\'s drop is theirs on our bar, and our settings drive it', () => {
  const on = sec('function lgxNavOn(){', '\n');
  assert.match(on, /LG_LENS && \(lgmkOn\(\) \|\| \(lgNewOn\(\) && glassOn\(\) && glassOn\("nav"\)\)\)/, 'the owner\'s (and the test\'s)');
  const c = { LG_UI: { refract: 1 }, LGQ: { b: .31 }, DISP: { on: true, drops: true, str: 50 } }; vm.createContext(c);
  vm.runInContext(sec('function lgxNavOpts(){', '\n}\n') + '\n}\nthis.f = lgxNavOpts;', c);
  assert.deepEqual(JSON.parse(JSON.stringify(c.f())), { blur: 0.99, depth: 24, drop: { rainbow: 1.1, depth: 9 } }, 'their numbers at our defaults');
  c.DISP.drops = false; c.LG_UI.refract = 1.5;
  assert.deepEqual(JSON.parse(JSON.stringify(c.f())), { blur: 0.99, depth: 36, drop: { rainbow: 0, depth: 13.5 } }, '«Капли вкладок» off, «Преломление» up');
  const apply = sec('function lgxNavApply(){', '\n}\n');
  assert.match(apply, /g\(bar, Object\.assign\(\{ type: "tabs" \}, o\)\)/);
  assert.match(apply, /if\(bar\._lgxKey !== key\)\{ bar\._lgxKey = key; try\{ it\.set\(o\); \}catch\(e\)\{\} \}/, 'a changed setting reaches the bar');
  assert.match(html, /function dispSave\(\)\{[^\n]*lgxNavApply\(\);/);
  assert.match(html, /  navLens\(NB\.clear\);\n  if\(typeof lgxNavApply === "function"\) lgxNavApply\(\);/, 'the clarity and «Преломление» too (lgRefresh)');
  // a kept bar between screens, so the drop flies instead of appearing
  assert.match(html, /\.replace\(\/\^<nav class="bottomnav lgx-nav\[\^"\]\*">\/, "<nav lgx>"\)\.replace\(\/ class="\(on\)\?"\/g, ""\)\.replace\(\/ aria-current="page"\/g, ""\)/);
  // the red «Позиции» in a loss, its drop too
  assert.match(html, /\.bottomnav\.lgx-nav\.pnl-loss\.on-pos\{--glass-accent:var\(--nav-loss\)\}/);
  assert.match(html, /\.bottomnav\.lgx-nav\{position:fixed!important;left:12px!important;right:12px!important;[^}]*width:auto!important;/, 'never wider than the screen');
});

test('our drops (the slider\'s knob, the quick pick\'s bubble) bend as their drop: the lip, the magnifier, the rim\'s rainbow', () => {
  const g = sec('function lgGlass(el, w, h, scale, blur, force, fixed, rad, rim, chroma){', '\n}\n');
  const fixed = g.slice(g.indexOf('  if(fixed && lgNewOn()){'), g.indexOf('  }else if(!fixed && lgNewOn()){'));
  assert.match(fixed, /o: LGO_DROP,/);
  assert.match(fixed, /rb = DISP\.on && DISP\.drops \? 1\.1 \* DISP\.str \/ 50 : 0/);
  assert.match(fixed, /stretch: !!el\._lgStretch/, 'a drop stretched by its motion carries its map');
  assert.match(sec('function lgoFilterId(w, h, r, o, opt){', '\n}\n'), /const st = !!opt\.stretch, W = st \? "100%" : w, H = st \? "100%" : h;/);
});

test('the sub-tab drop scales the lens it was given, theirs too (no NaN from our old lens\'s numbers)', () => {
  assert.match(html, /SB\.dmB = SB\.dms \? SB\.dms\.map\(d => d\._s != null \? \+lgDmScale\(d\) : \+d\.getAttribute\("scale"\)\) : null;/);
});

test('the new glass is the owner\'s: a mark the server\'s answer sets, kept for the first frame; everyone else keeps the glass as it was', () => {
  assert.match(html, /if\(localStorage\.getItem\("xc_lgnew"\)==="1"\)document\.documentElement\.classList\.add\("lgnew"\)/);
  const set = sec('function lgNewSet(on){', '\n}\n');
  assert.match(set, /localStorage\.setItem\("xc_lgnew", "1"\); else localStorage\.removeItem\("xc_lgnew"\);/);
  assert.match(set, /lgRefresh\(\);/); assert.match(set, /S\._needRender = true;/);
  assert.match(sec('function ownerSet(on){', '\n}\n'), /lgNewSet\(on\);/);
  assert.match(sec('async function ownerProbe(force){', '\n}\n'), /catch\(e\)\{ return isOwnerHere\(\); \}/, 'no answer changes nothing');
  assert.match(html, /setTimeout\(\(\) => \{ try\{ ownerProbe\(true\); \}catch\(e\)\{\} \}, 2500\);/, 'asked once after the start');
  const pm = sec('function lgPanelMap(w, h, rad, band, x0, y0, sw, sh){', '\n}\n');
  assert.match(pm, /const NEW = lgNewOn\(\), key = \(NEW \? "Po" : "P"\)/);
  assert.match(pm, /const val = NEW \? \(x, y\) => \{/);
  assert.match(sec('function lgPanelFilter(w, h, rad, band, scale){', '\n}\n'), /const id = \(NEW \? "lgPo" : "lgP"\)/);
});
