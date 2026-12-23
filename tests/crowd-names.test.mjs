// WHO THE TRADERS ARE CALLED (user 2026-12-23: «продумайте немного русские имена либо ники», «ну и украинские ещё меньше»): a few
// of the crowd write their names in Russian, fewer in Ukrainian, some go by a nick; the countries and all the other names stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
function env() {
  const c = vm.createContext({ Math, Map, Set });
  vm.runInContext('const R7_TID = -7, R7_NAME = "R7 Masta";\n' + sec('const CROWD_CC = (', '// the UTC hour its sessions start')
    + '\nObject.assign(this, { crowdIdent, crowdCC, crowdU, CROWD_NAMES, CROWD_POOL_OF, CROWD_CYR, CROWD_NICKS, CROWD_RU });', c);
  return c;
}
const RU = /[А-Яа-яЁё]/, UA = /[ІіЇїЄєҐґ]/, plain = n => /^\S+ \S\.$/.test(n), T = 4000;

test('a few in Russian letters, far fewer in Ukrainian, few nicks: whatever market', () => {
  const E = env();
  for (const seed of [9, 4242, 77001, 3000000001]) {
    let ru = 0, uk = 0, nick = 0;
    for (let t = 1; t <= T; t++) { const q = E.crowdIdent(seed, t); if (!plain(q.name)) nick++; if (RU.test(q.name) || UA.test(q.name)) q.cc === 'UA' ? uk++ : ru++; }
    assert.ok(ru / T > .045 && ru / T < .08, 'russian ' + ru / T); assert.ok(uk > 0 && uk < ru / 3, 'ukrainian ' + uk / T); assert.ok(nick / T > .04 && nick / T < .1, 'nicks ' + nick / T);
  }
});

test('everyone else is who they were: the country, the colour, the first name and the initial of its own language', () => {
  const E = env(); let n = 0;
  for (let t = 1; t <= T; t++) {
    const q = E.crowdIdent(9, t), a = E.CROWD_NAMES[E.CROWD_POOL_OF[q.cc] || 'en'].split(' '), i = Math.floor(E.crowdU(9, t, 141) * 20), last = 'ABCDEFGHIKLMNOPRSTVYZ'[Math.floor(E.crowdU(9, t, 142) * 21)];
    assert.equal(q.cc, E.crowdCC(9, t)); assert.equal(q.h, Math.floor(E.crowdU(9, t, 143) * 360)); assert.equal(a.length, 20);
    if (!plain(q.name)) continue;
    if (!RU.test(q.name) && !UA.test(q.name)) { assert.equal(q.name, a[i] + ' ' + last + '.'); n++; }
    // Dmitry N. of Russia is Дмитрий Н. now (or Дима Н.), Taras of Ukraine Тарас
    else if (q.cc === 'RU' || q.cc === 'BY') assert.ok([E.CROWD_CYR.ru, E.CROWD_CYR.ru2].some(l => q.name.startsWith(l.split(' ')[i] + ' ')), q.name);
    else if (q.cc === 'UA') assert.ok(q.name.startsWith(E.CROWD_CYR.uk.split(' ')[i] + ' '), q.name);
    else assert.ok(E.CROWD_RU[q.cc] < 1, q.cc + ' has no Russian names');
  }
  assert.ok(n > T * .84, 'unchanged ' + n);
  for (const k of ['ru', 'ru2', 'ruX', 'uk', 'ruN', 'ruXN', 'ukN', 'ruXE']) assert.equal(E.CROWD_CYR[k].split(' ').length, 20, k);
  for (const k of ['ruL', 'ukL']) assert.equal(E.CROWD_CYR[k].length, 21, k);
  assert.doesNotMatch(['ru', 'ru2', 'ruX', 'ruL', 'ruN', 'ruXN'].map(k => E.CROWD_CYR[k]).join('') + E.CROWD_NICKS.ru.join(''), UA); assert.doesNotMatch(E.CROWD_CYR.uk + E.CROWD_CYR.ukN + E.CROWD_NICKS.uk.join(''), /[ЫыЭэЪъЁё]/);
  assert.equal(E.crowdIdent(9, -7).name, 'R7 Masta');
});

test('a nick is one of a kind, the same in whatever order the pages ask, and fits its row', () => {
  const E = env(), used = new Set(), at = {};
  for (let t = 1; t <= 12000; t++) {
    const q = E.crowdIdent(5, t); assert.match(q.ini, /^\p{Lu}{2}$|^\p{Lu}\p{L}$/u, q.name + ' ' + q.ini); assert.ok(q.name.length <= 22 && !/[{}#]|undefined|_$/.test(q.name), q.name);
    if (plain(q.name)) continue;
    const k = q.name.toLowerCase(); assert.ok(!used.has(k), 'twice: ' + q.name); used.add(k); at[t] = q.name;
  }
  const B = env(), ids = Object.keys(at).map(Number).sort((a, b) => (a * 7919) % 12007 - (b * 7919) % 12007);
  for (const t of ids) assert.equal(B.crowdIdent(5, t).name, at[t]);
  // another market, then this one again: the count begins anew and comes out the same
  B.crowdIdent(6, 50); for (const t of ids.slice(0, 40)) assert.equal(B.crowdIdent(5, t).name, at[t]);
  for (const t of [0, -3, NaN, 4e5]) assert.equal(typeof B.crowdIdent(5, t).name, 'string');
});

test('a nick is what one\'s friends call one: no trader\'s words, no jokes (the user: «ники по типу Стоп Лосев и других трейдерских не нужны»)', () => {
  const E = env(), WORDS = /fx|xau|gold|pip|trad|scalp|bull|bear|profit|stop|long|short|margin|candle|trend|capital|usd|broker|market|профит|стоп|лос[ьеяс]|лонг|шорт|пипс|марж|скальп|трейд|торг|бык|медвед|золот|свеч|проб|откат|волн|лот|бирж|рын|виртуал/i;
  for (const seed of [5, 9, 77001]) for (let t = 1; t <= T; t++) {
    const n = E.crowdIdent(seed, t).name; if (plain(n)) continue;
    assert.doesNotMatch(n, WORDS); assert.match(n, /^[\p{L}]+([._]\p{L})?_?\d*$/u, 'one word, perhaps a letter or a number after it: ' + n);
  }
});
