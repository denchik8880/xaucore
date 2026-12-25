// «Сложный рынок» (2026-12-17, owner: «супер сложный и умный режим чтобы путать людей … как обычное золото но сложное … может
// и на 1000 долларов … на другие валюты нельзя»; «на фейк золото новости не действуют, там действует фейк импульс»):
// gold's own setting. Off, the engine is the ordinary one; on, its waves are hidden, a level is answered four ways, a release
// does not move gold (EURUSD still follows the dollar), fake impulses come at moments of their own - and nothing of it is
// in the other instruments' engines. The strategy measurements behind its numbers are .devtools/cxagg.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const core = sec('const LS_LEGACY =', '/* =========================================================================\n   UI');

function engine(seedN = 1){
  let seed = (seedN * 2654435761) >>> 0;
  const math = Object.create(Math);
  math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const toasts = [];
  const ctx = { Math: math, console, window: {}, location: { hostname: 'localhost' }, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } } }, L: (m, ...a) => m.replace(/\{(\d+)\}/g, (_, n) => a[n]), toast: (...a) => toasts.push(a), ordTypeName: v => v,
    closeModal() {}, render() {}, xcPushState() {}, fetch() { throw new Error('no network'); } };
  vm.createContext(ctx);
  vm.runInContext(core + `
    save = () => {}; saveNow = () => {};
    globalThis.G = { init(){ S = DEFAULTS(); seedMarket(); S.market.forceOpen = true; S.simClock = Date.UTC(2026, 0, 5, 0, 0, 0); return S; },
      S: () => S, priceStep, applyPriceDerived, rolloverDay, advanceRegime, dayDurationMs, daySpeedNow, setComplexMarket, cxOn, regShown,
      startNews, stepNews, endNews, tradingLocked, levelAnswer, insTick };`, ctx);
  ctx.G.init();
  ctx.toasts = toasts;
  return ctx;
}
// game-days of ticks (14 game-s each, as normalTickFire keeps them): day ranges, impulses seen, waves seen
function run(c, days){
  const G = c.G, real = 14000 / G.daySpeedNow(), out = { ranges: [], imp: 0, waves: new Set(), bad: 0 };
  let d = 0, lastImp = false;
  while (d < days) {
    const S = G.S();
    S.simClock += 14000; G.priceStep(14); G.applyPriceDerived();
    S.day.elapsedMs += real; if (S.regime) S.regime.ageMs += real; G.advanceRegime();
    if (!Number.isFinite(S.price.mid) || !(S.price.mid > 0)) out.bad++;
    const imp = !!(S.price.burst && S.price.burst.imp); if (imp && !lastImp) out.imp++; lastImp = imp;
    if (S.price.cx) out.waves.add(S.price.cx.d);
    if (S.day.elapsedMs >= G.dayDurationMs()) { out.ranges.push((S.day.high - S.day.low) / S.price.mid); G.rolloverDay(); d++; }
  }
  return out;
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

test('off by default, and off it is the ordinary engine: no hidden state, the regime is shown', () => {
  const c = engine(3), S = c.G.S();
  assert.equal(S.market.complex, false);
  assert.equal(c.G.cxOn(), false);
  run(c, 2);
  assert.equal(S.price.cx, undefined, 'no complex state while it is off');
  assert.notEqual(c.G.regShown(), 'Скрыт');
});

test('on: gold moves as gold does - day ranges like the ordinary engine, fake impulses, hidden waves that change', () => {
  const a = engine(5), b = engine(5);
  b.G.setComplexMarket(true);
  const ra = run(a, 24), rb = run(b, 24);
  assert.equal(rb.bad, 0, 'the price stays a price');
  const k = median(rb.ranges) / median(ra.ranges);
  assert.ok(k > 0.75 && k < 1.35, `its day range is gold's (ratio ${k.toFixed(2)})`);
  assert.ok(rb.imp >= 3, `fake impulses come (${rb.imp} in 24 days)`);
  assert.ok(rb.waves.size >= 3, `the hidden wave changes (${rb.waves.size} waves)`);
  assert.equal(b.G.regShown(), 'Скрыт', 'the regime on screen is hidden');
  assert.ok(!b.toasts.some(t => /MARKET REGIME/.test(t[1])), 'no regime toast gives it away');
  // switching back: the ordinary engine, from where the price is
  const mid = b.G.S().price.mid;
  b.G.setComplexMarket(false);
  assert.equal(b.G.S().price.cx, undefined);
  assert.equal(b.G.S().price.mid, mid, 'no jump on a switch');
});

test('a release does not move gold on the complex market; EURUSD keeps the dollar\'s move', () => {
  const c = engine(7), G = c.G, S = G.S();
  G.setComplexMarket(true);
  G.startNews('CPI');
  assert.ok(S.news.active);
  const mid = S.price.mid;
  for (let i = 0; i < 60; i++) G.stepNews();
  assert.equal(S.price.mid, mid, 'gold did not hear it');
  assert.ok(Math.abs(S.news.ghost) > 0, 'the release still runs, as the dollar\'s move');
  // EURUSD is fed gold plus that move, and keeps it when the release ends
  S.ins = S.ins || {};
  S.ins.EURUSD = { gold: mid + S.news.ghost };
  const ghost = S.news.ghost;
  G.endNews();
  assert.ok(Math.abs(S.ins.EURUSD.gold - mid) < 1e-9, 'its gold reference drops the move, so it does not give it back');
  assert.equal(S.news.ghost, 0);
  assert.ok(ghost !== 0);
  // no lock for gold, the lock as before for EURUSD
  S.lock = { active: true, until: Date.now() + 60000 };
  S.ui.sym = 'XAUUSD'; assert.equal(G.tradingLocked(), false);
  S.ui.sym = 'EURUSD'; assert.equal(G.tradingLocked(), true);
  G.setComplexMarket(false);
  S.ui.sym = 'XAUUSD'; assert.equal(G.tradingLocked(), true, 'off, gold locks in a release as it always did');
});

test('a level is answered four ways about as often, or passed as if it were not there', () => {
  const c = engine(11), G = c.G, S = G.S();
  G.setComplexMarket(true);
  S.price.cx = {};
  const n = 8000, k = { skip: 0, back: 0, sweep: 0, broken: 0, sweepGo: 0 };
  for (let i = 0; i < n; i++) {
    S.price.swing = 0; S.price.lvRun = null; S.price.cx.trap = i % 2 ? 1 : -1;
    G.levelAnswer(4000, 1, 40, 0.01);
    const R = S.price.lvRun;
    if (!S.price.swing) k.skip++; else if (S.price.swing < 0) k.back++; else if (!R) k.broken++; else if (R.go) k.sweepGo++; else k.sweep++;
  }
  assert.ok(Math.abs(k.skip / n - 0.28) < 0.03, `passed ${k.skip / n}`);
  for (const w of ['back', 'sweep', 'broken', 'sweepGo']) assert.ok(Math.abs(k[w] / (n - k.skip) - 0.25) < 0.04, `${w} ${(k[w] / (n - k.skip)).toFixed(3)}`);
});

test('nothing of it is in the other instruments\' engines (EURUSD and Boom are not touched)', () => {
  for (const f of ['insStepTo', 'insFxMove', 'insSpikeMove', 'insFxSpread', 'insHold', 'insNewState']) {
    const src = sec(`function ${f}(`, '\n}');
    assert.ok(!/cxOn|\.cx\b|complex/.test(src), `${f} has no complex-market logic`);
  }
  // gold's step is where it lives, and every part of it is gated on the switch
  const ps = sec('function priceStep(dt){', '\nfunction normalMicroStep');
  assert.match(ps, /const RG = cxOn\(\) \? cxStep\(dt, dayStdev, sf\) : regimeCfg\(\);/);
  assert.match(sec('function cxStep(', '\n}\n'), /if\(was > 0 && P\.swing\) P\.swing \*= Math\.sqrt\(was \/ X\.tau\);/, 'a phase change rescales the leg in hand');
});

test('the switch is everyone\'s (2026-12-21, «это должны все иметь»): its row on every «Настройки», it moves at once, a mirror is refused', () => {
  const prefs = sec('function screenPrefs(){', '\n}\n');
  assert.ok(prefs.includes('${true ? row("cxset", pfIc("wave", "#bf5af2"), L("Сложный рынок"), `<span class="dv">${L(cxOn() ? "Вкл" : "Выкл")}</span>`) : ""}'),
    'Настройки → «Симулятор»: the row on every device');
  const sheet = sec('function cxSettingsSheet(){', '\n}\n');
  assert.ok(!/isOwnerHere|ownerProbe/.test(sheet), 'no owner check: anyone switches it');
  // it moves at once (2026-12-17 video: waiting for the server first, six taps did nothing for seconds)
  const a = sheet.indexOf('if(XC.follower)'), c = sheet.indexOf('setComplexMarket(!cxOn());');
  assert.ok(a > 0 && c > a, 'a mirror is refused, then it moves');
  assert.match(sec('async function ownerProbe(force){', '\n}\n'), /if\(_ownerQ\) return _ownerQ;/, 'one question to the server at a time');
  assert.match(sheet, /saveNow\(\); if\(typeof xcPushState === "function"\) xcPushState\(true\);/);
  // the owner flag comes only from the server: /api/owner, the lock card's answer, its own sign-in and sign-out
  const probe = sec('async function ownerProbe(force){', '\n}\n');
  assert.match(probe, /r = await xcApi\("GET", "\/api\/owner"\)/);
  assert.ok(probe.includes('if(typeof r?.isOwner === "boolean") ownerSet(r.isOwner, r.preview || null);'));
  assert.ok(probe.includes('if(epoch !== _ownerEpoch) return isOwnerHere()'));
  // never remembered on the device: the flag and what it allows. Since 2026-12-23 only the glass's figures are (xc_ownlook), so the
  // opening is drawn in the owner's look at once (xcEarly); they stand until the server's answer and no longer
  const own = sec('var _xcOwner = null', 'async function refreshLockCard');
  assert.deepEqual([...own.matchAll(/localStorage\.(\w+)\("(\w+)"(?:, ([^;]+?))?\);/g)].map(m => m.slice(1, 4).filter(Boolean).join(' ')), ['setItem xc_ownlook JSON.stringify(_xcPreview)', 'removeItem xc_ownlook'], 'the look alone');
  assert.equal((own.match(/localStorage/g) || []).length, 2); assert.match(html, /function isOwnerHere\(\)\{ return _xcOwner === true; \}/);
  assert.ok(!/_xcOwner = (?:true|look|JSON)/.test(html), 'the flag comes from ownerSet alone');
  assert.match(sec('async function bootAfterAuth(){', 'async function xcAdoptServer'), /\|\| _xcLook\)\)\{\n    await ownerReady;[\s\S]{0,200}if\(_xcLook && _xcOwner === null\)\{ _xcLook = false; _xcPreview = null;/, 'and the market opens only after the answer');
  const card = sec('async function refreshLockCard(){', '\n}\n') + sec('function lockCardDraw(card, info){', '\n}\n');
  for (const k of ['ownerSet(info.isOwner);', 'ownerSet(false);', 'ownerSet(!!auth?.isOwner, auth?.preview || null);']) assert.ok(card.includes(k), k);
  assert.match(html, /act\("cxset", \(\)=> cxSettingsSheet\(\)\);/);
  for (const k of ['Сложный рынок', 'Скрыт', 'Только для владельца']) assert.ok(new RegExp(`^"${k}":\\["[^"]+","[^"]+","[^"]+","[^"]+"\\],$`, 'm').test(html), k);
  assert.match(html, /complex: false,\s+\/\/ «Сложный рынок»/);
  assert.ok(!/OTC/.test(sheet), 'not called OTC');
});

test('gold reads «XAUUSD Hard» wherever its name is shown while the complex market runs - never EURUSD or Boom', () => {
  const c = engine(13), G = c.G;
  vm.runInContext(sec('function symShown(sym){', '\n') + '\nthis.symShown = symShown;', c);
  assert.equal(c.symShown('XAUUSD'), 'XAUUSD', 'off: as always');
  G.setComplexMarket(true);
  assert.equal(c.symShown('XAUUSD'), 'XAUUSD<span class="sym-hard">Hard</span>');
  assert.equal(c.symShown('EURUSD'), 'EURUSD');
  assert.equal(c.symShown('BOOM1000'), 'BOOM1000');
  // the markets list (and its live update), the instrument's screen, the chart's symbol, the positions tables
  for (const k of ['<span class="wl-sym" id="wlSym-${sym}">${symShown(sym)}${wlCountBadge(sym)}</span>',
    'const want = `${symShown(sym)}${wlCountBadge(sym)}`;', 'return appbar(symShown(curSym()), { back: true, caret: true, share: true })',
    'data-act="chartsym">${symShown(curSym())}<svg', 'const n = typeof symShown === "function" ? symShown(sym) : sym; return `<span class="ptbl-sym">', '">${n}</span></span>`']) assert.ok(html.includes(k), k);
  assert.match(html, /\.sym-hard\{display:inline-block;/);
});
