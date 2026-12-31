// The Android app (android/, 2026-12-17): XAUCORE's own WebView shell instead of Chrome (user: «как будет открываться
// апк а не так как в гугле»). It must install over v1 (same package, activity and key), open as one motion into the
// site's own opening (the same mark, drawn from the same outline, at the same place), and the page must find every
// bridge call it makes in the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/^﻿/, '').replaceAll('\r\n', '\n');
const A = '../android/';
const html = read('../public/index.html');
const java = read(A + 'app/src/main/java/pro/xaucore/app/LauncherActivity.java');
const manifest = read(A + 'app/src/main/AndroidManifest.xml');
const gradle = read(A + 'app/build.gradle');
const res = p => read(A + 'app/src/main/res/' + p);
const upto = (start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Source section exists: ${start}`);
  return html.slice(a, b + end.length);
};

test('the app is v1\'s app: same package, same launcher activity, a higher version, the v1 key', () => {
  assert.match(gradle, /applicationId "pro\.xaucore\.app"/);
  assert.match(gradle, /namespace "pro\.xaucore\.app"/);
  assert.match(manifest, /android:name="\.LauncherActivity"/, 'v1\'s pro.xaucore.app.LauncherActivity: the home-screen icon survives the update');
  assert.match(manifest, /<action android:name="android\.intent\.action\.MAIN" \/>\s*<category android:name="android\.intent\.category\.LAUNCHER" \/>/);
  const v = read(A + 'version.properties');
  const code = +/^VERSION_CODE=(\d+)$/m.exec(v)[1];
  assert.ok(code >= 5, 'the phones have 1.1.2 = code 4: Android installs over it by the code alone, so the name may go down to 1.0');
  assert.match(v, /^VERSION_NAME=\d+\.\d+(\.\d+)?$/m);
  // the release script checks the signature against the key the site's asset links name
  const links = JSON.parse(read('../public/.well-known/assetlinks.json'));
  const fp = links[0].target.sha256_cert_fingerprints[0];
  assert.equal(links[0].target.package_name, 'pro.xaucore.app');
  const ps = fs.readFileSync(new URL(A + 'build-release.ps1', import.meta.url));
  assert.deepEqual([...ps.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'UTF-8 with BOM: PowerShell 5.1 reads the Russian right');
  assert.ok(ps.toString('utf8').includes(`'${fp}'`), 'the expected certificate is the one in assetlinks.json');
});

test('the app is locked down: https only, no backups, no files, the site\'s own links only', () => {
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.match(manifest, /android:autoVerify="true"/);
  assert.deepEqual([...manifest.matchAll(/android:host="([^"]+)"/g)].map(m => m[1]), ['www.xaucore.pro'], 'the apex redirects; Android\'s check would fail on it');
  for (const s of ['setAllowFileAccess(false)', 'setAllowContentAccess(false)', 'MIXED_CONTENT_NEVER_ALLOW', 'setTextZoom(100)', 'setSupportZoom(false)'])
    assert.ok(java.includes(s), s);
  assert.match(java, /static final String HOST = "www\.xaucore\.pro";/);
  assert.match(gradle, /minifyEnabled true/);
  assert.match(gradle, /language \{ enableSplit = false \}/, 'the app\'s own screens speak the language chosen in XAUCORE');
  const ign = read(A + '.gitignore');
  for (const g of ['*.keystore', '*.jks', '*.apk', '*.aab', 'local.properties']) assert.ok(ign.includes(g), g);
});

test('one opening: the splash mark, the native mark and the site\'s #boot are the same outline at the same place', () => {
  const boot = upto('<div id="boot" aria-hidden="true">', '</div>');
  assert.ok(!/%3Ctext/.test(boot), 'no text in the mark: Android has no Arial');
  const webX = /%3Cpath fill='%23f5820d' d='([^']+)'/.exec(boot)[1];
  const webPlate = /%3Crect width='512' height='512' rx='96' fill='%23111418'/.test(boot);
  assert.ok(webPlate);
  for (const f of ['drawable/xc_mark.xml', 'drawable/splash_icon.xml', 'drawable/ic_launcher_fg.xml']) {
    const x = res(f);
    assert.ok(x.includes(`android:pathData="${webX}"`), `${f} draws the site's X`);
  }
  const plate = 'M96,0H416A96,96 0,0 1,512,96V416A96,96 0,0 1,416,512H96A96,96 0,0 1,0,416V96A96,96 0,0 1,96,0Z';
  for (const f of ['drawable/xc_mark.xml', 'drawable/splash_icon.xml']) assert.ok(res(f).includes(plate), `${f}: the 512 plate, rx 96`);
  const colors = res('values/colors.xml');
  assert.match(colors, /name="xc_plate">#FF111418</);
  assert.match(colors, /name="xc_orange">#FFF5820D</);
  assert.match(colors, /name="xc_boot">#FF0B0D12</);
  assert.match(html, /#boot\{position:fixed;inset:0;z-index:2147483000;background:#0b0d12;/);
  // where: the site draws it 110 px wide, its centre 22 px above the middle; the app's native mark the same
  assert.match(html, /#boot \.bt-ico\{position:absolute;left:50%;top:calc\(50% - 22px\);width:110px;height:110px;/);
  assert.match(java, /MARK_DP = 110, MARK_UP_DP = 22;/);
  assert.match(res('drawable/xc_mark.xml'), /android:width="110dp" android:height="110dp"/);
  // the Android 12+ splash icon: 288 dp, the 110 dp plate in its middle, inside the 192 dp circle the system keeps
  const sp = res('drawable/splash_icon.xml');
  assert.match(sp, /android:width="288dp" android:height="288dp"/);
  assert.match(java, /SPLASH_DP = 288f;/);
  assert.match(sp, /android:translateX="89" android:translateY="89"/);
  assert.match(sp, new RegExp(`android:scaleX="${(110 / 512).toFixed(6)}"`));
  const corner = Math.hypot(55 - 110 * 96 / 512, 55 - 110 * 96 / 512) + 110 * 96 / 512;
  assert.ok(corner < 96, `the plate's corners stay inside the splash circle (${corner.toFixed(1)} dp of 96)`);
  assert.match(res('values-v31/themes.xml'), /windowSplashScreenAnimatedIcon">@drawable\/splash_icon</);
  // the site tells the app its opening is on screen, only inside the app
  const after = html.slice(html.indexOf('<div id="boot"'), html.indexOf('<div id="app"></div>'));
  assert.match(after, /if\(window\.XCApp&&\/\\bXAUCOREApp\\\/\/\.test\(navigator\.userAgent\)\)requestAnimationFrame\(function\(\)\{requestAnimationFrame\(function\(\)\{try\{XCApp\.ready\(\)\}catch\(e\)\{\}\}\)\}\);/);
});

test('every bridge call the page makes is a @JavascriptInterface method the release keeps', () => {
  const used = new Set([...html.matchAll(/xcApp\("(\w+)"/g)].map(m => m[1]));
  used.add('ready');
  assert.deepEqual([...used].sort(), ['bars', 'copy', 'exit', 'lang', 'open', 'ready', 'share']);
  for (const m of used) assert.match(java, new RegExp(`@JavascriptInterface\\s+public void ${m}\\(`), m);
  assert.match(java, /addJavascriptInterface\(new Bridge\(\), "XCApp"\)/);
  assert.match(java, /s\.setUserAgentString\(s\.getUserAgentString\(\) \+ " XAUCOREApp\/" \+ versionName\(\)\);/);
  const pg = read(A + 'app/proguard-rules.pro');
  assert.match(pg, /-keepclassmembers class pro\.xaucore\.app\.LauncherActivity\$Bridge \{\s*@android\.webkit\.JavascriptInterface <methods>;/);
  // a bridge call runs only while the page shown is the site's own
  assert.match(java, /private void onUi\(Runnable r\) \{\s*ui\.post\(\(\) -> \{\s*if \(web != null && isOurs\(/);
});

test('the app\'s own screens come in all five languages', () => {
  const names = s => [...s.matchAll(/<string name="(\w+)"(?! translatable="false")/g)].map(m => m[1]).sort();
  const base = names(res('values/strings.xml'));
  assert.deepEqual(base, ['offline_text', 'offline_title', 'retry']);
  const langs = JSON.parse(/const LANGS = (\[[^\]]+\]);/.exec(html)[1]);
  for (const l of langs.filter(l => l !== 'en')) assert.deepEqual(names(res(`values-${l}/strings.xml`)), base, l);
  assert.equal(/Нет подключения к интернету/.test(res('values-ru/strings.xml')), true);
});

// ---- the page's side, run in a VM
function page({ app = false, share = false } = {}){
  const calls = [];
  const XCApp = { lang: v => calls.push(['lang', v]), bars: (t, b) => calls.push(['bars', t, b]), share: t => calls.push(['share', t]),
    copy: t => calls.push(['copy', t]), open: u => calls.push(['open', u]), exit: () => calls.push(['exit']) };
  const meta = { getAttribute: () => '#eff1f4' };
  const ctx = {
    calls, opened: [], LANG: 'ru', location: { href: 'https://www.xaucore.pro/' },
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15; wv) Chrome/131 Mobile Safari/537.36' + (app ? ' XAUCOREApp/1.1.0' : ''),
      clipboard: { writeText: () => Promise.reject(new Error('NotAllowedError')) } },
    document: { querySelector: () => meta, documentElement: { classList: { contains: () => false } }, body: {} },
    getComputedStyle: el => ({ backgroundColor: el === ctx.document.body ? 'rgb(242, 242, 247)' : 'rgba(0, 0, 0, 0)' }),
    MutationObserver: class { observe(){} },
    requestAnimationFrame: f => { f(); return 1; },
  };
  if(share) ctx.navigator.share = () => Promise.resolve('native');
  ctx.window = { XCApp: app ? XCApp : undefined, open: (...a) => { ctx.opened.push(a); return {}; } };
  ctx.XCApp = ctx.window.XCApp;
  vm.createContext(ctx);
  const block = upto('function xcApp(fn, ...a){', '\n}') + '\n' + upto('const XC_APP = xcApp("lang", LANG);', '\nconst BACK_SA = ');
  vm.runInContext(block.replace(/\nconst BACK_SA = $/, '') + '\n' + upto('function openOut(url){', '\n}') +
    '\nthis.XC_APP = XC_APP; this.openOut = openOut; this.xcApp = xcApp;', ctx);
  return ctx;
}

test('in a browser nothing changes: no app, no calls, window.open as before', () => {
  const c = page();
  assert.equal(c.XC_APP, false);
  assert.equal(c.xcApp('exit'), false);
  c.openOut('https://t.me/someone');
  assert.equal(c.opened.length, 1);
  assert.equal(c.navigator.share, undefined, 'no share polyfill outside the app');
});

test('in the app: language and bar colours at once, links out through the app, share and copy native', async () => {
  const c = page({ app: true });
  assert.equal(c.XC_APP, true);
  assert.deepEqual(c.calls.slice(0, 2), [['lang', 'ru'], ['bars', '#eff1f4', '#f2f2f7']], 'the theme above, the page below');
  c.openOut('https://t.me/someone');
  assert.equal(c.opened.length, 0, 'window.open is never used inside the app');
  assert.deepEqual(c.calls.at(-1), ['open', 'https://t.me/someone']);
  await c.navigator.share({ text: 'XAUCORE', url: 'https://www.xaucore.pro/' });
  assert.deepEqual(c.calls.at(-1), ['share', 'XAUCORE\nhttps://www.xaucore.pro/']);
  await c.navigator.clipboard.writeText('W01507396USD');
  assert.deepEqual(c.calls.at(-1), ['copy', 'W01507396USD'], 'the WebView\'s clipboard may refuse; the app\'s does not');
  const before = c.calls.length;
  assert.equal(c.xcApp('nope'), false, 'an unknown call is refused, not thrown');
  assert.equal(c.calls.length, before);
});

test('in the app the exit «Да» closes the app, and the back walk counts it as installed', () => {
  const yes = upto('  sc.querySelector(\'[data-x="yes"]\').onclick = () => {', '\n  };');
  assert.ok(yes.indexOf('if(xcApp("exit")) return;') > 0 && yes.indexOf('if(xcApp("exit")) return;') < yes.indexOf('window.close()'));
  assert.match(html, /const BACK_SA = !!\(\(window\.matchMedia && matchMedia\("\(display-mode: standalone\)"\)\.matches\) \|\| navigator\.standalone \|\| BACK_TWA \|\| XC_APP\);/);
  assert.match(java, /if \(web\.canGoBack\(\)\) web\.goBack\(\);\s*else finish\(\);/, 'back goes to the page first');
  const setLang = upto('function setLang(v, redraw){', '\n}');
  assert.ok(setLang.includes('xcApp("lang", v);'));
});
