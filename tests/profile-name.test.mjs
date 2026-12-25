// WHO PLAYS (2026-12-21, the owner: «не у всех на карте должно быть Denis FX, людей же по-другому зовут, нужно чтобы имя и
// фамилию как-то спрашивали соответственно и их логотип рисовался»; asked: the card «<first name> FX», a change once every
// 7 real days). The profile's code runs in a vm on a stub state.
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
const PROFILE = section('const PROF_MAX = 30,', 'let _nmTyped =');
const DAY = 86400000;

function env({ email = 'ivan@example.com', follower = false } = {}) {
  const store = new Map(), clock = { now: Date.UTC(2026, 11, 21, 12) };
  class FD extends Date { constructor(...v) { if (v.length === 0) super(clock.now); else super(...v); } static now() { return clock.now; } }
  const ctx = vm.createContext({
    Date: FD, console,
    S: { accts: [{ id: '1', name: 'Denis Goldman' }, { id: '2', name: 'Swing' }] },
    XC: { email, token: 't', booted: true, follower },
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    saveNow() {}, xcPushState() {}, L: s => s,
  });
  vm.runInContext(section('const PRIMARY_ACCT = "1"', '\n') + '\n' + section('const acctNameOf = ', '\n') + '\n' + section('const acctNameOk = s =>', '\n') + '\n' + PROFILE
    + '\n' + section('const mcInitials = () =>', '\n')
    + '\nthis.F = { profClean, profOf, mcName, mcInitials, mcBroker, profCanChange, profSet, profBoot, profNeeded, profWhy, PROF_GAP };', ctx);
  return { F: ctx.F, ctx, store, clock };
}

test('a name as typed: any alphabet, its capitals, nothing but letters, spaces, hyphens and apostrophes', () => {
  const { F } = env();
  assert.equal(F.profClean('  ivan  '), 'Ivan');
  assert.equal(F.profClean('иван'), 'Иван');
  assert.equal(F.profClean('anna-maria'), 'Anna-maria');
  assert.equal(F.profClean("d'artagnan"), "D'artagnan");
  assert.equal(F.profClean('van der berg'), 'Van Der Berg');
  for (const bad of ['', '   ', '1van', 'Iv@n', '<b>x</b>', '-ivan']) assert.equal(F.profClean(bad), '', bad);
  assert.equal(F.profClean('a'.repeat(50)).length, 30, 'thirty letters at most');
  // what a phone's keyboard writes for ' and - (2026-12-24: «Лук’янов» was refused as if nothing had been typed)
  assert.equal(F.profClean('Лук’янов'), "Лук'янов"); assert.equal(F.profClean('O’Brien'), "O'Brien"); assert.equal(F.profClean('Жан–Поль'), 'Жан-Поль');
  assert.equal(F.profClean('გიორგი'), 'გიორგი', 'an alphabet without capitals stays as typed');
  assert.equal(F.profWhy('Ivan', ''), 'Введите имя и фамилию'); assert.match(F.profWhy('Iv@n', 'Petrov'), /буквы, пробел, дефис/, 'a character no name has is named');
});

test('the card and the mark are the person\'s: «<first name> FX», the initials; before a name, the e-mail\'s', () => {
  const { F, ctx } = env();
  assert.equal(F.mcName(), 'Ivan'); assert.equal(F.mcInitials(), 'I'); assert.equal(F.mcBroker(), 'Ivan FX');
  F.profSet('Ivan', 'Petrov');
  assert.equal(F.mcName(), 'Ivan Petrov'); assert.equal(F.mcInitials(), 'IP'); assert.equal(F.mcBroker(), 'Ivan FX');
  assert.equal(ctx.S.accts[0].name, 'Ivan Petrov', 'the account named «Denis Goldman» by default takes the person\'s name');
  assert.equal(ctx.S.accts[1].name, 'Swing', 'a name given by hand stays');
  F.profSet('Denis', 'Goldman');
  assert.equal(F.mcBroker(), 'Denis FX'); assert.equal(F.mcInitials(), 'DG');
  assert.equal(ctx.S.accts[0].name, 'Denis Goldman', 'the account named after the person follows a change');
  // (2026-12-24: a name longer than the account's 24 letters was cut in the middle and never known for the person's again)
  F.profSet('Александра', 'Константинопольская');
  assert.equal(ctx.S.accts[0].name, 'Александра К.', 'a long one: the first name and the initial');
  F.profSet('Ivan', 'Petrov');
  assert.equal(ctx.S.accts[0].name, 'Ivan Petrov', 'and it is still the person\'s: the next change takes it along');
});

test('a change once every 7 real days', () => {
  const { F, clock } = env();
  assert.equal(F.profCanChange(), true, 'no name yet');
  F.profSet('Ivan', 'Petrov');
  assert.equal(F.profCanChange(), false, 'just given');
  clock.now += 7 * DAY - 60000;
  assert.equal(F.profCanChange(), false, 'a minute short of 7 days');
  clock.now += 60000;
  assert.equal(F.profCanChange(), true, '7 days on');
});

test('the names typed at sign-up go to the account opened on that device, for that e-mail only', () => {
  let e = env();
  e.store.set('xc_prof_new', JSON.stringify({ e: 'ivan@example.com', first: 'ivan', last: 'petrov' }));
  e.F.profBoot();
  assert.equal(e.F.mcName(), 'Ivan Petrov'); assert.equal(e.store.has('xc_prof_new'), false, 'used once');
  e = env({ email: 'other@example.com' });
  e.store.set('xc_prof_new', JSON.stringify({ e: 'ivan@example.com', first: 'Ivan', last: 'Petrov' }));
  e.F.profBoot();
  assert.equal(e.F.profOf(), null, 'another login on the device: not theirs');
  e = env({ follower: true });
  e.store.set('xc_prof_new', JSON.stringify({ e: 'ivan@example.com', first: 'Ivan', last: 'Petrov' }));
  e.F.profBoot();
  assert.equal(e.F.profOf(), null, 'a mirror: the device that drives the market gives it');
});

test('«Как вас зовут?» is asked of an account without a name, on the device that drives it, its market open', () => {
  let e = env();
  assert.equal(e.F.profNeeded(), true);
  e.ctx.S.genTo = 1; assert.equal(e.F.profNeeded(), false, 'not over the month being played'); delete e.ctx.S.genTo;
  e.F.profSet('Ivan', 'Petrov'); assert.equal(e.F.profNeeded(), false, 'given');
  e = env({ follower: true }); assert.equal(e.F.profNeeded(), false, 'not on a mirror');
  // the app asks it before anything else, and the sign-up form asks the names
  assert.match(section('function render(){', '\n  const t = S.ui.tab;'), /if\(typeof profNeeded === "function" && profNeeded\(\)\)\{ screenName\(\); return; \}/);
  const auth = section('function screenAuth(msg, kind){', '\n}\n');
  assert.match(auth, /id="au-first"/); assert.match(auth, /id="au-last"/);
  assert.match(auth, /localStorage\.setItem\("xc_prof_new", JSON\.stringify\(\{ e: email\.toLowerCase\(\), first, last \}\)\)/);
  assert.match(auth, /if\(!first \|\| !last\) return bad1\(profWhy\(_nmTyped\.first, _nmTyped\.last\)\);/, 'said in place: the passwords typed stay');
});
