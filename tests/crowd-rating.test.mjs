// THE RANKING AND THE TRADERS, SAID OUT (user 2026-12-23: «продумай логику трейдеров … непонятно они торгуют как-то, так же мой
// рейтинг тоже непонятно, в целом непонятно как работает рейтинг»). The crowd's kernel alone on a made-up market: its weeks and
// months are the calendar's, a place takes closed deals, every deal remembers how it was made, a waiting trader says what for.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const sec = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const ctx = vm.createContext({ Math, console, Date });
vm.runInContext(sec('function crowdKernel(OPT) {', '/* ---- who the clients are') + sec('const CROWD_OPT = ', 'const CROWD_N0 = ') + '\nObject.assign(this, { crowdKernel, CROWD_OPT });', ctx);
const DAY = 86400000, CS = [100, 100000, 1];

// days of a choppy market, each ending at midnight UTC as the app's do; weekends are not traded
function play(K, days, t, on = () => {}, st = { x: 99, g: 4500, e: 1.1, b: 15000 }) {
  const r = () => { st.x = (Math.imul(st.x, 1664525) + 1013904223) >>> 0; return st.x / 4294967296; };
  for (let d = 0; d < days; d++) {
    const g0 = st.g; let drift = (r() - .5) * .02;
    for (let k = 0; k < 2880; k++) {
      t += 30000; if (k % 240 === 0) drift = (r() - .5) * .05;
      st.g += (r() - .5) * 2.2 + drift; st.e += (r() - .5) * .00012; st.b += r() < .002 ? 30 : -.05;
      K.observe(t, 0, st.g + .3, st.g - .3, st.g + .5, st.g - .1, st.g - .1, st.g + .1, 0);
      K.observe(t, 1, st.e + 2e-5, st.e - 2e-5, st.e + 3e-5, st.e - 1e-5, st.e - 1e-5, st.e + 1e-5, 0);
      K.observe(t, 2, st.b, st.b, st.b + 1, st.b + 1, st.b, st.b + 1, 0);
      K.evaluate(t, 0, { to: Infinity, id: 0 });
    }
    K.endOfDay(t, st.g / g0 - 1); K.dayMark(d + 1, t); on(d, t);
    if (new Date(t).getUTCDay() === 6) t += 2 * DAY;                 // Friday is over: Monday
  }
  return t;
}
const make = (o = {}) => ctx.crowdKernel(Object.assign({}, ctx.CROWD_OPT, { seed: 31, N0: 260, cap: 400, ramp: null, growth: '' }, o));
let _k = null;
const shared = () => _k || (_k = (() => { const K = make(), t0 = Date.UTC(2027, 0, 11); K.init(t0); K.startFresh(t0); const need = []; const t = play(K, 9, t0, () => need.push([0, 1, 2].map(p => K.need(p)))); return { K, t, need }; })());

test('a week begins on Monday and a month on its first trading day, whatever day the count of days is on', () => {
  const K = make({ N0: 1 }); K.init(Date.UTC(2027, 0, 27)); K.startFresh(Date.UTC(2027, 0, 27));
  const need = (t, seq) => { K.dayMark(seq, t); return [K.need(0), K.need(1), K.need(2)]; }, at = (m, d) => Date.UTC(2027, m, d);
  // (the first mark only learns the date: the count's own rule, every 5th and 21st day)
  assert.deepEqual(need(at(0, 28), 3), [2, 2, 2], 'Thursday'); assert.deepEqual(need(at(0, 29), 4), [3, 3, 3], 'Friday');
  assert.deepEqual(need(at(0, 30), 5), [1, 1, 4], 'Friday is over: Monday the 1st - a new week and a new month at once');
  assert.deepEqual(need(at(1, 2), 6), [2, 2, 5], 'Tuesday'); assert.deepEqual(need(at(1, 3), 7), [3, 3, 6]); assert.deepEqual(need(at(1, 4), 8), [3, 4, 7]); assert.deepEqual(need(at(1, 5), 9), [3, 5, 8]);
  assert.deepEqual(need(at(1, 6), 10), [1, 6, 9], 'the next Monday: the week alone');
  // a day that turns a little before midnight belongs to the day that begins
  assert.deepEqual(need(Date.UTC(2027, 1, 8, 22, 30), 11), [2, 7, 10]); assert.deepEqual(need(Date.UTC(2027, 1, 9, 22, 30), 12)[2], 10, 'never more than ten');
});

test('a place is earned: the ranked ones by return, then those with too few closed deals; the count of the better ones agrees', () => {
  const { K, need } = shared();
  assert.deepEqual(need.slice(0, 6).map(n => n[0]), [2, 3, 3, 3, 1, 2], 'from Tuesday: one more a day, three at most');
  for (const per of [0, 1, 2]) for (const f of [0, 1]) {
    const L = K.rank(per, f, false, 0, 1e6), W = K.rank(per, f, true, 0, 1e6), q = L.rows.filter(r => r[4]), out = L.rows.filter(r => !r[4]);
    assert.equal(L.n, q.length); assert.equal(L.m, L.rows.length); assert.equal(L.need, K.need(per)); assert.ok(q.length > 20);
    assert.ok(q.every(r => r[5] >= L.need) && out.every(r => r[5] < L.need), 'by the closed deals of the period');
    assert.deepEqual(L.rows.slice(0, q.length), q, 'the ranked first');
    for (const [rows, s] of [[L, 1], [W, -1]]) for (const g of [rows.rows.filter(r => r[4]), rows.rows.filter(r => !r[4])]) for (let k = 1; k < g.length; k++) assert.ok(s * (g[k - 1][1] - g[k][1]) >= 0);
    const mid = q[q.length >> 1], A = K.above(per, f, K.retOf(K.slotOf(mid[0]), per)); assert.equal(A.n, q.length); const exact = r => K.retOf(K.slotOf(r[0]), per); assert.equal(A.above, q.filter(r => exact(r) > exact(mid)).length);
    const B = K.boards([[mid[1], mid[1], mid[1]]], 30)[per * 4 + f]; assert.equal(B.n, L.n); assert.equal(B.m, L.m); assert.equal(B.hist.reduce((a, b) => a + b, 0), L.n, 'the bars are of the ranked ones');
    assert.deepEqual(B.top.map(x => x[1]), L.rows.slice(0, Math.min(30, q.length)).map((r, k) => B.top[k][1])); assert.ok(B.top.length <= q.length);
  }
});

test('every deal remembers its open, its prices and why it was closed, and they add up to its result', () => {
  const { K, t } = shared(), why = new Array(7).fill(0); let n = 0;
  for (let i = 0; i < K.top; i++) { const p = K.profile(i); if (!p) continue;
    for (const d of p.deals) { n++; why[d.w]++;
      assert.ok(d.to > 0 && d.to <= d.t && d.t <= t + 60000, 'opened before it was closed'); assert.ok(d.en > 0 && d.ex > 0 && d.w >= 1 && d.w <= 6);
      const gross = d.side * (d.ex - d.en) * d.lots * CS[d.sym], cost = d.lots * (d.sym === 0 ? 12.5 : d.sym === 1 ? 8.5 : 0);
      if (d.t - d.to < 20 * 3600000) assert.ok(Math.abs(gross - cost - d.net) < Math.max(.06, d.lots * 1.2), `${d.side} ${d.lots} of ${d.sym}: ${d.en} → ${d.ex} is ${gross.toFixed(2)}, the result ${d.net}`);
    } }
  assert.ok(n > 400 && why[1] > 50 && why[3] > 50 && why[4] > 20, 'by hand, by the stop and by the target: ' + why);
});

test('a trader says how it trades and what it waits for; the period\'s money is what its return is counted from', () => {
  const { K } = shared(), kinds = new Set();
  for (let i = 0; i < K.top; i++) { const p = K.profile(i); if (!p) continue;
    const [sub, sl, sls, sty, risk, disc, h0, hl] = p.how; assert.ok(sub >= 0 && sub <= 2 && sl <= 1 && sls <= 2 && sty <= 2 && risk > 0 && risk <= 15 && disc >= 0 && disc <= 1 && h0 < 24 && hl >= 1 && hl <= 24);
    assert.equal(p.wait == null, p.pos != null || p.wait == null); if (p.pos) assert.ok(p.pos.to > 0 && p.pos.entry > 0);
    if (p.wait) { kinds.add(p.wait[0]); if (p.wait[0] === 'fade') assert.ok(p.wait[3] < p.wait[1] && p.wait[1] < p.wait[2]); if (p.wait[0] === 'rsi') assert.ok(p.wait[2] < 50 && p.wait[3] > 50); if (p.wait[0] === 'brk') assert.ok(p.wait[1] > p.wait[2]); }
    for (const per of [0, 1]) if (p.ret[per] != null) assert.ok(Math.abs((p.eq - p.base[per] - p.flow[per]) / Math.max(.01, p.base[per] + Math.max(0, p.flow[per])) - p.ret[per]) < 1e-6);
    assert.ok(p.days[0] <= 4 && p.ring.length >= p.days[0]);
  }
  for (const k of ['rest', 'move']) assert.ok(kinds.has(k), 'seen: ' + [...kinds]);
  assert.ok(kinds.size >= 6, [...kinds].join());
});

test('a snapshot keeps all of it; one from before knows no prices and goes on; the clock and the prices moved take the deals along', () => {
  const { K } = shared(), s = K.snapshot(), A = make(); assert.equal(A.restore(s), true);
  const i = [...Array(K.top).keys()].find(k => { const p = K.profile(k); return p && p.pos && p.deals.length > 3; }), a = K.profile(i), b = A.profile(i);
  assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a))); assert.deepEqual([0, 1, 2].map(p => A.need(p)), [0, 1, 2].map(p => K.need(p)));
  const js = JSON.parse(s.meta); js.lay = js.lay.filter(l => !['dO', 'dEn', 'dEx', 'dW', 'pOm'].includes(l[0])); for (const k of ['mkQ', 'dWk', 'dMo', 'dAll']) delete js[k];
  const O = make(); assert.equal(O.restore({ meta: JSON.stringify(js), buf: s.buf }), true); const o = O.profile(i); assert.equal(o.deals.length, a.deals.length); assert.ok(o.deals.every(d => d.to === 0 && d.en === 0 && d.w === 0)); assert.equal(o.deals[0].net, a.deals[0].net);
  A.shift(3600000); const m = A.profile(i); assert.equal(m.deals[0].to - a.deals[0].to, 3600000); assert.equal(m.pos.to - a.pos.to, 3600000);
  A.translate([100, 0, 0]); A.profile(i).deals.forEach((d, k) => assert.ok(Math.abs(d.en - a.deals[k].en - (d.sym === 0 ? 100 : 0)) < .01 && Math.abs(d.ex - a.deals[k].ex - (d.sym === 0 ? 100 : 0)) < .01));
});

test('the account\'s own weeks and months are the kernel\'s: the same day, the same answer, for a whole year', () => {
  const c = vm.createContext({ Math, Date, DAY_MS: DAY, S: { simClock: 0 } }); vm.runInContext(sec('function dayMarks(o, seq){', '\n}\n') + '\n}\nthis.dayMarks = dayMarks;', c);
  const K = make({ N0: 1 }), t0 = Date.UTC(2027, 0, 1); K.init(t0); K.startFresh(t0); const o = {}; let w = 0, m = 0, seq = 0;
  for (let d = 1; d < 372; d++) { const t = t0 + d * DAY, wd = new Date(t).getUTCDay(); if (wd === 0 || wd === 1) continue;   // (the days that end: Friday's at Saturday's midnight)
    seq++; c.S.simClock = t; const [a, b] = c.dayMarks(o, seq); K.dayMark(seq, t); if (seq === 1) continue;
    assert.equal(K.need(0) === 1, a, new Date(t).toUTCString()); if (b) assert.equal(K.need(1), 1); w += a; m += b; }
  assert.equal(w, 52, 'every Monday but the first, which the first mark only learns'); assert.equal(m, 12);
});
