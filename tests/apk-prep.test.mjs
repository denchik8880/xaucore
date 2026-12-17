// The site side of the next Android APK (2026-12-15, «пока без апк, но всё равно всё подготовьте к нему»): the
// manifest and the page describe all three instruments and offer no SVG icon a builder could pick, the system back
// closes the account card, the installed Android app (the TWA pro.xaucore.app) counts as installed even if
// display-mode says otherwise, a link out (Telegram) opens once and never sends the app off its own site, and Chrome's
// own installable-app flag sits beside the Apple ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const html = read('../public/index.html');
const manifest = JSON.parse(read('../public/manifest.webmanifest'));
const upto = (start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Source section exists: ${start}`);
  return html.slice(a, b + end.length);
};
const count = (s, sub) => s.split(sub).length - 1;

test('(a) the manifest names gold, EURUSD and Boom 1000 and lists only PNG icons that exist', () => {
  const d = manifest.description;
  for(const w of ['DEMO', 'gold (XAUUSD)', 'EURUSD', 'Boom 1000', 'No real quotes, brokers or accounts.']) assert.ok(d.includes(w), `description names ${w}: ${d}`);
  assert.ok(manifest.icons.length >= 3);
  for(const i of manifest.icons){
    assert.ok(!i.src.startsWith('data:'), 'no inline (data:) icon a builder could choose');
    assert.equal(i.type, 'image/png');
    assert.ok(fs.existsSync(new URL('../public' + i.src, import.meta.url)), `${i.src} exists`);
  }
  assert.deepEqual(manifest.icons.map(i => i.purpose).sort(), ['any', 'any', 'maskable']);
  // what the TWA was built against stays put
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#0b0d12');
});

test('(a) the page\'s description is the manifest\'s, after the name', () => {
  const m = html.match(/<meta name="description" content="([^"]*)">/);
  assert.ok(m, 'meta description exists');
  assert.equal(count(html, '<meta name="description"'), 1);
  const d = manifest.description;
  assert.equal(m[1], 'XAUCORE — ' + d[0].toLowerCase() + d.slice(1));
});

test('(e) Chrome\'s installable-app flag stands once, beside the Apple ones', () => {
  const tag = '<meta name="mobile-web-app-capable" content="yes">';
  assert.equal(count(html, tag), 1);
  const head = html.slice(0, html.indexOf('<style>'));
  assert.ok(head.includes(tag + '\n<meta name="apple-mobile-web-app-capable" content="yes">'), 'right before the apple- one, in the head');
});

// ---- (b) the system back closes the account card, right after the exit question
function backCtx(state){
  const calls = [];
  const ctx = {
    calls,
    _exitDlg: state.exitDlg || null, exitClose: () => calls.push('exitClose'),
    _navCard: state.navCard || null, closeNavCard: (...a) => calls.push(['closeNavCard', ...a]),
    _lqM: state.lqM || {}, lqMenuClose: k => calls.push('lqMenuClose:' + k),
    _otMenu: null, otMenuClose: () => calls.push('otMenuClose'),
    _lotList: null, closeLotList: () => calls.push('closeLotList'),
    modalEl: state.modal || null, closeModal: () => calls.push('closeModal'),
    _chartFull: false, chartStopFling(){}, render(){},
    document: { getElementById: () => null, querySelector: () => null },
    S: { ui: { tab: 'markets' } }, XC: { booted: true }, nav: t => calls.push('nav:' + t),
  };
  vm.createContext(ctx);
  vm.runInContext(upto('function backStep(){', '\n}') + '\nthis.backStep = backStep;', ctx);
  return ctx;
}

test('(b) back closes the nav card first and touches nothing else', () => {
  const c = backCtx({ navCard: { card: {} }, lqM: { x: 1 }, modal: {} });
  assert.equal(c.backStep(), true);
  assert.deepEqual(c.calls, [['closeNavCard']], 'closed without the "outside" flag, nothing else touched');
});

test('(b) the exit question still comes first, and nothing open means the root', () => {
  const c = backCtx({ exitDlg: {}, navCard: { card: {} } });
  assert.equal(c.backStep(), true);
  assert.deepEqual(c.calls, ['exitClose']);
  const r = backCtx({});
  assert.equal(r.backStep(), false);
  assert.deepEqual(r.calls, []);
});

test('(b) the nav card\'s state is the one openNavCard / closeNavCard keep', () => {
  assert.ok(html.includes('\nlet _navCard = null;\n'));
  assert.ok(html.includes('\nfunction closeNavCard(outside){\n  const C = _navCard; if(!C) return;\n  _navCard = null;'));
});

// ---- (c) the Android app counts as installed
// (XC_APP: the Android app's own shell, 2026-12-17 - not in these browser and TWA cases)
const twaSrc = () => 'const XC_APP = false;\n' + upto('const BACK_TWA = (() => {', '\n})();') + '\n' + upto('const BACK_SA = ', '\n');
function twa({ referrer = '', search = '', store = {}, storageThrows = false, standalone = false } = {}){
  const sessionStorage = {
    getItem: k => { if(storageThrows) throw new Error('blocked'); return k in store ? store[k] : null; },
    setItem: (k, v) => { if(storageThrows) throw new Error('blocked'); store[k] = String(v); },
  };
  const ctx = {
    document: { referrer }, location: { search }, sessionStorage, navigator: {},
    window: { matchMedia: () => ({ matches: standalone }) }, matchMedia: () => ({ matches: standalone }),
  };
  vm.createContext(ctx);
  vm.runInContext(twaSrc() + '\nthis.out = { BACK_TWA, BACK_SA };', ctx);
  return { ...ctx.out, store };
}

test('(c) opened by the app: Chrome\'s android-app:// referrer, remembered for a reload', () => {
  const first = twa({ referrer: 'android-app://pro.xaucore.app/' });
  assert.equal(first.BACK_TWA, true);
  assert.equal(first.BACK_SA, true);
  assert.equal(first.store.xc_twa, '1');
  const reload = twa({ referrer: '', store: first.store });        // a reload has no referrer any more
  assert.equal(reload.BACK_TWA, true);
  assert.equal(reload.BACK_SA, true);
  assert.equal(twa({ referrer: 'android-app://pro.xaucore.app' }).BACK_TWA, true);
});

test('(c) the app\'s own start URL (/?src=twa) says so too', () => {
  assert.equal(twa({ search: '?src=twa' }).BACK_SA, true);
  assert.equal(twa({ search: '?boot=paused&src=twa' }).BACK_TWA, true);
  assert.equal(twa({ search: '?src=twa&boot=paused' }).BACK_TWA, true);
  assert.equal(twa({ search: '?src=twa2' }).BACK_TWA, false);
  assert.equal(twa({ search: '?xsrc=twa' }).BACK_TWA, false);
});

test('(c) a browser tab, another app or a look-alike package stays a web page', () => {
  assert.deepEqual([twa().BACK_TWA, twa().BACK_SA], [false, false]);
  for(const referrer of ['https://www.xaucore.pro/', 'https://t.me/', 'android-app://com.android.chrome/',
    'android-app://pro.xaucore.app.evil/', 'android-app://pro.xaucore.apps/', 'https://x.test/?android-app://pro.xaucore.app/']){
    const r = twa({ referrer });
    assert.equal(r.BACK_TWA, false, referrer);
    assert.equal(r.store.xc_twa, undefined, 'nothing remembered for ' + referrer);
  }
  assert.equal(twa({ standalone: true }).BACK_SA, true, 'an installed PWA still counts');
});

test('(c) blocked storage does not hide the app (only the reload memory is lost)', () => {
  assert.equal(twa({ referrer: 'android-app://pro.xaucore.app/', storageThrows: true }).BACK_TWA, true);
  assert.equal(twa({ search: '?src=twa', storageThrows: true }).BACK_SA, true);
  assert.equal(twa({ storageThrows: true }).BACK_TWA, false);
});

test('(c) the gate decides on the path alone, so /?src=twa is "/" to it', () => {
  const mw = read('../middleware.js');
  assert.ok(mw.includes('const { pathname } = new URL(request.url);'));
  assert.ok(mw.includes('gateDecision({\n      pathname,\n'));
  assert.equal(new URL('https://www.xaucore.pro/?src=twa').pathname, '/');
});

// ---- (d) a link out opens once
function out(openImpl){
  const ctx = { opened: [], location: { href: 'https://www.xaucore.pro/' }, navigator: { userAgent: 'Mozilla/5.0 Chrome/131' } };
  ctx.window = { open: (...a) => { ctx.opened.push(a); return openImpl(); } };
  vm.createContext(ctx);
  // (openOut asks the Android app first, 2026-12-17: in a browser there is none)
  vm.runInContext(upto('function xcApp(fn, ...a){', '\n}') + '\n' + upto('function openOut(url){', '\n}') + '\nthis.openOut = openOut;', ctx);
  return ctx;
}

test('(d) opened beside the app: this page stays, the new one cannot reach back', () => {
  const w = { opener: 'the app' };
  const c = out(() => w);
  c.openOut('https://t.me/someone');
  assert.equal(c.opened.length, 1);
  assert.deepEqual([...c.opened[0]], ['https://t.me/someone', '_blank'], 'no "noopener" (it makes open() return null)');
  assert.equal(w.opener, null);
  assert.equal(c.location.href, 'https://www.xaucore.pro/', 'the app page did not navigate');
});

test('(d) a blocked popup (or a throwing open) falls back to this page, once', () => {
  const blocked = out(() => null);
  blocked.openOut('https://t.me/someone');
  assert.equal(blocked.location.href, 'https://t.me/someone');
  const throws = out(() => { throw new Error('no windows here'); });
  throws.openOut('https://t.me/someone');
  assert.equal(throws.location.href, 'https://t.me/someone');
});

test('(d) both Telegram links go through it, and no noopener-then-navigate pair is left', () => {
  assert.equal(count(html, 'window.open('), 1, 'window.open lives in openOut only');
  assert.ok(!/window\.open\([^)]*noopener/.test(html));
  assert.ok(!/if\s*\(\s*!w\s*\)\s*location\.href/.test(html));
  assert.ok(html.includes('act("mctg", () => openOut("https://t.me/" + OWNER_TG));'));
  const owner = upto('    owner:    () => {', '\n    }');
  assert.ok(owner.includes('openOut("https://t.me/" + OWNER_TG);'));
  assert.ok(owner.includes('closeModal();'));
  assert.ok(html.indexOf('function openOut(url){') < html.indexOf('\nbackInit();\n'), 'declared in the main script, before boot');
});
