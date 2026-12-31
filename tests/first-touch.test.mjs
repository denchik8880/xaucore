// THE FIRST TOUCHES DO NOT LAG (user 2026-12-30, a film of the start: «когда заходим первые касания всегда с лагами работает»). A tab seen for the first time made the graphics card build ten programs and more, and
// neither the page nor the drop moved until they were there; the very first touch met the drop's own preparations. All of that is done behind the opening now, and nothing of it waits for the card in the page's thread.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const fn = name => cut(`function ${name}(`, '\n}\n') + '\n}\n';
const BOOT = cut('const bootFrame = ', '/* After a successful auth: identify the account');

// the page behind the opening: what is put on it, what is drawn, in which order
const opening = (o = {}) => {
  const W = { log: [], body: new Set(), html: '', wired: [], cards: [], warn: [], now: 0, pages: {} }, ui = { tab: 'positions', theme: 'dark', marketOpen: false, moreView: null, ...o.ui }, S = { ui };
  const page = t => () => { if (o.fail === t) throw new Error('page ' + t); assert.equal(ctx.S.ui.tab, t, 'a page is built as the open one'); return `[${t}]`; };
  const pg = k => W.pages[k] || (W.pages[k] = { box: { style: {}, children: [0, 1, 2, 3].map(() => ({ style: {} })) }, querySelector: s => (assert.equal(s, k === 'chart' ? '.chartbox' : '.wrap'), W.pages[k].box) });
  const mk = () => ({ setAttribute() {}, remove() { W.log.push('tabs gone'); }, set innerHTML(v) { W.html = v; }, get children() { return [...W.html.matchAll(/\[(\w+)\]/g)].map(m => pg(m[1])); } });
  const ctx = vm.createContext({ Object, Promise, Set, Map, S, XC: { _early: true }, LANG: 'ru', vpW: () => 412, console: { warn: (...a) => W.warn.push(a.map(String).join(' ')) }, performance: { now: () => W.now },
    document: { hidden: !!o.hidden, addEventListener: (n, f) => { W.log.push('waits for ' + n); if (o.hidden === 'then seen') setImmediate(() => { ctx.document.hidden = false; f(); }); }, createElement: mk, body: { classList: { add: c => W.body.add(c) } } }, setTimeout: (f, ms) => { const h = { on: true }; setTimeout(() => { if (h.on && (ms < 1500 || o.stuck || o.hidden === true)) f(); }, ms < 1500 ? 0 : 20); return h; }, clearTimeout: h => { h.on = false; },
    requestAnimationFrame: f => { if (!o.stuck) setImmediate(() => { W.log.push('frame'); W.now += o.pace || 16; if (o.each) o.each(W, ctx); f(); }); },
    app: () => ({ replaceChildren() { W.log.push('tabs'); }, set innerHTML(v) { W.log.push('page emptied' + v); } }), chart: { offset: 7, cross: null },
    screenChart: page('chart'), screenMarketsList: page('markets'), screenTrades: t => page(t)(), screenMore: page('more'), screenPrefs: page('prefs'),
    setupChartCanvas() { assert.equal(ctx.S.ui.tab, 'chart'); assert.ok(W.body.has('route-chart'), 'laid out as its own page'); ctx.chart.offset = 0; ctx.chart._plotH = 5; W.candles = true; if (o.fail === 'candles') throw new Error('candles'); },
    themeSwitchWire: () => W.wired.push('switch'), pageGlass: () => W.wired.push('glass'), glassOn: () => !o.flat, lgxSupported: () => true, lgxLoad: async () => { W.log.push('library'); },
    render() { if (o.bad) throw new Error('bad copy'); W.log.push('screen ' + ctx.S.ui.tab); }, _lgx: o.nolib ? null : { glass: { get: b => b } }, _lgxBar: null, Image: class { decode() { W.log.push('map ' + this.src); return o.nomap ? new Promise(() => {}) : Promise.reject(new Error('as it may')); } }, lgxGl: row => { assert.ok(!row); return W.cards[0]; } });
  const drop = name => ({ _try() { if (o.shy) return null; W.log.push('up ' + name); let n = 0; return { there: () => ++n > (o.late || 0), maps: () => ['data:' + name], stir: i => W.log.push('lens ' + i), end: () => W.log.push('down ' + name) }; } });
  W.cards = [{ ok: o.card === undefined ? true : o.card }]; if (!o.nobar) ctx._lgxBar = drop('bar');
  vm.runInContext(BOOT + '\nthis.go = bootDraw; this.kind = () => _tabsDrawn;', ctx); W.ctx = ctx; return W;
};

test('behind the opening: all the other tabs in one picture, then the first screen, then the bar\'s drop is tried and lies down again', async () => {
  const W = opening(); await W.ctx.go();
  assert.deepEqual(W.log, ['library', 'tabs', 'frame', 'screen positions', 'up bar', 'map data:bar', 'lens 0', 'frame', 'lens 1', 'frame', 'lens 2', 'frame', 'down bar']);
  assert.deepEqual([...W.html.matchAll(/\[(\w+)\]/g)].map(m => m[1]), ['chart', 'markets', 'orders', 'history', 'more', 'prefs'], 'the chart at the bottom: what lies under its solid canvas is not drawn');
  assert.equal((W.html.match(/position:absolute;left:0;top:0;width:100%;min-height:100vh/g) || []).length, 6, 'one upon another: the first screenful of each');
  assert.ok(W.candles); assert.deepEqual(W.wired, ['switch', 'glass']); assert.equal(W.ctx.S.ui.tab, 'positions'); assert.equal(W.ctx.XC._drawn, true); assert.equal(W.ctx.kind(), 'ru|dark|412');
  assert.deepEqual({ ...W.ctx.chart }, { offset: 7, cross: null }, 'how the chart is scrolled and scaled is not touched');
  assert.deepEqual(W.warn, []);
});

test('the page one is on is not drawn twice; an instrument and the calendar are other pages under their tabs', async () => {
  const seen = async ui => { const W = opening({ ui }); await W.ctx.go(); return [...W.html.matchAll(/\[(\w+)\]/g)].map(m => m[1]).join(' '); };
  // («Ордера» and «История» too, 2026-12-31: «как сразу зайти и выбрать вкладку оно пролагивает, допустим в ордера»)
  const three = 'positions orders history'; for (const t of three.split(' ')) assert.equal(await seen({ tab: t }), 'chart markets ' + three.split(' ').filter(x => x !== t).join(' ') + ' more prefs', t);
  assert.equal(await seen({ tab: 'chart' }), `markets ${three} more prefs`); assert.equal(await seen({ tab: 'prefs' }), `chart markets ${three} more`);
  assert.equal(await seen({ tab: 'markets' }), `chart ${three} more prefs`); assert.equal(await seen({ tab: 'markets', marketOpen: true }), `chart markets ${three} more prefs`);
  assert.equal(await seen({ tab: 'more' }), `chart markets ${three} prefs`); assert.equal(await seen({ tab: 'more', moreView: 'calendar' }), `chart markets ${three} more prefs`);
  assert.equal(await seen({ tab: 'deal' }), `chart markets ${three} more prefs`);
});

test('the list of the markets and the chart are drawn as they come in from the side, not only as they lie (2026-12-31)', async () => {
  const side = { transition: 'none', willChange: 'transform', transform: 'translate3d(13.37px,0,0)' }, plain = e => ({ ...e.style }); let W = opening(); await W.ctx.go(); assert.match(fn('navEnter'), /const kids = el\.classList\.contains\("chartbox"\) \? \[el\]\s*: \[\.\.\.el\.children\][\s\S]*k\.style\.willChange = "transform";[\s\S]*"translate3d\(" \+ x\.toFixed\(2\) \+ "px,0,0\)"/, 'as a page comes in');
  assert.deepEqual(W.pages.markets.box.children.map(plain), [side, side, {}, {}], 'the head and the first row; the rest of them as at rest'); assert.deepEqual(plain(W.pages.markets.box), {}); assert.deepEqual(plain(W.pages.chart.box), side); assert.ok(W.pages.chart.box.children.every(e => !e.style.transform)); assert.ok(13.37 % 1 && 13.37 * 3 % 1 && 13.37 * 3.5 % 1 && 13.37 * 4 % 1, 'off the pixels of any screen');
  assert.ok(['orders', 'history', 'more', 'prefs'].every(k => !W.pages[k] || W.pages[k].box.children.every(e => !e.style.transform))); assert.deepEqual(W.warn, []);
  for (const tab of ['chart', 'markets']) { W = opening({ ui: { tab } }); await W.ctx.go(); assert.ok(!W.pages[tab], 'the page one is on is not among them'); assert.deepEqual(W.warn, []); }
});

test('whatever goes wrong with it, the first screen comes', async () => {
  let W = opening({ fail: 'more' }); await W.ctx.go(); assert.ok(W.log.includes('screen positions')); assert.match(W.html, /\[chart\].*\[markets\].*\[prefs\]/); assert.equal(W.warn.length, 1); assert.equal(W.ctx.S.ui.tab, 'positions');
  W = opening({ fail: 'candles' }); await W.ctx.go(); assert.ok(W.log.includes('screen positions')); assert.equal(W.ctx.chart.offset, 7); assert.ok(!('_plotH' in W.ctx.chart));
  W = opening({ nolib: true }); await W.ctx.go(); assert.equal(W.log.at(-1), 'screen positions', 'no library: no drop to try');
  W = opening({ flat: true }); await W.ctx.go(); assert.ok(!W.log.includes('library')); assert.deepEqual(W.wired, ['switch'], 'the glass off'); assert.ok(W.log.includes('screen positions'));
  W = opening({ stuck: true }); await W.ctx.go(); assert.ok(W.log.includes('screen positions'), 'a browser that makes no frames is not waited for');
  // a copy that cannot be drawn: the page is left empty, and the server's word draws it
  W = opening({ bad: true }); await W.ctx.go(); assert.equal(W.log.at(-1), 'page emptied'); assert.ok(!W.ctx.XC._drawn);
  assert.match(cut('function bootMarket(go){', '\n}\n'), /if\(!XC\._kept \|\| !XC\._drawn\)\{ if\(XC\._drawn\) xcSafeRender\(\); else render\(\); \} XC\._kept = XC\._drawn = false; go\(\);/);
});

test('a page that still counts as hidden makes no frames: it is waited for, a second and a half at most', async () => {
  let W = opening({ hidden: 'then seen' }); await W.ctx.go(); assert.deepEqual(W.log.slice(0, 5), ['library', 'waits for visibilitychange', 'tabs', 'frame', 'screen positions']);
  W = opening({ hidden: true, stuck: true }); await W.ctx.go(); assert.ok(W.log.includes('screen positions'), 'and drawn all the same');
});

test('another copy came, or the session ended, while the tabs were drawn: they go, and nothing old is shown', async () => {
  for (const o of [{ each: (W, c) => { c.S = { ui: { tab: 'chart' } }; } }, { each: (W, c) => { c.XC._early = false; } }]) { const W = opening(o); await W.ctx.go(); assert.deepEqual(W.log, ['library', 'tabs', 'frame', 'tabs gone']); assert.ok(!W.ctx.XC._drawn); }
});

test('the drop is tried once its card is ready; a card that takes its time is not waited for longer than a quarter of a second', async () => {
  let W = opening({ card: null, pace: 100 }); await W.ctx.go(); let i = W.log.indexOf('screen positions'); assert.ok(W.log.slice(i).filter(x => x === 'frame').length <= 6); assert.ok(W.now < 800); assert.equal(W.log.at(-1), 'down bar', 'the lens is tried without it');
  W = opening({ card: null, pace: 50, each: W => { if (W.now >= 150) W.cards[0].ok = true; } }); await W.ctx.go(); i = W.log.indexOf('screen positions'); assert.deepEqual(W.log.slice(i, i + 4), ['screen positions', 'frame', 'frame', 'up bar']); assert.equal(W.log.at(-1), 'down bar');
  W = opening({ late: 3 }); await W.ctx.go(); assert.deepEqual(W.log.slice(W.log.indexOf('up bar')), ['up bar', 'map data:bar', 'frame', 'frame', 'frame', 'lens 0', 'frame', 'lens 1', 'frame', 'lens 2', 'frame', 'down bar'], 'a worker shows its picture a few frames later');
  // (the lens bends by pictures that come a moment after it: it is held until they are there, three tenths of a second at most)
  W = opening({ nomap: true }); await W.ctx.go(); assert.equal(W.log.at(-1), 'down bar'); W = opening({ shy: true }); await W.ctx.go(); assert.equal(W.log.at(-1), 'screen positions', 'nothing to try'); W = opening({ nobar: true }); await W.ctx.go(); assert.equal(W.log.at(-1), 'screen positions');
});

test('it all stands behind the opening, and only there; the drop\'s cards are asked for before anything else', () => {
  assert.match(cut('function xcEarly(){', '\n}\n'), /normalizeState\(\);\n    if\(document\.documentElement\.classList\.contains\("booting"\)\)\{ XC\._warmP = bootDraw\(\)\.catch\([^\n]*return; \}[^\n]*\n    render\(\); XC\._drawn = true;/);
  assert.match(cut('(function bootOpen(){', '})();'), /if\(XC\._warmP\) XC\._warmP\.then\(show, show\); else show\(\);/);
  const boot = cut('async function bootAfterAuth(){', 'async function xcAdoptServer'); assert.equal((boot.match(/if\(XC\._warmP\)\{ await XC\._warmP;/g) || []).length, 2, 'the market starts on the first screen');
  assert.ok(boot.indexOf('lgxCards();') < boot.indexOf('await xcDiskLoad()') && boot.indexOf('lgxCards();') > 0);
  for (const old of ['bootWarm', 'WARM_MS']) assert.ok(!html.includes(old), old);
});

// ---- the cards themselves
const gpu = (o = {}) => {
  const W = { log: [], timers: [], raf: [], said: [] }, mk = name => { const gl = { name, SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, LINK_STATUS: 4, isContextLost: () => !!gl.lost, getExtension: () => { W.log.push(name + ' ext'); return o.noext ? null : { COMPLETION_STATUS_KHR: 9 }; }, createProgram: () => { W.log.push(name + ' program'); return {}; }, createShader: () => { if (o.throws === name) throw new Error('no shader'); return {}; }, linkProgram() { W.log.push(name + ' link'); },
    fenceSync: () => { W.log.push(name + ' fence'); return {}; }, getSyncParameter: () => { W.log.push(name + ' asks the fence'); return gl.ready ? 3 : 0; }, getProgramParameter: (p, k) => { if (k === 9) return !!gl.ready; W.log.push(name + ' asks for the link'); return o.bad !== name; }, getProgramInfoLog: () => 'why', getAttachedShaders: () => [], getUniformLocation: (p, n) => n };
    return new Proxy(gl, { get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } }); };
  const c = vm.createContext({ Map, String, ...(o.worker ? {} : { document: {} }), setTimeout: (f, ms) => W.timers.push([f, ms]), requestAnimationFrame: f => W.raf.push(f) }); vm.runInContext(fn('cardGl') + '\nthis.make = cardGl;', c);
  W.make = (name, glsl) => { const gl = mk(name); W[name] = gl; return c.make({ width: 1, height: 1, getContext: () => gl }, glsl, ['A'], m => W.said.push([name, m.ok, m.why])); }; W.tick = () => { for (const [f] of W.timers.splice(0)) f(); for (const f of W.raf.splice(0)) f(); }; return W;
};

test('a program is asked after without waiting for the graphics process: the extension comes before it, or a fence stands in for it', () => {
  let W = gpu(); W.make('a', 'X'); assert.deepEqual(W.log, ['a ext', 'a program', 'a link'], 'taken after the program every question waited in the card\'s queue'); assert.equal(W.timers[0][1], 8, 'by the clock on the page: its frames are far apart behind the opening');
  W.tick(); W.tick(); assert.deepEqual(W.said, []); W.a.ready = true; W.tick(); assert.deepEqual(W.said, [['a', true, undefined]]);
  W = gpu({ noext: true }); W.make('a', 'X'); assert.deepEqual(W.log, ['a ext', 'a program', 'a link', 'a fence']); W.tick(); assert.deepEqual(W.log.slice(4), ['a asks the fence'], 'not the link itself, that would wait for it'); W.a.ready = true; W.tick(); assert.deepEqual(W.log.slice(5), ['a asks the fence', 'a asks for the link']); assert.equal(W.said[0][1], true);
  W = gpu({ worker: true }); W.make('a', 'X'); assert.equal(W.timers.length, 0, 'a worker by its frames'); W.a.ready = true; W.tick(); assert.deepEqual(W.said, [], 'and it is told once another one has come'); W.tick(); assert.equal(W.said[0][1], true);
});

test('the same program is not built twice at once; one that fails or goes does not hold up the next', () => {
  let W = gpu(); W.make('bar', 'DROP'); W.make('rows', 'DROP'); W.make('switch', 'PILL'); assert.deepEqual(W.log.filter(x => / program/.test(x)), ['bar program', 'switch program'], 'another program does not wait'); W.bar.ready = true; W.tick(); assert.deepEqual(W.log.filter(x => / program/.test(x)), ['bar program', 'switch program', 'rows program']); W.rows.ready = true; W.tick(); assert.deepEqual(W.said, [['bar', true, undefined], ['rows', true, undefined]]);
  W.make('again', 'DROP'); assert.ok(W.log.includes('again program'), 'the line is empty again');
  W = gpu({ bad: 'bar' }); W.make('bar', 'DROP'); W.make('rows', 'DROP'); W.bar.ready = true; W.tick(); W.rows.ready = true; W.tick(); assert.deepEqual(W.said.map(m => m.slice(0, 2)), [['bar', false], ['rows', true]]);
  W = gpu({ throws: 'bar' }); W.make('bar', 'DROP'); assert.match(W.said[0][2], /no shader/); W.make('rows', 'DROP'); W.rows.ready = true; W.tick(); assert.deepEqual(W.said.map(m => m.slice(0, 2)), [['bar', false], ['rows', true]]);
  W = gpu(); W.make('bar', 'DROP'); W.make('rows', 'DROP'); W.bar.lost = true; W.tick(); W.rows.ready = true; W.tick(); assert.deepEqual(W.said, [['rows', true, undefined]], 'a card taken away in the middle');
});

test('the drop\'s two cards come with the account, the others one by one in calm moments, and none under the finger that would use it', () => {
  const run = (nav, rows) => { const log = []; const c = vm.createContext({ lgxNavOn: () => nav, lgxRowsOn: () => rows, lgxGl: r => log.push(r ? 'rows' : 'bar'), lgxTab: () => log.push('figures') }); vm.runInContext(cut('function lgxCards(){', '\n') + '\nlgxCards();', c); return log.join(' '); };
  assert.equal(run(true, true), 'bar rows figures'); assert.equal(run(false, true), 'rows figures'); assert.equal(run(false, false), '');
  const log = [], c = vm.createContext({ calmDo: (k, f, ms) => { log.push([k, ms]); c.job = f; }, ctCards: n => { log.push('pill ' + n); return (c.pills = c.pills || []).push({ ok: null }), c.pills; }, mtCards: () => { log.push('melt'); return { ok: null }; } });
  vm.runInContext(cut('{ const jobs = [() => ctCards(1)[0]', '\nfunction lgxNavApply'), c); assert.deepEqual(log.splice(0), [['cards', 2600]]);
  assert.equal(c.job(), true); assert.equal(c.job(), true); assert.deepEqual(log.splice(0), ['pill 1'], 'the next one when this one is ready'); c.pills[0].ok = true; assert.equal(c.job(), true); c.pills[1].ok = false; assert.equal(c.job(), false); assert.deepEqual(log, ['pill 2', 'melt']);
  assert.match(fn('ctCardOn'), /const g = _ctCards\.find\(/); assert.match(fn('lqgCard'), /const c = _mtCard; if\(!c \|\| !c\.ok\)\{/); assert.equal(html.split('mtCards()').length, 2, 'made in one place'); assert.equal(html.split(/ctCards\([12]?\)/).length, 3);
});

test('a map of the glass is drawn in memory: read back from the graphics card the page waited for all that the card had to do', () => {
  const makers = html.match(/getContext\("2d"[^)]*\)[^\n]*createImageData/g); assert.ok(makers.length >= 9, String(makers.length)); const own = makers.filter(m => !/^getContext\("2d"\), img = out\./.test(m)); assert.ok(own.length >= makers.length - 1);
  for (const m of own) assert.match(m, /^getContext\("2d", \{ willReadFrequently: true \}\)/, m.slice(0, 90));
  for (const name of ['lgoMap', 'lgMap', 'lgMotionMap', 'lgPanelMap', 'lgxMap', 'lgxRim', 'lqRim', 'thLensMap', 'navLensMap', 'mtHole']) { const code = fn(name); assert.match(code, /toDataURL\(/, name); assert.match(code, /willReadFrequently: true/, name); }
});

test('the window with the account that grew out of the tab bar is gone, with all that opened and closed it', () => {
  for (const gone of ['navCard', 'NavCard', 'nav-card', 'navcard', 'nc-body', '--ncp', '--ncc']) assert.ok(!html.includes(gone), gone);
  const hands = fn('lgxNavBind'); assert.ok(!/pointer/.test(hands), 'a finger on the bar is the drop\'s alone, whichever way it goes');
});

/* THE FIRST «НОВЫЙ ОРДЕР» (2026-12-31: it came a tenth of a second later than the next ones). Two thirds of that was the press itself: squeezed a hair more one way than the other, the button was drawn anew at every size, with
   corners that are not round any more, and the graphics card had to make fifteen programs before the tap was heard. The rest was the window, laid out ahead but never drawn. */
test('a press moves the picture of the button: it is not drawn anew at every size', () => {
  const css = html.slice(0, html.indexOf('<div id="boot"')), rule = /\n(:root\[data-glass="on"\] \.pressing[^\n{]*,[^\n{]*)\{will-change:([^}]*)\}/.exec(css); assert.ok(rule, 'the rule'); assert.equal(rule[2], 'transform,translate,scale', 'however the button is moved: some by transform, some by the other two');
  // which of the pressed it is for: [its classes, is it a child of what is pressed]
  const L = rule[1].split(',').map(s => s.trim()), hit = (cls, parent) => L.some(s => { const m = /^:root\[data-glass="on"\] (\S+?)(?:>(\S+))?$/.exec(s); assert.ok(m, s); if (!!m[2] !== !!parent) return false;
    const is = (q, c) => (q.replace(/:not\(\.([\w-]+)\)/g, '').match(/\.[\w-]+/g) || []).every(k => c.includes(k.slice(1))) && [...q.matchAll(/:not\(\.([\w-]+)\)/g)].every(k => !c.includes(k[1])); return is(m[1], parent || cls) && (!m[2] || is(m[2], cls)); });
  assert.ok(hit(['fabnew', 'pressing'])); assert.ok(hit(['wl-logo', 'pressing', 'lg-parallax'])); assert.ok(hit(['mc-pill', 'pressing', 'lg-free']));
  assert.ok(!hit(['fabnew']), 'at rest it is drawn as sharp as ever'); assert.ok(!hit(['menu-item', 'pressing', 'lg-free', 'lg-quiet']), 'a row of a list hardly moves, and is being read');
  assert.ok(!hit(['cht', 'pressing', 'lg-free']), 'a half of the trade bar stays where it is'); assert.ok(hit(['lg-milk'], ['cht', 'pressing', 'lg-free']), 'its lit face is what moves'); assert.ok(!hit(['lg-milk'], ['fabnew', 'pressing']));
  // (it holds while the class does: put on with the finger, taken off when the button is at rest again)
  assert.match(cut('function glassCancel(b){', '\n}\n'), /b\.classList\.remove\(\.\.\.LG_TOUCH_CLASSES\);/); assert.match(html, /const LG_TOUCH_CLASSES = \["pressing", /);
});

// the page as the unseen window meets it
const ghost = (o = {}) => {
  const W = { log: [], frames: [], gone: 0 }, pane = { cls: [], classList: { toggle: (c, on) => { if (on) pane.cls.push(c); } } }, box = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, set innerHTML(v) { this.html = v; W.OT = ctx.ot(); }, querySelector: s => (assert.equal(s, '.sheet'), pane), remove() { W.gone++; } };
  const ctx = vm.createContext({ document: { createElement: t => (assert.equal(t, 'div'), box), body: { append: b => { assert.equal(b, box); W.log.push('on the page'); } } }, requestAnimationFrame: f => W.frames.push(f), lgLite: () => !!o.lite,
    otNew: () => ({ G: o.flat ? 0 : 1, fresh: true }), otMarkup: () => { if (o.bad) throw new Error('markup'); return '<div class="seg" id="otTypes"><button data-act="x" data-ottype="market" class="on">Рыночный</button></div><i data-id="7" id="otGo"></i>'; }, glassDrops: b => { assert.equal(b, box); W.log.push('drops'); }, lgPanel: (p, band, scale) => { assert.equal(p, pane); W.log.push('glass ' + band + ' ' + scale); } });
  vm.runInContext('let OT = "his own"; this.ot = () => OT;\n' + fn('otGhost') + 'this.go = otGhost;', ctx); W.box = box; W.pane = pane; W.go = () => ctx.go(); W.ot = () => ctx.ot(); return W;
};

test('the order\'s window is on the screen for one frame, unseen, as it comes up: its glass, its drops, its edges on the way', () => {
  const W = ghost(); W.go(); const { box } = W; assert.deepEqual(W.log, ['on the page', 'drops', 'glass 15 24'], 'as openSheet puts it up'); assert.match(cut('function openSheet(html, sheetCls, modalCls){', '\n}\n'), /glassDrops\(modalEl\);[\s\S]*pane\.classList\.toggle\("lg-lite",lite\);\s*lgPanel\(pane,15,24,/);
  assert.match(box.html, /^<div class="modal" style="[^"]*"><div class="sheet ot-sheet ot-g" style="[^"]*"><button class="iconbtn close" tabindex="-1">✕<\/button>/);
  const m = /class="modal" style="([^"]*)"/.exec(box.html)[1], op = +/opacity:([\d.]+)/.exec(m)[1]; assert.ok(op * 255 >= .5, 'less than half a step is not drawn at all'); assert.ok(op * 255 < 1, 'and this is one step of a colour at most'); assert.match(m, /pointer-events:none/);
  // half way up its .52 s: at the start it is under the edge of the screen and nothing of it would be drawn
  const at = -parseFloat(/class="sheet ot-sheet ot-g" style="animation-delay:(-[\d.]+)s"/.exec(box.html)[1]), dur = parseFloat(/\.modal \.sheet\{animation:shInG ([\d.]+)s/.exec(html)[1]); assert.ok(at > dur * .2 && at < dur * .9, at + ' of ' + dur);
  // nobody finds it: no names (the real one may open the next moment), no acts, not a window of the body's own; no finger, no reader
  assert.ok(!/ id=/.test(box.html) && !/data-act/.test(box.html)); assert.match(box.html, /<button data-ottype="market" class="on">Рыночный<\/button>/); assert.match(box.html, /data-id="7"/); assert.equal(box.className, undefined); assert.equal(box.inert, true); assert.equal(box.attrs['aria-hidden'], 'true');
  assert.match(html, /const _sheetFlag = \(\) => \{ const b = document\.body; if\(b\) b\.classList\.toggle\("has-sheet", !!document\.querySelector\("body > \.modal:/);
  // one frame, and it is gone
  assert.equal(W.frames.length, 1); W.frames.shift()(); assert.equal(W.gone, 0, 'the frame it is in'); assert.equal(W.frames.length, 1); W.frames.shift()(); assert.equal(W.gone, 1); assert.equal(W.frames.length, 0);
  assert.equal(W.OT.fresh, true, 'an empty order, not his'); assert.equal(W.ot(), 'his own', 'his is his again'); assert.deepEqual(W.pane.cls, []); const L = ghost({ lite: true }); L.go(); assert.deepEqual(L.pane.cls, ['lg-lite'], 'a weak phone wears the light glass here too');
});

test('no glass, no unseen window; and if it cannot be built the order he has open is still his', () => {
  let W = ghost({ flat: true }); W.go(); assert.deepEqual(W.log, []); assert.equal(W.frames.length, 0); assert.equal(W.ot(), 'his own');
  W = ghost({ bad: true }); assert.throws(() => W.go(), /markup/); assert.deepEqual(W.log, []); assert.equal(W.ot(), 'his own');
});

test('in calm moments the order\'s window comes first: laid out, its lens, then drawn - and only then the rest', () => {
  const log = [], jobs = [], el = () => ({ style: {}, setAttribute() {}, remove() {}, querySelectorAll: () => [], set innerHTML(v) { log.push(/ot-sheet/.test(v) ? 'order laid out' : /am-sheet/.test(v) ? 'menu laid out' : 'a tab'); }, firstChild: { offsetWidth: 396, offsetHeight: 826 } });
  const c = vm.createContext({ S: { ui: { tab: 'positions', theme: 'dark' } }, LANG: 'ru', vpW: () => 412, LG_LENS: true, glassOn: () => true, modalEl: null, OT: 'his own', otNew: () => ({ G: 1 }), otMarkup: () => '', appMenuMarkup: () => '', getComputedStyle: () => ({ borderTopLeftRadius: '28px' }), console, pageGlass() {}, lgGlass() {}, lgPrune() {},
    lgPanelFilter: (w, h) => log.push('lens ' + w + 'x' + h), otGhost: () => log.push('order drawn'), document: { body: { append() {} }, querySelector: () => null, createElement: el }, calmDo: (k, f, ms) => jobs.push([k, f, ms]), screenChart: () => '', screenTrades: () => '', screenMore: () => '', screenPrefs: () => '' });
  vm.runInContext('let _sheetWarm = "", _tabsDrawn = "ru|dark|412";\n' + fn('sheetWarm') + 'this.warm = sheetWarm;', c); c.warm(); assert.equal(jobs.length, 1); assert.equal(jobs[0][0], 'sheets');
  const each = []; for (let more = true; more;) { const n = log.length; more = jobs[0][1](); each.push(log.length - n); }
  assert.deepEqual(log, ['order laid out', 'lens 396x826', 'order drawn', 'menu laid out', 'lens 396x826']); assert.ok(each.every(n => n === 1), 'a piece a moment, the page free between them'); assert.equal(c.OT, 'his own');
  // again only when it would be another one: the language, the theme, the width
  c.warm(); assert.equal(jobs.length, 1); c.S.ui.theme = 'light'; c.warm(); assert.equal(jobs.length, 2);
});
