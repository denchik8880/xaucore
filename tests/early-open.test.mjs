// THE APP OPENS AT ONCE (the owner 2026-12-23, a video of the start: 8.3 s from the tap on the icon, 4.7 of them waiting for the
// server). The phone's own copy is on screen before anything is asked, and the server says «the same one» in a word instead
// of sending 600 KB. Held here: nothing is written, sent or traded before the answer; the account's newer copy still wins,
// on the screen one has gone to; a function that wakes up does not build the tables again.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const CODE = sec('function xcSession(){', 'async function xcApi(') + sec('function startOffline(){', '/* Coming back to a tab')
  + sec('function xcPushState(force, calm){', '/* Reliable save') + sec('let saveTimer = null', '/* S as JSON') + sec('function guardLock(sym){', '\n}\n') + '\n}\n'
  + sec('function finishBoot(){', '/* THE MARKET OPENS') + sec('function bootMarket(go){', 'function genScreen(p){');

// a device: its storage, a server that answers when told to
function device({ cache, server, lease = 'mine', look = null, hidden = false }) {
  const store = new Map([['xc_state_U1', cache ? JSON.stringify(cache) : null]].filter(e => e[1])); if (look) store.set('xc_ownlook', JSON.stringify(look));
  const log = { renders: [], puts: [], asked: [], toasts: [], writes: 0, loops: 0, follow: 0, moved: 0 }, open = []; let probe = null;
  const later = make => new Promise((res, rej) => open.push(() => { try { res(make()); } catch (e) { rej(e); } }));
  const ctx = vm.createContext({
    console: { warn() {}, error() {} }, JSON, Math, Date, Promise, Set, Map, Object, encodeURIComponent, location: { search: '' }, window: {}, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1,
    L: x => x, S: null, LS_KEY: 'xc_state_U1', XC: { token: 'T', uid: 'U1', sid: 'a', _session: 0, rev: 0, follower: false, booted: false },
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => { log.writes++; store.set(k, String(v)); }, removeItem: k => store.delete(k) },
    document: { hidden, visibilityState: hidden ? 'hidden' : 'visible', getElementById: () => null }, app: () => ({}), toast: (k, m) => log.toasts.push(m),
    _xcOwner: null, _xcPreview: null, _xcLook: false, _simBusy: null, _loopRunning: false, _rowVer: 0, tradingLocked: () => false,
    calWanted: () => true, calDue: () => false, profBoot() {}, migrateState() {}, normalizeState() {}, authPlain() {}, syncBadge() {}, wireLifecycle() {}, histFlush() {}, histBackfill() {}, DEFAULTS: () => ({ version: 5 }), seedMarket() {},
    anchorClockToReal: () => log.moved, startLoop() { log.loops++; }, xcStartLivePublish() {}, xcReleaseAfterPush() {}, xcBecomeFollower() { log.follow++; ctx.XC.follower = true; ctx.xcSafeRender(); }, xcAdoptServer() {}, stateJSON: () => JSON.stringify(ctx.S),
    render() { log.renders.push(JSON.stringify([ctx.S.who, ctx.S.ui.tab, !!ctx.XC._early])); }, xcSafeRender() { log.renders.push(JSON.stringify([ctx.S.who, ctx.S.ui.tab, 'safe'])); },
    statePutBody: () => JSON.stringify({ who: ctx.S.who }), lgxChangeProfile() {},
    ownerProbe: () => probe = later(() => { if (look) ctx._xcOwner = true; return !!look; }),
    xcClaimLease: () => later(() => { if (lease === 'other') throw Object.assign(new Error('409'), { status: 409, data: { lease: { holder: 'b' } } }); return {}; }),
    xcApi(m, p) { log.asked.push(m + ' ' + p); if (m === 'PUT') { log.puts.push(ctx.S.who); return new Promise(() => {}); }
      return later(() => { if (p === '/api/me') return { id: 'U1' }; if (server === 'down') throw Object.assign(new Error('off'), { status: 0 });
        const have = +(/have=(\d+)/.exec(p) || [0, 0])[1]; return have === server.rev ? { same: true, state: null, rev: server.rev } : { state: JSON.parse(JSON.stringify(server.state)), rev: server.rev }; }); }
  });
  vm.runInContext(CODE + '\nglobalThis.save = save; globalThis.saveNow = saveNow; globalThis.guardLock = guardLock;', ctx);
  const boot = ctx.bootAfterAuth(), tick = () => new Promise(r => setImmediate(r));
  const answer = async () => { for (let k = 0; k < 40; k++) { await tick(); while (open.length) open.shift()(); } await boot; await tick(); };
  return { ctx, log, answer, store };
}
const copy = (who, rev, tab = 'markets') => ({ version: 5, cal: 1, who, ui: { tab }, sync: { uid: 'U1', rev } });

test('the phone\'s own copy is on screen before any answer, and nothing is written, sent or traded on it', async () => {
  const d = device({ cache: copy('mine', 7), server: { rev: 7, state: copy('mine', 7) } }), { ctx, log } = d;
  assert.deepEqual(log.renders, ['["mine","markets",true]'], 'drawn at once');
  const kept = d.store.get('xc_state_U1');
  ctx.save(); ctx.saveNow(); ctx.xcPushState(true); ctx.xcPushState();
  assert.equal(log.puts.length, 0); assert.equal(log.writes, 0); assert.equal(d.store.get('xc_state_U1'), kept); assert.equal(log.loops, 0, 'the market stands still');
  assert.equal(ctx.guardLock(), true); assert.equal(log.toasts.length, 1, 'a trade waits for the server, and says so');
  ctx.S.ui.tab = 'positions'; const S0 = ctx.S;                       // (a tab tapped meanwhile)
  await d.answer();
  assert.ok(log.asked.some(x => /^GET \/api\/state\?sid=a&have=7$/.test(x)), 'asked for only if it is another one');
  assert.equal(ctx.S, S0, 'the very copy on screen goes on'); assert.equal(ctx.S.ui.tab, 'positions'); assert.equal(log.renders.length, 1, 'not drawn again under the finger');
  assert.equal(ctx.XC._early, false); assert.equal(ctx.XC._base, 7); assert.equal(log.loops, 1); assert.equal(ctx.guardLock(), false); assert.deepEqual(log.puts, ['mine']);
});

test('another device played meanwhile: the account\'s copy takes its place, on the screen one has gone to', async () => {
  const d = device({ cache: copy('old', 7), server: { rev: 9, state: copy('newer', 9, 'more') } });
  d.ctx.S.ui.tab = 'chart'; await d.answer();
  assert.equal(d.ctx.S.who, 'newer'); assert.equal(d.ctx.S.ui.tab, 'chart'); assert.equal(d.log.renders.at(-1), '["newer","chart","safe"]'); assert.deepEqual(d.log.puts, ['newer'], 'the old copy never goes up');
  // ...and one that is driving it now: this device follows
  const f = device({ cache: copy('old', 7), server: { rev: 9, state: copy('theirs', 9, 'more') }, lease: 'other' });
  f.ctx.S.ui.tab = 'chart'; await f.answer();
  assert.equal(f.ctx.S.who, 'theirs'); assert.equal(f.ctx.S.ui.tab, 'chart'); assert.equal(f.log.follow, 1); assert.equal(f.ctx.XC._early, false); assert.equal(f.log.puts.length, 0);
});

test('the server does not answer: played on from the same copy, with the rev it came from', async () => {
  const d = device({ cache: copy('mine', 7), server: 'down' }); d.ctx.S.ui.tab = 'chart'; await d.answer();
  assert.equal(d.ctx.S.who, 'mine'); assert.equal(d.ctx.S.ui.tab, 'chart'); assert.equal(d.ctx.XC._base, 7); assert.equal(d.ctx.XC._early, false); assert.equal(d.log.loops, 1);
});

test('no early picture without a copy that is surely this account\'s; an idle account moved to today is drawn again', async () => {
  for (const cache of [null, { ...copy('x', 7), sync: { uid: 'U2', rev: 7 } }, copy('x', 0), { ...copy('x', 7), genTo: 5 }, { ...copy('x', 7), cal: 0 }]) {
    const d = device({ cache, server: { rev: 9, state: copy('server', 9) } }); assert.equal(d.log.renders.length, 0); assert.equal(d.ctx.S, null);
    await d.answer(); assert.equal(d.ctx.S.who, 'server'); assert.equal(d.log.renders.length, 1); assert.ok(!d.log.asked.some(x => /have=/.test(x)));
  }
  assert.equal(device({ cache: copy('x', 7), server: { rev: 7 }, hidden: true }).log.renders.length, 0, 'a hidden tab waits');
  const d = device({ cache: copy('mine', 7), server: { rev: 7, state: copy('mine', 7) } }); d.log.moved = 3; await d.answer(); assert.equal(d.log.renders.length, 2);
});

// («так же виснет при заходе»: the first visit to a tab took three times as long as the next ones)
test('every tab is opened once behind the opening, the one that was open last; the opening waits for it, and only for it', async () => {
  const code = sec('const WARM_MS = ', '/* After a successful auth: identify the account');
  const run = async (tab, over = {}) => {
    let now = 0; const seen = [], html = new Set(['booting']);
    const ctx = vm.createContext({ console: { warn() {} }, Promise, Set, Map, performance: { now: () => now }, setTimeout: (f, ms) => setImmediate(f), requestAnimationFrame: f => setImmediate(f), modalEl: null,
      document: { documentElement: { classList: { contains: k => html.has(k) } } }, app: () => ({ offsetHeight: 1 }), glassOn: () => true, lgxSupported: () => true, lgxLoad: async () => ({}),
      CALMQ: { jobs: new Map([['sheets', { fn() { seen.push('SHEETS'); } }], ['drop1', { n: 0, fn() { seen.push('lens'); return ++this.n < 9; } }]]) },
      render() { now += over.cost || 40; seen.push(ctx.S.ui.tab + (ctx.S.ui.tab === 'markets' && ctx.S.ui.marketOpen ? '+' : '')); if (over.fail === ctx.S.ui.tab) throw new Error('x'); }, S: { ui: { tab, marketOpen: !!over.open, moreView: null } } });
    vm.runInContext(code, ctx); if (over.gone) html.clear(); await ctx.bootWarm(); return { seen: seen.join(' '), ui: { ...ctx.S.ui } };
  };
  let r = await run('markets', { open: true }); assert.equal(r.seen, 'positions more prefs markets chart markets+ lens lens lens'); assert.deepEqual(r.ui, { tab: 'markets', marketOpen: true, moreView: null });
  r = await run('more'); assert.equal(r.seen, 'positions prefs markets chart more lens lens lens'); assert.equal(r.ui.tab, 'more');
  r = await run('history'); assert.ok(!r.seen.includes('positions')); assert.equal(r.ui.tab, 'history');
  r = await run('markets', { cost: 300 }); assert.equal(r.seen.split(' ').filter(x => x !== 'lens').join(' '), 'positions more markets', 'a slow phone does what fits');
  r = await run('markets', { fail: 'more' }); assert.equal(r.ui.tab, 'markets', 'a page that fails is left alone'); assert.ok(r.seen.includes('prefs'));
  assert.equal((await run('markets', { gone: true })).seen, '', 'nothing once the opening is gone');
  assert.match(sec('(function bootOpen(){', '})();'), /if\(XC\._warmP\) XC\._warmP\.then\(show, show\); else show\(\);/);
  assert.equal((sec('async function bootAfterAuth(){', 'async function xcAdoptServer').match(/if\(XC\._warmP\)\{ await XC\._warmP;/g) || []).length, 2, 'the market starts on the tab that is open, not on one being warmed');
  assert.match(sec('function calmNow(){', '\n}\n'), /now - CALMQ\.hand > 2200/, 'quiet work keeps out of the pauses between taps');
});

test('the owner\'s look is there from the first picture, and the market waits for the server to say so', async () => {
  const look = { revision: 1, blur: .4 }, d = device({ cache: copy('mine', 7), server: { rev: 7, state: copy('mine', 7) }, look });
  assert.equal(d.ctx._xcLook, true); assert.deepEqual({ ...d.ctx._xcPreview }, look); assert.equal(d.ctx._xcOwner, null, 'a look, never a right');
  await d.answer(); assert.equal(d.ctx._xcOwner, true); assert.equal(d.log.loops, 1);
  // an owner's market on the real calendar (no S.cal) goes on as it is: it opens at once too
  const real = { ...copy('mine', 7), cal: undefined }, o = device({ cache: real, server: { rev: 7, state: real }, look });
  assert.deepEqual(o.log.renders, ['["mine","markets",true]']); const S0 = o.ctx.S; await o.answer(); assert.equal(o.ctx.S, S0); assert.equal(o.log.loops, 1); assert.equal(o.ctx._xcOwner, true);
  assert.equal(device({ cache: real, server: { rev: 7, state: real } }).log.renders.length, 0, 'anyone else\'s is about to start over: not shown');
  assert.match(sec('function ownerPreview(){', '\n'), /_xcOwner === true \|\| \(_xcOwner === null &&/);
  assert.match(sec('function ownerSet(on, profile){', '\n}\n'), /_xcLook = false;/);
});

const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'xaucore-early-'));
process.env.TURSO_DATABASE_URL = 'file:' + path.join(temp, 'test.db').replaceAll('\\', '/').replaceAll('#', '%23');
delete process.env.TURSO_AUTH_TOKEN;
const A = await import('../api/_lib/db.js');
const { default: state } = await import('../api/state.js');
after(async () => { A.db.close(); await fsp.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });

test('a function that wakes up asks one question about the tables, not thirty; a changed list still runs', async () => {
  await A.ensureSchema();
  const B = await import('../api/_lib/db.js?woken'), sql = [], real = B.db.execute.bind(B.db); B.db.execute = q => { sql.push(typeof q === 'string' ? q : q.sql); return real(q); };
  await B.ensureSchema(); assert.equal(sql.length, 1, sql.join('\n')); assert.match(sql[0], /schema_mark/);
  await A.db.execute("UPDATE settings SET value = 'an older list' WHERE key = 'schema_mark'");
  const C = await import('../api/_lib/db.js?changed'); let n = 0; const realC = C.db.execute.bind(C.db); C.db.execute = q => { n++; return realC(q); };
  await C.ensureSchema(); assert.ok(n > 15, 'the whole list again: ' + n);
  assert.notEqual((await A.db.execute("SELECT value FROM settings WHERE key = 'schema_mark'")).rows[0].value, 'an older list'); B.db.close(); C.db.close();
});

test('the server does not send the copy the phone already has', async () => {
  await A.db.execute({ sql: 'INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)', args: ['user', 't@example.invalid', 'h', 's', Date.now()] });
  await A.db.execute({ sql: 'INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)', args: ['tok', 'user', Date.now(), Date.now() + 600000] });
  const call = async (method, body, query = {}) => { const r = {}; await state({ method, body, query, headers: { authorization: 'Bearer tok' } }, { setHeader() {}, status(c) { r.status = c; return this; }, json(b) { r.body = b; return this; } }); return r; };
  await call('POST', { op: 'claim', sid: 'a' });
  const e = await call('GET', undefined, { sid: 'a', have: '1' }); assert.equal(e.body.state, null); assert.equal(e.body.same, undefined, 'nothing there yet is not «the same»');
  const { rev } = (await call('PUT', { sid: 'a', state: { who: 'mine' } })).body;
  const same = await call('GET', undefined, { sid: 'a', have: String(rev) }); assert.equal(same.body.same, true); assert.equal(same.body.state, null); assert.equal(same.body.rev, rev); assert.equal(same.body.lease.mine, true);
  for (const have of [undefined, '0', String(rev + 1), 'x']) { const r = await call('GET', undefined, have === undefined ? { sid: 'a' } : { sid: 'a', have }); assert.deepEqual(r.body.state, { who: 'mine' }); assert.equal(r.body.same, undefined); }
});
