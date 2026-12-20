// 2026-12-20, the owner: «уберите везде слово синтетика (особенно в новостях, это лишнее)» - in the owner's build (html.lgnew) no
// screen says «synthetic» in any language; the other builds keep their texts until it goes to everyone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

test('the news sheet, its result, the settings row and the badge have an owner wording without the word', () => {
  assert.match(html, /L\(lgNewOn\(\) \? "Новость \(DEMO\)" : "Синтетическая новость \(DEMO\)"\)/);
  assert.match(html, /\$\{lgNewOn\(\) \? "" : ` · <span style="color:var\(--orange-ink\)">\$\{L\("СИНТЕТИКА"\)\}<\/span>`\}/);
  assert.match(html, /L\(lgNewOn\(\) \? "Тиков" : "Синтетических тиков"\)/);
  assert.match(html, /L\(lgNewOn\(\) \? "Создать новость" : "Создать Synthetic News"\)/);
  assert.match(html, /\$\{lgNewOn\(\) \? "DEMO" : "DEMO • SYNTHETIC DATA"\}/);
  // the owner's words are in all five languages, none of them «synthetic»
  for (const k of ['Новость (DEMO)', 'Тиков', 'Создать новость']) {
    const row = html.match(new RegExp('\\n' + JSON.stringify(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\[([^\\n]*)\\],'));
    assert.ok(row, k);
    assert.ok(!/synth|sentet|синтет/i.test(row[1]), k + ': ' + row[1]);
  }
});

test('«О приложении» in the owner build keeps every sentence and loses the word, in all five languages', () => {
  const a = html.indexOf('const ABOUT_NOSYN'), b = html.indexOf('const ABOUT_TXT = {'), e = html.indexOf('\n};', b);
  const ctx = {};
  new Function('ctx', html.slice(a, e + 3).replace('const ABOUT_NOSYN', 'ctx.N').replace('const ABOUT_TXT', 'ctx.T'))(ctx);
  for (const lang of ['ru', 'en', 'uk', 'fr', 'tr']) {
    let t = ctx.T[lang];
    for (const [x, y] of ctx.N[lang]) { assert.ok(t.includes(x), `${lang}: «${x}» is in the text`); t = t.split(x).join(y); }
    assert.ok(!/синтет|synth|sentet/i.test(t), lang + ' still says it');
    assert.equal(t.split('\n').length, ctx.T[lang].split('\n').length, lang + ': the same paragraphs');
  }
  assert.match(html, /if\(lgNewOn\(\)\) for\(const \[a, b\] of \(ABOUT_NOSYN\[LANG\] \|\| ABOUT_NOSYN\.en\)\) src = src\.split\(a\)\.join\(b\);/);
});
