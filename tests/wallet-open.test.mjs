// THE BROKER WALLET OPEN AGAIN (2026-12-16, user: «открыть брокерский кошелек», «сменить дизайн карты», «DG» instead of
// «Core»). The wallet's own pieces of public/index.html run in a vm over stubs: the card's markup (black metal, «DG
// Wallet», the chip), the old default names giving way, a mirror's deposit / withdrawal going to the driving device as a
// request (done on the mirror, the next live frame's walletBalance put the old sum back), the driving device running it
// and saying a refusal, and a driving device from before the wallet opened never getting one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `source section exists: ${start}`);
  return source.slice(a, b);
}
const L = (s, ...a) => String(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
const roundTo = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

test('the wallet is open: the «Мой cTrader» row and the drawer go to the page', () => {
  assert.match(source, /\nconst WALLET_SOON = false;/);
  assert.doesNotMatch(source, /\nconst WALLET_SOON = true;/);
});

test('the card is the person\'s on black metal with a chip: «<initials> Wallet», «<first name> FX» (2026-12-21: not «Denis FX» on everyone\'s)', () => {
  const who = { first: 'Denis', last: 'Goldman' };
  const ctx = vm.createContext({ L, escHtml: s => String(s), S: { wallet: { walletNo: 'W01507396USD', owner: 'Denis Fx', cardBrand: 'DG Wallet' } },
    mcInitials: () => (who.first[0] + who.last[0]).toUpperCase(), mcBroker: () => who.first + ' FX' });
  vm.runInContext(section('function walletCardMarkup(){', 'function walletLedgerRow(l){'), ctx);
  const html = ctx.walletCardMarkup();
  assert.match(html, /<div class="wc-wm" aria-hidden="true">DG<\/div>/);
  assert.match(html, /<div class="wc-brand wc-gold">DG Wallet<\/div>/);
  assert.match(html, /class="wc-chip"/);
  assert.match(html, /W01507396USD/);
  assert.match(html, /<div class="wc-owner wc-gold">Denis FX<\/div>/);
  assert.doesNotMatch(html, /Core/);
  assert.match(html, /<div class="wc-tag-l">Брокерский кошелёк<\/div>/);  // (was «Виртуальный кошелёк», 2026-12-16)
  Object.assign(who, { first: 'Ivan', last: 'Petrov' });            // another person: their card, whatever the state stored
  const h2 = ctx.walletCardMarkup();
  assert.match(h2, />IP Wallet</); assert.match(h2, /aria-hidden="true">IP<\/div>/); assert.match(h2, />Ivan FX</);
  assert.doesNotMatch(h2, /Denis|DG/);
  // DEFAULTS and the migration: «Core Wallet» and «Zenin Core» become «DG Wallet», a name set by hand stays
  assert.match(source, /cardBrand: "DG Wallet", ledger: \[\]/);
  const mig = source.split('\n').find(l => l.includes('S.wallet.cardBrand === "Core Wallet"'));
  assert.ok(mig && mig.includes('S.wallet.cardBrand === "Zenin Core"') && mig.includes('= d.wallet.cardBrand'), 'migration line');
  // static paint only (the glass rules): no backdrop-filter, no transform on the card
  const css = section('.wcard{position:relative;', '.wpanel-info{');
  assert.doesNotMatch(css, /backdrop-filter|transform/);
  assert.match(css, /#0b0a09/);
});

// the real engine's core (with XAUCORE's capital) and the wallet block, a fresh market (2026-12-16: the wallet is the capital)
const core = section('const LS_LEGACY =', '/* =========================================================================\n   UI');
const walletPart = section('function walletLog(type, amount, note){', 'function walletAmountModal(kind){');
function walletHarness(guard) {
  const calls = { guard: [], toasts: [] };
  const ctx = vm.createContext({
    Math, console, window: {}, location: { hostname: 'localhost' }, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, XC: { token: null, follower: false }, modalEl: null,
    document: { body: { classList: { toggle() {} } } }, L, toast: (k, m) => calls.toasts.push([k, m]), ordTypeName: v => v, closeModal() {}, render() {}, xcPushState() {},
    fetch() { throw new Error('no network'); }
  });
  vm.runInContext(core + walletPart + `
    save = () => {}; saveNow = () => {};
    S = DEFAULTS(); seedMarket(); S.trading.slippageOn = false; S.market.forceOpen = true;
    globalThis.W = { get S(){ return S; } };`, ctx);
  ctx.guardMirror = (kind, payload, acct) => { calls.guard.push([kind, payload, acct]); return guard; };
  return { ctx, calls, S: () => ctx.W.S };
}

test('on the driving device a deposit and a withdrawal move XAUCORE\'s capital', () => {
  const { ctx, calls, S } = walletHarness(false);
  assert.equal(S().wallet.balance, 3e9);
  assert.equal(ctx.walletDeposit(250.5).ok, true);
  assert.equal(ctx.walletWithdraw(50.5).ok, true);
  assert.equal(S().wallet.balance, 3000000200);
  assert.equal(S().cap.in, 25050); assert.equal(S().cap.out, 5050);
  assert.equal(S().wallet.ledger.length, 2);
  assert.deepEqual(calls.guard.map(g => [g[0], g[1].action, g[1].amount, g[2]]), [['walletOp', 'deposit', 250.5, '1'], ['walletOp', 'withdraw', 50.5, '1']]);
});

test('on a mirror they are requests to the driving device: nothing changes here', () => {
  const { ctx, calls, S } = walletHarness(true);
  const r = ctx.walletDeposit(100);
  assert.equal(r.ok, true); assert.equal(r.queued, true);
  assert.equal(ctx.walletWithdraw(100).queued, true);
  assert.equal(ctx.walletTransfer({ acct: '1', dir: 'out' }, 100).queued, true);
  assert.equal(S().wallet.balance, 3e9);
  assert.equal(S().wallet.ledger.length, 0);
  assert.equal(calls.guard.length, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.guard[2][1])), { action: 'xferOut', amount: 100, acct: '1' });
  // the checks run first: a bad sum or more than there is never leaves the device
  assert.equal(ctx.walletDeposit(0).ok, false);
  assert.equal(ctx.walletWithdraw(5e9).ok, false);
  assert.equal(ctx.walletTransfer({ acct: 'nope', dir: 'out' }, 1).ok, false);
  assert.equal(calls.guard.length, 3);
});

function guardHarness(xc) {
  const calls = { api: [], toasts: [] };
  const ctx = vm.createContext({
    L, XC: Object.assign({ follower: true, sid: 's1' }, xc), xcSession: () => 1, xcSessionCurrent: () => true,
    acctView: () => '2', toast: (k, m) => calls.toasts.push([k, m]),
    xcApi: (method, url, body) => { calls.api.push(body); return Promise.resolve({}); }
  });
  vm.runInContext(section('function guardMirror(kind, payload){', '/* Driver side'), ctx);
  return { ctx, calls };
}

test('a mirror sends the wallet request for the market, never to a driving device without the wallet', async () => {
  let h = guardHarness({ _drvOld: false, _drvNoWallet: false });
  assert.equal(h.ctx.guardMirror('walletOp', { action: 'deposit', amount: 10 }, '1'), true);
  assert.equal(h.calls.api.length, 1);
  assert.equal(h.calls.api[0].acct, '1');                            // (the wallet is the market's, not the account shown)
  assert.equal(h.calls.api[0].order.kind, 'walletOp');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(h.calls.toasts.at(-1)[1], 'Запрос отправлен — исполняется');
  for (const xc of [{ _drvNoWallet: true }, { _drvOld: true }]) {
    h = guardHarness(xc);
    assert.equal(h.ctx.guardMirror('walletOp', { action: 'withdraw', amount: 10 }, '1'), 'refused');
    assert.equal(h.calls.api.length, 0);
    assert.equal(h.calls.toasts[0][0], 'r');
  }
  // an order is not held back by the wallet flag
  h = guardHarness({ _drvNoWallet: true });
  assert.equal(h.ctx.guardMirror('open', { side: 'buy' }, '1'), true);
  assert.equal(h.calls.api.length, 1);
  // a transfer is held back from a driving device from before the capital (it ran any wallet request as a deposit)
  h = guardHarness({ _drvNoXfer: true });
  assert.equal(h.ctx.guardMirror('walletOp', { action: 'xferOut', amount: 10, acct: '1' }, '1'), 'refused');
  assert.equal(h.ctx.guardMirror('walletOp', { action: 'deposit', amount: 10 }, '1'), true);
  assert.equal(h.calls.api.length, 1);
  // the driving device says it runs them; a mirror reads that from every frame
  assert.match(section('function xcLiveFrame(){', '\n}\n'), /\n\s*wop: 1,/);
  assert.match(section('function xcLiveFrame(){', '\n}\n'), /\n\s*wx: 1,/);
  assert.match(source, /XC\._drvNoWallet = m\.live\.wop !== 1;/);
  assert.match(source, /XC\._drvNoXfer = m\.live\.wx !== 1;/);
});

test('the driving device runs a mirror\'s wallet request and says its refusal', () => {
  const ran = [], toasts = [];
  const S = { appliedOps: [] };
  const ctx = vm.createContext({
    S, L, console, acctOpBook: () => S, remoteRefused() {}, acctShownCheck() {}, xcPushState() {},
    walletDeposit: a => { ran.push(['deposit', a]); return { ok: true }; },
    walletWithdraw: a => { ran.push(['withdraw', a]); return { ok: false, msg: 'Недостаточно средств' }; },
    walletTransfer: (r, a) => { ran.push(['xfer', r.acct, r.dir, a]); return { ok: true }; },
    toast: (k, m) => toasts.push([k, m])
  });
  vm.runInContext(section('function execRemoteOps(ops){', '/* A REFUSED REQUEST'), ctx);
  ctx.execRemoteOps([{ kind: 'walletOp', action: 'deposit', amount: 7, _id: 'a' }, { kind: 'walletOp', action: 'withdraw', amount: 9, _id: 'b' }]);
  assert.deepEqual(ran, [['deposit', 7], ['withdraw', 9]]);
  assert.deepEqual(toasts, [['r', 'Недостаточно средств']]);
  ctx.execRemoteOps([{ kind: 'walletOp', action: 'deposit', amount: 7, _id: 'a' }]);   // (a repeated batch runs once)
  assert.equal(ran.length, 2);
  // every action by its name; one it does not know is refused, never booked as a deposit
  ctx.execRemoteOps([{ kind: 'walletOp', action: 'xferIn', amount: 3, acct: 'a2', _id: 'c' }, { kind: 'walletOp', action: 'boom', amount: 4, _id: 'd' }]);
  assert.deepEqual(ran.slice(2), [['xfer', 'a2', 'in', 3]]);
  assert.deepEqual(toasts.at(-1), ['r', 'Недоступно']);
});

// 2026-12-16, user: «слово виртуальные исключено с проекта». Nothing the app shows may call anything virtual, in any of
// the five languages: the I18N table (keys = Russian, values = EN / UK / FR / TR), every L("…") / LP(…, "…") literal and
// the About texts. Code comments may still say "virtual wall clock".
test('the word «виртуальный» is nowhere on screen, in any language', () => {
  const VIRT = /виртуальн|віртуальн|virtual|virtuel|\bsanal/i;
  const shown = [section('const I18N = {', '\n};\n'), section('const ABOUT_TXT = {', '\n};\n')];
  for (const m of source.matchAll(/\bLP?\(\s*(?:[^,()"]+,\s*)?"((?:[^"\\]|\\.)*)"/g)) shown.push(m[1]);
  const hits = shown.filter(t => VIRT.test(t)).map(t => t.split('\n').filter(l => VIRT.test(l)).join(' | ').slice(0, 120));
  assert.deepEqual(hits, []);
  assert.match(source, /<span class="wpi-row-k">\$\{L\("Номер кошелька"\)\}<\/span>/);
  assert.match(source, /\n"Номер кошелька":\["Wallet number","Номер гаманця","Numéro du portefeuille","Cüzdan numarası"\],\n/);
});
