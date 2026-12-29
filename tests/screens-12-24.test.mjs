// SCREENS, WORDS, LANGUAGES (2026-12-24, the audit's fifth group): the place in a list kept over «Назад», the sign-in that keeps what
// was typed, a message that does not swell over a page without glass, the drop's file asked for again, the site switch that tells its
// own answer, sentences that make sense in every language. Pieces of the page itself, run on small stand-ins of the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url), read = f => fs.readFileSync(new URL(f, root), 'utf8').replaceAll('\r\n', '\n');
const html = read('public/index.html');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, 'in the page: ' + a); return html.slice(i, j); };
const tick = async (n = 6) => { for (let i = 0; i < n; i++) await null; };
// a page small enough for one form or card: its buttons, fields and lines by id and by data-…
function dom() {
  const el = (tag, at, text) => { const a = {}; for (const m of at.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) a[m[1]] = m[2] ?? '';
    const e = { tag, a, id: a.id || '', value: a.value || '', textContent: text, hidden: 'hidden' in a, disabled: 'disabled' in a, style: {}, dataset: {}, on: {},
      classList: { add() {}, remove() {}, toggle() {}, contains: c => (a.class || '').split(' ').includes(c) }, addEventListener: (t, f) => { e.on[t] = f; }, focus() {}, click() { if (e.onclick) return e.onclick({ target: e }); } };
    for (const k in a) if (k.startsWith('data-')) e.dataset[k.slice(5)] = a[k]; return e; };
  const box = () => { let src = '', list = []; const b = { style: {}, get innerHTML() { return src; }, set innerHTML(v) { src = v; list = [...v.matchAll(/<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>([^<]*)/g)].map(m => el(m[1], m[2], m[3].trim())); },
    get all() { return list; }, remove() {}, querySelectorAll: q => list.filter(e => q[0] === '#' ? e.id === q.slice(1) : q[0] === '[' ? q.slice(1, -1).split('=')[0] in e.a : e.tag === q), querySelector: q => b.querySelectorAll(q)[0] || null }; return b; };
  return { box };
}
const I18N = () => { const c = vm.createContext({}); vm.runInContext(sec('const I18N = {', '\n};\n') + '\n};\nthis.t = I18N;', c); return c.t; };
const LANGS = ['ru', 'en', 'uk', 'fr', 'tr'], words = lang => (s, ...a) => { const t = words.t || (words.t = I18N()), e = lang === 'ru' ? null : t[s]; return (e ? e[LANGS.indexOf(lang) - 1] : String(s).replace(/~[\w-]+/, '')).replace(/\{(\d)\}/g, (x, i) => a[i] ?? ''); };

test('«Назад» comes back to the place in the list one left, the phone\'s own Back too; another page opens at its top', async () => {
  const code = sec('  const screenKey = t === "markets"', '  if(window.scrollY > 0){'), c = vm.createContext({ window: { scrollY: 0, scrollTo(x, y) { this.scrollY = y; } }, S: { ui: {} }, _renderKey: '', _scrollMem: {}, _scrollBack: false, queueMicrotask });
  vm.runInContext('function go(t){ ' + code + ' }', c);
  c.go('history'); c.window.scrollY = 700; c.go('history'); assert.equal(c.window.scrollY, 700, 'drawn again: where it is');
  c.go('deal'); assert.equal(c.window.scrollY, 0, 'a deal from its top');
  c._scrollBack = true; c.go('history'); await tick(); assert.equal(c.window.scrollY, 700, 'back in the list where it was left'); assert.equal(c._scrollBack, false, 'once');
  c.go('prefs'); c.go('history'); await tick(); assert.equal(c.window.scrollY, 0, 'opened from the bar: from its top');
  assert.match(sec('  act("back", ()=>{', '\n  });'), /_scrollBack = true;/);
  const h = { state: null, replaceState() {}, pushState() {} }, b = vm.createContext({ history: h, _backOn: false, backArm() {}, addEventListener() {} });
  vm.runInContext(sec('function backInit(){', '\n}\n') + '\n}\nbackInit();', b); assert.equal(h.scrollRestoration, 'manual', 'the browser does not put its own place over it');
});

test('Back on «Восстановление пароля» goes to the sign-in, with the e-mail typed there', () => {
  let clicked = 0; const c = vm.createContext({ _exitDlg: null, _navCard: null, _lqM: {}, _otMenu: null, _lotList: null, modalEl: null, _chartFull: false, S: null, XC: {}, document: { getElementById: id => id === 'rs-back' ? { click() { clicked++; } } : null, querySelector: () => null } });
  vm.runInContext(sec('function backStep(){', '\n}\n') + '\n}', c); assert.equal(c.backStep(), true); assert.equal(clicked, 1, 'it left the site before');
  const f = sec('function screenReset(msg, kind){', '\n}\n'); assert.match(f, /back\.onclick = \(\)=>\{[^\n]*_emTyped = m;[^\n]*_authMode = "login";/);
});

test('a wrong field in the sign-in form is said in place: nothing typed is lost; a refused password keeps the e-mail', async () => {
  const d = dom(), page = d.box(); let draws = 0, asked = 0, refuse = { status: 401, message: 'Неверный email или пароль' };
  const c = vm.createContext({ app: () => ({ get innerHTML() { return page.innerHTML; }, set innerHTML(v) { draws++; page.innerHTML = v; }, querySelectorAll: q => page.querySelectorAll(q) }), document: { getElementById: id => page.all.find(e => e.id === id) || null },
    L: s => s, escHtml: s => String(s), XC: { email: '' }, PROF_MAX: 30, _nmTyped: { first: '', last: '' }, authPlain() {}, glassDrops() {}, profClean: s => String(s).trim(), profWhy: () => 'Введите имя и фамилию', localStorage: { setItem() {} },
    xcApi: async () => { asked++; if (refuse) throw refuse; return { token: 't' }; }, xcSetSession() {}, bootAfterAuth: async () => {}, screenReset() {} });
  vm.runInContext('let _authMode = "login", _emTyped = "", _rs = {};\n' + sec('function authErrText(e){', '\n}\n') + '\n}\n' + sec('function screenAuth(msg, kind){', '\n}\n') + '\n}\nthis.typed = () => _emTyped; this.show = screenAuth;', c);
  c.show(); const id = x => page.all.find(e => e.id === x);
  id('au-email').value = 'player@'; id('au-pass').value = 'secret-1'; await id('au-go').click(); await tick();
  assert.equal(draws, 1, 'not drawn again'); assert.equal(id('au-pass').value, 'secret-1', 'the password stays in its field'); assert.equal(id('au-msg').textContent, 'Введите корректный email'); assert.equal(id('au-msg').hidden, false); assert.equal(asked, 0);
  id('au-email').value = 'player@example.invalid'; await id('au-go').click(); await tick(12);
  assert.equal(asked, 1); assert.equal(draws, 2); assert.equal(id('au-email').value, 'player@example.invalid', 'the e-mail is still there after a refusal');
  // Enter twice is one sign-in
  let let1; refuse = null; const wait = new Promise(r => { let1 = r; }); c.xcApi = async () => { asked++; await wait; return { token: 't' }; };
  id('au-pass').value = 'right'; const go = id('au-pass').on.keydown; go({ key: 'Enter' }); go({ key: 'Enter' }); await tick(); assert.equal(asked, 2, 'the second Enter does nothing'); let1(); await tick(20);
  assert.equal(c.typed(), '', 'signed in: the form keeps no e-mail for the next one');
});

test('a message of glass that outlives the glass fades flat; what was said of an account goes with it', () => {
  const jobs = [], mk = () => ({ className: '', style: { setProperty() {} }, classList: { add() {} }, appendChild() {}, remove() { this.gone = true; }, offsetWidth: 300, offsetHeight: 40 }), made = [];
  const w = { kids: [], appendChild(t) { this.kids.push(t); }, replaceChildren() { this.kids.length = 0; } }, root = { dataset: { glass: 'on' } }, melted = [];
  const c = vm.createContext({ document: { documentElement: root, getElementById: id => id === 'toasts' ? w : null, createElement: () => { const e = mk(); made.push(e); return e; } }, glassOn: () => true, _sim: null, remoteSaid() {}, remoteRefused() {}, lgGlass() {}, toastMat: (t, inn) => melted.push(inn),
    requestAnimationFrame() {}, setTimeout: (f, ms) => jobs.push([f, ms]), _lqM: {}, lqMenuClose() {}, otMenuClose() {}, closeLotList() {}, _navCard: null, modalEl: null });
  vm.runInContext(sec('function toast(kind, msg, done){', '\n}\n') + '\n}\n' + sec('function uiAllClose(){', '\n}\n') + '\n}', c);
  c.toast('', 'Сохраняем счёт перед выходом…'); root.dataset.glass = 'off'; jobs.shift()[0]();
  assert.deepEqual(melted, [], 'not melted as glass: it swelled over the edges as a black strip'); assert.equal(made[0].style.opacity, '0');
  root.dataset.glass = 'on'; jobs.length = 0; c.toast('', 'ещё'); jobs.shift()[0](); assert.deepEqual(melted, [false], 'with glass: as before');
  assert.equal(w.kids.length, 2); c.uiAllClose(); assert.equal(w.kids.length, 0, 'nothing of the account over the sign-in');
});

test('the drop\'s file that failed once is asked for again for everyone, and the open tab is marked meanwhile', async () => {
  const cls = new Set(), jobs = []; let ok = false, asked = [];
  const c = vm.createContext({ document: { documentElement: { classList: { add: k => cls.add(k), remove: k => cls.delete(k) } } }, console: { warn() {} }, navigator: { onLine: true }, glassOn: () => true, ownerPreview: () => null, lgxRestoreControls() { c.back = true; },
    setTimeout: (f, ms) => (jobs.push([f, ms]), jobs.length), clearTimeout() {}, imp: async u => { asked.push(u); if (!ok) throw new Error('404'); return { glass: 1 }; } });
  vm.runInContext('var _lgx = null, _lgxQ = null, _lgxTries = 0, _lgxRetry = 0, _lgxFail = false;\n' + sec('function lgxLoad(){', 'window.addEventListener("online"').replace('import("/vendor', 'imp("/vendor'), c);
  await c.lgxLoad(); assert.ok(cls.has('lgx-none')); assert.equal(jobs.length, 1, 'a player\'s page tries again, not the owner\'s alone');
  ok = true; await jobs.shift()[0](); await tick(); assert.equal(asked.length, 2); assert.match(asked[1], /\?retry=1$/); assert.ok(!cls.has('lgx-none')); assert.equal(c.back, true);
  assert.match(html, /\n:root\.lgx-none\[data-glass="on"\] \.bottomnav\.lgx-drop button\.on\{color:var\(--nav-on\)!important\}/); assert.match(html, /\n:root\.lgx-none\[data-glass="on"\] \.subtabs button\.on\{color:var\(--blue\)!important\}/);
});

test('the file that failed on the sign-in screen, where there is no glass, is asked for once the account is in; three times at most, and once at a time', async () => {
  const jobs = [], asked = []; let ok = false, glass = false;
  const c = vm.createContext({ document: { documentElement: { classList: { add() {}, remove() {} } } }, console: { warn() {} }, navigator: { onLine: true }, glassOn: () => glass, ownerPreview: () => null, lgxRestoreControls() { c.back = (c.back || 0) + 1; },
    setTimeout: (f, ms) => (jobs.push([f, ms]), jobs.length), clearTimeout() {}, imp: async u => { asked.push(u); if (!ok) throw new Error('reset'); return { glass: 1 }; } });
  vm.runInContext('var _lgx = null, _lgxQ = null, _lgxTries = 0, _lgxRetry = 0, _lgxFail = false;\n' + sec('function lgxLoad(){', 'window.addEventListener("online"').replace('import("/vendor', 'imp("/vendor'), c);
  await c.lgxLoad(); await c.lgxLoad(); assert.deepEqual([asked.length, jobs.length], [1, 0], 'no glass yet: nothing is asked for');
  glass = true; assert.equal(await c.lgxLoad(), null); await c.lgxLoad(); assert.equal(jobs.length, 1, 'signed in: the bar asks, once');
  await jobs.shift()[0](); await tick(); assert.equal(asked.length, 2); assert.equal(jobs.length, 1, 'still no answer'); await jobs.shift()[0](); await tick(); await jobs.shift()[0](); await tick(); await c.lgxLoad(); assert.deepEqual([asked.length, jobs.length], [4, 0], 'and then it is let be');
  // (the net is there again: once more, and it is worn at once)
  ok = true; c.lgxRetrySoon(true); await jobs.shift()[0](); await tick(); assert.equal(c.back, 1); assert.ok(await c.lgxLoad()); await c.lgxLoad(); assert.equal(jobs.length, 0, 'it is there: nobody asks');
});

test('the calm queue lets go of bars that are not on the page', () => {
  const c = vm.createContext({ performance: { now: () => 0 }, document: { addEventListener() {} }, setTimeout: () => 1, calmRun() {} });
  vm.runInContext('{' + sec('const CALMQ = {', 'function calmNow(){').replace('const CALMQ', 'globalThis.CALMQ') + '}\n' + sec('function calmDo(key, fn, wait){', '\n}\n') + '\n}', c);
  for (let i = 0; i < 60; i++) { const f = () => true; f._bar = () => ({ isConnected: i === 59 }); c.calmDo('drop' + i, f); }
  c.calmDo('warm', () => true); const keys = [...c.CALMQ.jobs.keys()];
  assert.ok(keys.length <= 14, 'sixty switches of a tab: ' + keys.length + ' kept'); assert.ok(keys.includes('drop59') && keys.includes('warm'), 'the living one and the page\'s own work stay');
});

test('the phone turned: the remembered pills go, the rows and an open window are laid again', () => {
  const calls = [], old = { parentElement: 'host', remove() { calls.push('gone'); } };
  const c = vm.createContext({ innerWidth: 780, _rzW: 360, _dropMem: { a: 1, b: 2 }, document: { querySelectorAll: () => [old] }, perBodies: h => calls.push('tiles ' + h), glassOn: () => true, app: () => 'app', modalEl: 'window', glassDrops: r => calls.push('pills ' + r) });
  vm.runInContext(sec('    if(Math.abs((_rzW || 0) - innerWidth) > 2){', '    const ids'), c);
  assert.deepEqual(calls, ['gone', 'tiles host', 'pills app', 'pills window']); assert.deepEqual(Object.keys(c._dropMem), []);
  calls.length = 0; vm.runInContext(sec('    if(Math.abs((_rzW || 0) - innerWidth) > 2){', '    const ids'), c); assert.deepEqual(calls, [], 'the keyboard\'s resize (the same width): nothing');
});

test('the site switch tells its own answer though the next question fails; the card stands at once on a redraw', async () => {
  const card = dom().box(), net = { 'GET /api/lock': async () => ({ configured: true, isOwner: true, locked: false }), 'POST /api/lock': async () => ({ ok: true }) }, said = [];
  const c = vm.createContext({ document: { getElementById: () => card }, L: s => s, toast: (k, m) => said.push(m), xcApi: (m, p) => net[m + ' ' + p](), ownerSet() {}, ownerProbe: async () => {}, _xcPreview: 1, ownerPreview: () => null, calDue: () => false, _ownerEpoch: 1, LANG: 'ru', confirm: () => false });
  vm.runInContext(sec('async function refreshLockCard(){', '\n/* '), c);
  await c.refreshLockCard(); assert.match(card.innerHTML, /ОТКРЫТ/); assert.match(card.innerHTML, /Закрытие сайта/, 'its heading is not «САЙТ ЗАКРЫТ» over an open site');
  net['GET /api/lock'] = async () => { throw Object.assign(new Error('Нет связи с сервером'), { status: 0 }); };
  await card.querySelectorAll('[data-lock]')[0].click(); await tick(12);
  assert.match(card.innerHTML, /ЗАКРЫТ</, 'closed: said'); assert.ok(card.querySelectorAll('[data-lock]').every(b => !b.disabled), 'and both buttons answer');
  card.innerHTML = ''; let answer; net['GET /api/lock'] = () => new Promise(r => { answer = r; }); c.refreshLockCard(); assert.match(card.innerHTML, /ЗАКРЫТ</, 'drawn before the request comes back'); answer({ configured: true, isOwner: true, locked: true }); await tick(12);
  net['DELETE /api/owner'] = async () => { throw new Error('Нет связи с сервером'); }; const e0 = c._ownerEpoch;
  await card.querySelector('#ownerLogout').click(); await tick(); assert.equal(c._ownerEpoch, e0, 'not signed out without the server'); assert.equal(said.at(-1), 'Нет связи с сервером');
});

test('«Всё время» in the ranking makes sense in every language: no «close 3 more deals all time»', () => {
  for (const lang of LANGS) {
    const L = words(lang), c = vm.createContext({ L, LP: (n, f) => String(L(f)).split('|')[n === 1 ? 0 : 1] || String(L(f)).split('|')[0], CR_IN: ['за неделю', 'за месяц', 'за всё время'], fmt: String, crPct: String, crTop: () => '' });
    vm.runInContext(sec('function crSay(m, per, f, left){', '\n}\n') + '\n}', c);
    const all = c.crSay({ place: 0 }, 2, 0, 3), week = c.crSay({ place: 0 }, 0, 0, 3), period = L('за всё время');
    assert.ok(all.includes('3') && !all.includes(period), lang + ': ' + all); assert.ok(week.includes(L('за неделю')), lang + ': the week is named: ' + week);
  }
  const how = sec('function openCrowdHow(){', '\n}\n'); assert.match(how, /per === 2 \? L\("Одна удачная сделка[^"]*Сейчас нужно \{0\}\.", need\)/);
  assert.equal(words('fr')('Все~instr'), 'Tous', 'instruments are masculine in French'); assert.equal(words('ru')('Все~instr'), 'Все');
});

test('one word for one thing in every language', () => {
  const T = I18N(), tr = Object.values(T).map(r => r[3]), fr = Object.values(T).map(r => r[2]), en = Object.values(T).map(r => r[0]), uk = Object.values(T).map(r => r[1]);
  assert.deepEqual(tr.filter(s => /parola/i.test(s)), [], 'the password is «şifre»'); assert.deepEqual(tr.filter(s => /marjı: ~/.test(s)), [], 'the margin is «teminat»'); assert.deepEqual(tr.filter(s => /\{0\}%/.test(s) && /faiz/.test(s)), [], '%{0}, as Turkish writes it');
  assert.deepEqual(fr.filter(s => /chaîne/.test(s) && !/régimes/.test(s)), [], 'the channel is «canal»'); assert.deepEqual(en.filter(s => /code letters|from the letter/.test(s)), [], 'an e-mail, not a letter'); assert.deepEqual(uk.filter(s => /лосс/i.test(s)), [], '«стоп-лос»');
  assert.ok(T['Дисперсия выключена: радуги не будет'], 'the window of the rainbow says so in the language on screen');
  const c = vm.createContext({ L: s => s, LG_LENS: true, glassOn: () => true, DISP: { on: false, str: 50 } }); vm.runInContext(sec('function dispChecks(){', '\n}\n') + '\n}', c);
  assert.match(c.dispChecks(), /Дисперсия выключена/); assert.ok(!/✓/.test(c.dispChecks()), 'it does not say «всё включено» with the rainbow off'); c.DISP.on = true; assert.match(c.dispChecks(), /✓/);
});

test('the watchlist\'s high and low: whole on a narrow phone, the wallet\'s banner by the market\'s own date', () => {
  const c = vm.createContext({ specOf: s => ({ digits: { XAUUSD: 2, EURUSD: 5, BOOM1000: 4 }[s] }) }); vm.runInContext(sec('const hlPx = ', '\n').replace('const hlPx', 'globalThis.hlPx'), c);
  assert.deepEqual([c.hlPx(15128.9486, 'BOOM1000'), c.hlPx(4430.38, 'XAUUSD'), c.hlPx(1.13829, 'EURUSD'), c.hlPx(998.1234, 'BOOM1000')], ['15128.95', '4430.38', '1.13829', '998.1234']);
  assert.match(html, /\n\.wl-stats>span\{flex:none\}/); assert.match(sec('function updateLive(', '\n}\n'), /fits\.push\(\[e\.closest\("\.wl-stats"\), 9\]\)/, 'the line shrinks as one');
  assert.match(html, /id="wIns">\$\{L\("Капитал ниже нуля[^`]*fmtYMD\(V\.ins\.t \|\| V\.ins\.ts\)/);
  assert.match(sec("  root.querySelectorAll('.wl-row[data-act=\"opensym\"]')", '\n'), /e\.key === "Enter" \|\| e\.key === " "/, 'a row opens from the keyboard');
});

test('the wallet\'s windows on a narrow phone, in the light theme: the cross is light, the sums whole, the words of the table unbroken', () => {
  assert.match(html, /\n\.sheet\.sheet-dark\{--ink:#f3ece0;--ink2:#c9bfa8;background:#1a1713/, 'dark in every theme: so is its writing light');
  const rows = [], c = vm.createContext({ innerWidth: 360, L: s => s, capInsolvent: () => false, capView: () => ({ av: 0 }), capNowC: () => 0, walletFmt: String, fmt: (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), openSheet: h => { rows.push([...h.matchAll(/data-wq="[^"]*">([^<]*)</g)].map(m => m[1])); throw 0; }, LANG: 'en', Intl });
  vm.runInContext(sec('const ACN_LOCALE', '\n') + '\n' + sec('function acnShort(v){', '\n}\n') + '\n}\n' + sec('function walletAmountModal(kind){', '\n}\n') + '\n}', c);
  const draw = () => { try { c.walletAmountModal('deposit'); } catch (e) { if (e !== 0) throw e; } return rows.at(-1); };
  assert.deepEqual(draw(), ['+1K', '+10K', '+100K', '+1M'], '«+1,000,000» stood cut: «+1,000,0…»'); c.innerWidth = 412; assert.deepEqual(draw(), ['+1,000', '+10,000', '+100,000', '+1,000,000']);
  assert.match(html, /\n\.tr-big b\{font-size:26px;flex:none;white-space:nowrap\}/, 'a return\'s «%» stays with its figure');
});

test('letters by mail: the setup names their key, and a closed site lets the Android app\'s opening go', async () => {
  for (const f of ['.env.example', 'README.md']) { const s = read(f); assert.match(s, /RESEND_API_KEY/, f); assert.match(s, /MAIL_FROM/, f); }
  const { MAINTENANCE_HTML: m } = await import('../api/_lib/maintenance.js'), els = {}; let ready = 0;
  const el = id => els[id] || (els[id] = { style: {}, setAttribute() {}, addEventListener() {}, focus() {} }), app = { ready() { ready++; } };
  const c = vm.createContext({ document: { getElementById: el, documentElement: {} }, localStorage: { getItem: () => 'uk' }, XCApp: app }); c.window = c;
  vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(m)[1], c); assert.equal(ready, 1); assert.equal(els.mh.textContent, 'Система тимчасово недоступна');
  delete c.XCApp; vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(m)[1], c);                  // (a browser: no such thing, no error)
});
