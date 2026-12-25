// «НАЗАД» SEVERAL TIMES IN A ROW (2026-12-25). Found by random tapping: a window was open over a page, the first Back closed
// the window and the second left the site - closed the app - with the page and the tab still to go back through. The browser's
// own Back passes over the steps a page makes without a touch (Chrome's rule against pages that will not let one go), and the
// page put its step back after each Back, when no finger was on it. The real code runs here over a model of that rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const plain = x => JSON.parse(JSON.stringify(x));

// the tab's list of steps. A page's own step (pushState) made with no touch since the last Back marks every step of the page as one to
// pass over; a touch takes the marks off. ui() is the browser's Back: the nearest step without a mark, or out of the page
function browser({ before = true, state = null, sa = false, keep = null } = {}) {
  const B = { list: keep ? keep.list : [...(before ? [{ out: true, state: null }] : []), { state, skip: false }], left: false, asks: 0, closed: [], open: [], late: [], act: false, on: {}, toasts: [] };
  B.at = keep ? keep.at : B.list.length - 1; let sticky = false;
  const own = () => B.list.filter(e => !e.out), fire = (type, e) => (B.on[type] || []).slice().forEach(f => f(e));
  const go = k => { const to = B.at + k; if (to < 0 || to >= B.list.length) return; B.late.push(() => { B.at = to; if (B.list[to].out) { B.left = true; return; } fire('popstate', { state: plain(B.list[to].state) }); }); };
  const history = { get state() { return B.list[B.at].state; }, get length() { return B.list.length; }, back: () => go(-1), go,
    replaceState(s) { B.list[B.at].state = plain(s); }, pushState(s) { if (!sticky) own().forEach(e => { e.skip = true; }); B.list.length = B.at + 1; B.list.push({ state: plain(s), skip: false }); B.at++; } };
  const run = () => { while (B.late.length) B.late.shift()(); };
  B.ui = () => { if (B.left) return 'left'; let k = B.at - 1; while (k >= 0 && B.list[k].skip) k--; sticky = false; if (k < 0) { B.left = true; return 'left'; } go(k - B.at); run(); return B.left ? 'left' : 'stays'; };
  B.touch = (f = () => {}) => { sticky = true; B.act = true; own().forEach(e => { e.skip = false; }); fire('pointerup', { isTrusted: true, type: 'pointerup' }); f(); fire('click', { isTrusted: true, type: 'click' }); B.act = false; run(); };
  B.slide = () => fire('pointercancel', { isTrusted: true });
  // what the page has open, the top one first; closing one by its own «‹» is a click of the page's, no finger's
  B.step = () => { if (!B.open.length) return false; B.closed.push(B.open.shift()); fire('click', { isTrusted: false, type: 'click' }); return true; };
  B.ctx = vm.createContext({ history, navigator: { userActivation: { get isActive() { return B.act; } } }, addEventListener: (t, f) => (B.on[t] = B.on[t] || []).push(f), setTimeout: () => 0, BACK_SA: sa, backStep: () => B.step(), exitAsk: () => { B.asks++; B.open.unshift('the question'); }, Number });
  B.start = src => { vm.runInContext(src, B.ctx); vm.runInContext('backInit()', B.ctx); run(); return B; };
  return B;
}
const SRC = cut('let _backOn = false', '\n// Escape: what lies on top goes') + '\n';
// the code of the live version before this change
const OLD = `let _backOn = false; function backArm(){ try{ history.pushState({ xcb: 1 }, ""); }catch(e){} }
  function backInit(){ if(_backOn) return; _backOn = true; try{ if(!(history.state && history.state.xcb === 1)){ history.replaceState({ xcb: 0 }, ""); backArm(); } }catch(e){ return; }
    addEventListener("popstate", e => { if(e.state && e.state.xcb === 1) return; if(backStep()){ backArm(); return; } if(BACK_SA) exitAsk(); else history.back(); }); }`;

test('Back, Back, Back with no touch between them: the window, the page, the tab, and only then out of the site', () => {
  const was = browser().start(OLD); was.touch(); was.open = ['window', 'page', 'tab']; assert.equal(was.ui(), 'stays'); assert.equal(was.ui(), 'left', 'the version before: the second one left'); assert.deepEqual(was.open, ['page', 'tab']);
  const b = browser().start(SRC); b.touch(); b.open = ['window', 'page', 'tab'];
  assert.deepEqual([b.ui(), b.ui(), b.ui()], ['stays', 'stays', 'stays']); assert.deepEqual(b.closed, ['window', 'page', 'tab']); assert.equal(b.ui(), 'left', 'nothing more to close: one Back leaves, as before');
  // a tab opened by a link has nothing before the site: Back at the root goes down to the step we came in on, and the next is the browser's own
  const n = browser({ before: false }).start(SRC); n.touch(); assert.equal(n.ui(), 'stays'); assert.equal(n.at, 0); assert.equal(n.ui(), 'left');
  // touched in between, there is no end to it; a finger that only scrolls is no touch
  const t = browser().start(SRC); t.touch(); for (let k = 0; k < 40; k++) { t.open = ['a', 'b']; assert.equal(t.ui(), 'stays'); t.slide(); assert.equal(t.ui(), 'stays'); t.touch(); } assert.equal(t.closed.length, 80); assert.equal(t.list.length, 8, 'the list of steps does not grow: ' + t.list.length);
});

test('the installed app: the question at the end; «Нет» goes on, «Да» leaves with the next Back', () => {
  const b = browser({ sa: true }).start(SRC); b.touch(); b.open = ['window', 'tab'];
  b.ui(); b.ui(); assert.equal(b.asks, 0); assert.equal(b.ui(), 'stays'); assert.equal(b.asks, 1); assert.equal(b.ui(), 'stays', 'Back closes the question'); assert.deepEqual(b.closed, ['window', 'tab', 'the question']);
  b.ui(); assert.equal(b.asks, 2); b.touch(() => b.open.shift()); assert.equal(vm.runInContext('_backAt', b.ctx), 6, '«Нет»: under the finger the steps are whole again');
  b.ui(); assert.equal(b.asks, 3); b.touch(() => { b.open.shift(); vm.runInContext('backOut(() => {})', b.ctx); }); assert.equal(b.list[b.at].state.xcb, 0, '«Да», and the window cannot close itself: back where we came in'); assert.equal(b.left, false); assert.equal(b.ui(), 'left');
  assert.match(cut('function exitAsk(){', '\n}\n'), /window\.close\(\); \}catch\(e\)\{\}\n    backOut\(\(\) => \{\}\);/);
});

test('a reload, a step forward, a page restored: the steps are the ones that are there', () => {
  const b = browser().start(SRC); b.touch(); b.open = ['window']; b.ui(); assert.equal(b.list[b.at].state.xcb, 5);
  const r = browser({ keep: b }).start(SRC); assert.equal(vm.runInContext('_backAt', r.ctx), 6); assert.equal(r.list.length, 8, 'not a second set of them');
  r.touch(); r.open = ['x']; r.ui(); const at = r.at; r.ctx.history.go(1); r.late.shift()(); assert.equal(r.at, at + 1); assert.equal(vm.runInContext('_backAt', r.ctx), 6); assert.deepEqual(r.closed, ['x'], 'forward closes nothing');
  // the step a tab of the version before was left on
  const o = browser({ keep: { list: [{ out: true, state: null }, { state: { xcb: 0 } }, { state: { xcb: 1 } }], at: 2 } }).start(SRC); assert.deepEqual(o.list.map(e => e.state && e.state.xcb), [null, 0, 1, 2, 3, 4, 5, 6]);
  // a first step with no name of its own gets one; no finger at all since the start: the steps may be passed over, nothing breaks
  const f = browser().start(SRC); assert.deepEqual(f.list.map(e => e.state && e.state.xcb), [null, 0, 1, 2, 3, 4, 5, 6]); assert.equal(f.ui(), 'left');
});

test('the ticket on its way out answers no field: typed into or not, nothing is thrown', () => {
  const src = cut('  const vi = $("otVol");', '  M.querySelectorAll("#otBody input")'), els = {}, $ = id => els[id] || (els[id] = { value: '1' });
  const c = vm.createContext({ $, OT: null, otSync() { c.synced = (c.synced || 0) + 1; }, numIn: v => +v, roundTo: v => v, validateLot: () => null, curSym: () => 'XAUUSD', fmt: v => String(v) }); vm.runInContext('(() => {' + src.replaceAll('OT.', 'OT.') + '})()', c);
  for (const id of ['otVol', 'otEnt', 'otLim', 'otRange', 'ot_tp1v', 'ot_tp1p', 'ot_tp2x', 'ot_slp']) assert.doesNotThrow(() => els[id].oninput(), id); assert.doesNotThrow(() => { els.otVol.onblur(); });
  c.OT = { tp1: {}, tp2: {}, sl: {} }; els.otVol.value = '0.35'; els.otVol.oninput(); els.ot_slp.value = '40'; els.ot_slp.oninput(); assert.equal(c.OT.volTxt, '0.35'); assert.deepEqual(plain(c.OT.sl), { mode: 'pips', pips: 40 });
});

test('pasted text and an odd address stay text; the app loads no foreign page inside ours (216, 222, 224)', () => {
  assert.match(html, /id="otVol"[^\n]*value="\$\{escHtml\(OT\.volTxt\)\}"/); const f = cut('function screenReset(msg, kind){', '\n}\n');
  assert.ok(!/\$\{_rs\.email/.test(f)); assert.equal((f.match(/\$\{escHtml\(_rs\.email/g) || []).length, 2);
  assert.match(fs.readFileSync(new URL('../android/app/src/main/java/pro/xaucore/app/LauncherActivity.java', import.meta.url), 'utf8'), /if \(!r\.isForMainFrame\(\)\) return !isOurs\(r\.getUrl\(\)\);/);
});
