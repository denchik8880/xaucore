// THE ROW «ПОЗИЦИИ · ОРДЕРА · ИСТОРИЯ» IS NOT MADE ANEW WITH EVERY SCREEN (2026-12-31, the owner on the phone, a day after the first touches were made ready: «все равно как сразу зайти и выбрать вкладку оно пролагивает, допустим
// в ордера»). Its glass was two thirds of each such tap, in the middle of the drop's flight. It keeps its place now, only the chosen button's class moves; behind another tab it waits out of the page. And the history builds in
// the tap what is seen of it, the rest once the drop has landed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const fn = name => cut(`function ${name}(`, '\n}\n') + '\n}\n';

// as much of a page as it takes
class El {
  constructor(tag, cls = '', kids = [], attrs = {}) { this.tag = tag; this.cls = new Set(cls.split(' ').filter(Boolean)); this.attrs = attrs; this.dataset = {}; this.childNodes = []; this.parentNode = null; this.moves = 0; for (const k of kids) this.append(k);
    this.classList = { contains: c => this.cls.has(c), toggle: (c, on) => { this.moves++; if (on) this.cls.add(c); else this.cls.delete(c); } }; if (attrs['data-sub']) this.dataset.sub = attrs['data-sub']; }
  get children() { return this.childNodes; }
  get isConnected() { let e = this; while (e.parentNode) e = e.parentNode; return e.tag === 'page'; }
  get nextSibling() { const L = this.parentNode.childNodes; return L[L.indexOf(this) + 1] || null; }
  remove() { if (!this.parentNode) return; const L = this.parentNode.childNodes; L.splice(L.indexOf(this), 1); this.parentNode = null; this.left = (this.left || 0) + 1; }
  insertBefore(n, at) { for (const e of n.tag === 'fragment' ? [...n.childNodes] : [n]) { e.remove(); const L = this.childNodes; L.splice(at ? L.indexOf(at) : L.length, 0, e); e.parentNode = this; } }
  append(...ns) { for (const n of ns) this.insertBefore(n, null); }
  replaceWith(n) { this.parentNode.insertBefore(n, this); this.remove(); }
  querySelectorAll(s) { const m = /^(?::scope > )?([a-z]*)(?:\.([\w-]+))?$/.exec(s); assert.ok(m, s); const own = s.startsWith(':scope'), all = e => e.childNodes.flatMap(k => [k, ...(own ? [] : all(k))]); return all(this).filter(e => (!m[1] || e.tag === m[1]) && (!m[2] || e.cls.has(m[2]))); }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  get outerHTML() { const a = Object.entries(this.attrs).map(([k, v]) => ` ${k}="${v}"`).join(''); return `<${this.tag}${a} class="${[...this.cls].join(' ')}">${this.text || ''}${this.childNodes.map(k => k.outerHTML).join('')}</${this.tag}>`; }
}
const row = (on, counts = ['4', '0']) => new El('div', 'subtabs trtabs', ['positions', 'orders', 'history'].map((k, i) => { const b = new El('button', k === on ? 'on' : '', [], { 'data-sub': k }); b.text = k + (counts[i] || ''); return b; }));
const screen = (name, r) => { const f = new El('fragment'); f.append(new El('div', 'top ' + name)); if (r) f.append(r, new El('div', 'wrap ' + name), new El('button', 'fabnew ' + name)); else f.append(new El('div', 'wrap ' + name)); return f; };

// the page with its bar and a row with its glass on; go(): the next screen, as render lays it
const page = (o = {}) => {
  const app = new El('div', 'app'), root = new El('page', '', [app]), bar = new El('div', 'bottomnav'), W = { app, bar, marks: [], root }, data = { glass: 'on', lgoff: '', theme: 'dark', tone: '' };
  const ctx = vm.createContext({ app: () => app, document: { documentElement: { dataset: data }, createDocumentFragment: () => new El('fragment'), getElementById: id => (assert.equal(id, 'rowWaits'), W.box || null), createElement: t => { const e = new El(t); e.setAttribute = (k, v) => { e.attrs[k] = v; }; return e; }, body: { append: e => { assert.ok(!W.box, 'one is enough'); W.box = e; root.append(e); } } }, LANG: 'ru', _lgxRows: new Map(), lgxRowOpts: () => ({ dial: ctx.dial }), dial: 1, lgxMark: r => W.marks.push(r), JSON });
  vm.runInContext(cut('let _rowStay = null;', 'let _renderKey = "", _cvOffRaf = 0;') + '\nthis.lay = (tpl, keepBar) => { ' + cut('    const { row, twin } = rowStays(tpl.content)', '    keepBar._kept = true;') + ' return row; };\nthis.key = rowKey; this.waits = () => _rowStay;', ctx);
  const first = screen('positions', row('positions')); app.append(first, bar); W.row = app.querySelector('.subtabs'); W.row._rowKey = ctx.key(W.row); W.row._lgxKey = JSON.stringify({ dial: 1 }); W.inst = { dead: false, p: null, drop: { busy: false } }; ctx._lgxRows.set('sub:sub', { host: W.row, inst: W.inst });
  Object.assign(W, { ctx, data, go: (name, r) => ctx.lay({ content: screen(name, r) }, bar), see: () => app.childNodes.map(e => [...e.cls].join(' ')).join(' | '), on: () => W.row.childNodes.filter(b => b.cls.has('on')).map(b => b.dataset.sub).join() }); return W;
};

test('between its three pages the row does not leave the page for a moment: the new screen is laid round it, and only the chosen button\'s class moves', () => {
  const W = page(); W.row.left = 0; assert.equal(W.go('orders', row('orders')), W.row); assert.equal(W.see(), 'top orders | subtabs trtabs | wrap orders | fabnew orders | bottomnav'); assert.equal(W.app.querySelector('.subtabs'), W.row); assert.equal(W.row.left, 0, 'its drop flies on, its observers see nothing'); assert.equal(W.on(), 'orders');
  assert.deepEqual(W.row.childNodes.map(b => b.moves), [1, 1, 0], 'the button left and the one chosen'); assert.deepEqual(W.marks, [W.row], 'and the library is told'); assert.equal(W.row._stays, true);
  W.go('history', row('history')); W.go('positions', row('positions')); assert.equal(W.on(), 'positions'); assert.equal(W.row.left, 0); assert.equal(W.app.querySelectorAll('.subtabs').length, 1); assert.equal(W.app.childNodes.at(-1), W.bar);
  // the same page drawn again (a price, a position's figures): nothing at all of the row is touched
  for (const b of W.row.childNodes) b.moves = 0; W.go('positions', row('positions')); assert.deepEqual(W.row.childNodes.map(b => b.moves), [0, 0, 0]);
});

test('anything else about it, and it is another row, made anew as before', () => {
  const other = (what, f, r) => { const W = page(); f(W); const n = r || row('orders'); assert.equal(W.go('orders', n), null, what); assert.equal(W.app.querySelector('.subtabs'), n, what); assert.equal(W.row.isConnected, false, what); assert.ok(!n._stays, what); assert.equal(n._rowKey, W.ctx.key(row('orders', r ? ['5', '0'] : undefined)), 'and it may stay from now on'); };
  other('a count', () => {}, row('orders', ['5', '0'])); other('the language', W => { W.ctx.LANG = 'en'; }); other('the theme', W => { W.data.theme = 'light'; }); other('«Сияние»', W => { W.data.tone = 'aurora'; }); other('the glass', W => { W.data.glass = 'off'; }); other('a part of the glass', W => { W.data.lgoff = 'drops'; });
  other('a dial', W => { W.ctx.dial = 2; }); other('its glass is off', W => { W.ctx._lgxRows.clear(); }); other('its drop is gone', W => { W.inst.dead = true; });
  // the key is of the row as it is written: with its glass on it looks another
  const r = html.indexOf('if(row) row._rowKey = rowKey(row);'); assert.ok(r > 0 && r < html.indexOf('  bindScreen();\n', r), 'the first screen\'s too, before anything is put on it'); assert.ok(html.indexOf("app().innerHTML = html + navHtml;") < r);
});

test('behind another tab it waits at the foot of the page, unseen and of its own size, and comes back as it is', () => {
  const W = page(); assert.equal(W.go('more'), null); assert.equal(W.see(), 'top more | wrap more | bottomnav'); assert.equal(W.ctx.waits(), W.row); W.go('chart'); W.go('prefs'); assert.equal(W.ctx.waits(), W.row, 'and through others');
  // (out of the page it was nothing wide to the library: it drew the lens of its plate in to nothing, and not out again)
  assert.equal(W.row.parentNode, W.box); assert.ok(W.row.isConnected); assert.equal(W.box.parentNode, W.root); assert.equal(W.box.inert, true); assert.equal(W.box.attrs['aria-hidden'], 'true'); const css = /\n#rowWaits\{([^}]*)\}/.exec(html)[1]; for (const s of ['height:0', 'overflow:hidden', 'visibility:hidden', 'pointer-events:none', 'margin:0 auto']) assert.ok(css.split(';').includes(s), s); assert.ok(!/display:none|position|contain|transform/.test(css)); assert.equal(/max-width:(\d+)px/.exec(css)[1], /\nbody\{max-width:(\d+)px;margin:0 auto/.exec(html)[1], 'as wide as the page');
  assert.equal(W.go('orders', row('orders')), W.row); assert.equal(W.see(), 'top orders | subtabs trtabs | wrap orders | fabnew orders | bottomnav'); assert.equal(W.on(), 'orders'); assert.equal(W.ctx.waits(), null); assert.equal(W.box.childNodes.length, 0); W.go('more'); assert.equal(W.row.parentNode, W.box, 'again and again');
  // held, or its drop on the way: let go as before; so is one that is another by the time it is wanted
  for (const f of [i => { i.p = { i: 1 }; }, i => { i.drop.busy = true; }]) { const N = page(); f(N.inst); N.go('more'); assert.equal(N.ctx.waits(), null); assert.equal(N.row.parentNode, null); }
  { const N = page(); N.go('more'); N.ctx.LANG = 'uk'; const n = row('positions'); assert.equal(N.go('positions', n), null); assert.equal(N.app.querySelector('.subtabs'), n); assert.equal(N.ctx.waits(), null); assert.equal(N.box.childNodes.length, 0, 'the old one does not stay there'); }
  { const N = page(); N.go('more'); N.inst.dead = true; N.go('chart'); assert.equal(N.ctx.waits(), null); assert.equal(N.box.childNodes.length, 0); }
  // nobody takes its glass off meanwhile: that is done to rows that are out of the page
  assert.match(fn('lgxRow'), /if\(k !== kind && !v\.host\.isConnected\)\{/);
});

test('the row that stays is not dressed again; a new one is', () => {
  const log = [], c = vm.createContext({ glassOn: () => true, subTarget: () => { log.push('measured'); return null; } }); vm.runInContext(fn('subGlass') + 'this.dress = subGlass;', c); const kept = { _stays: true }; c.dress(kept); assert.deepEqual(log, []); assert.equal(kept._stays, false, 'for this once'); c.dress(kept); assert.deepEqual(log, ['measured'], 'asked by anybody else it is looked at as ever'); c.dress({}); assert.equal(log.length, 2);
});

test('the history: a screenful and a half in the tap - all of a tall screen -, and the rest once the drop has landed, or at the first scroll', () => {
  const first = h => vm.runInNewContext(cut('const HIST_FIRST = ', '\n') + '\nHIST_FIRST', h === undefined ? { Math } : { Math, screen: { height: h } }); assert.equal(first(), 24); assert.equal(first(906), 24); for (const h of [1080, 1440, 2160]) assert.ok(first(h) * 52 > h, h + ': no gap under it'); assert.ok(first(906) < 60);
  const make = () => { const W = { io: [], timers: [], scroll: [], rows: [] }, end = { isConnected: true, before: (...e) => W.rows.push(e.length), remove() { this.isConnected = false; } };
    const c = vm.createContext({ IntersectionObserver: class { constructor(f, o) { this.f = f; this.o = o; this.seen = []; W.io.push(this); } observe(e) { this.seen.push(e); } unobserve() {} disconnect() { this.off = true; } }, setTimeout: (f, ms) => { const h = { f, ms }; W.timers.push(h); return h; }, clearTimeout: h => { if (h) h.gone = true; },
      window: { scrollY: 0, addEventListener: (n, f, o) => { assert.equal(n, 'scroll'); assert.ok(o.passive); W.scroll.push(f); }, removeEventListener: (n, f) => { W.scroll = W.scroll.filter(g => g !== f); } }, B: () => ({ history: [] }), histShown: () => Array.from({ length: 200 }), dealRow: () => '', bindDeals() {}, document: { createElement: () => ({ childNodes: [1, 2, 3], set innerHTML(v) {} }) } });
    vm.runInContext('let _histN = 24; ' + cut('const HIST_FIRST = ', '\n') + '\nlet _histIO = null;\n' + fn('dealsMore') + 'this.go = () => dealsMore({ querySelector: () => this.end }); this.n = () => _histN;', c); c.end = end; W.c = c; W.end = end; return W; };
  let W = make(); W.c.go(); assert.equal(W.io.length, 1); assert.deepEqual(W.io[0].seen, [], 'not while the drop flies'); assert.ok(W.timers[0].ms >= 350 && W.timers[0].ms <= 600, 'a flight and a little'); W.timers[0].f(); assert.deepEqual(W.io[0].seen, [W.end]); assert.equal(W.scroll.length, 0);
  W.io[0].f([{ isIntersecting: true }]); assert.equal(W.rows.length, 1); assert.equal(W.c.n(), 74, 'fifty at a time');
  W = make(); W.c.go(); W.scroll[0](); assert.deepEqual(W.io[0].seen, [], 'the leap to the top of a new screen'); W.c.window.scrollY = 30; W.scroll[0](); assert.deepEqual(W.io[0].seen, [W.end], 'a hand that scrolls at once'); assert.ok(W.timers[0].gone); assert.equal(W.scroll.length, 0);
  // the screen has been drawn again, or left, before it came to that
  W = make(); W.c.go(); W.c.go(); assert.ok(W.io[0].off); W.timers[0].f(); assert.deepEqual(W.io[0].seen, []); W.timers[1].f(); assert.deepEqual(W.io[1].seen, [W.end]); W = make(); W.c.go(); W.end.isConnected = false; W.timers[0].f(); assert.deepEqual(W.io[0].seen, []);
});
