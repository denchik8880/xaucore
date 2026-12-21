// The owner's press on glass (html.lgnew, 2026-12-20), as filmed on the user's iOS 26 video: the glass sinks under the finger,
// hangs on it like a drop on a rubber band, reaches out for its neighbour through a round neck and springs back past its size.
// The real functions run in a small model of the page; everyone else's press must stay exactly as it was.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8").replaceAll("\r\n", "\n");
function section(start, end){
  const a = html.indexOf(start), b = html.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, "source section exists: " + start);
  return html.slice(a, b);
}
function fn(name){
  const a = html.indexOf("function " + name + "(");
  assert.ok(a >= 0, "function exists: " + name);
  const b = html.indexOf("\n}", a);
  return html.slice(a, b + 2);
}
const css = html;

class El {
  constructor(cls, w, h){ this.cls = new Set(cls.split(" ")); this.w = w; this.h = h; this.isConnected = true; this.vars = new Map();
    const self = this;
    this.style = { setProperty(k, v){ self.vars.set(k, v); }, getPropertyValue(k){ return self.vars.get(k) || ""; }, removeProperty(k){ self.vars.delete(k); } };
    this.classList = { contains: c => self.cls.has(c), add: c => self.cls.add(c), remove: c => self.cls.delete(c) }; }
  matches(sel){ return sel.split(",").some(s => { s = s.trim(); return s.startsWith(".") && !s.includes(" ") && s.slice(1).split(".").every(c => this.cls.has(c)); }); }
}

function engine(owner){
  const ctx = {
    Math, innerWidth: 412,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    MO: { soft: false, dt0: 1 / 60, sp: (v, x, to, p, dt) => v + (-p.k * (x - to) - 2 * Math.sqrt(p.k) * p.z * v) * dt,
          steps: dt => Math.max(1, Math.ceil(dt * 240 - 1e-6)) },
    lgLite: () => false, lgNewOn: () => owner, glassOn: () => true, lgFeat: () => null,
    glassCancel: b => { ctx._glass.delete(b); b._gs = null; }, glassMilk(){}, glassPaintSample(){}, lqgFlush(){}, glassKick(){},
  };
  vm.createContext(ctx);
  vm.runInContext([
    section("const LG_CALM = ", "\n"),
    section("const LG_PRESS = ", "let _glassRaf = 0;"),
    fn("glassKind"), fn("glassAim"), fn("glassFrame"),
    "this._glass = _glass;"
  ].join("\n"), ctx);
  return ctx;
}
// a press on b at its centre (rect at 0,0); frames of 1/60 s
function press(ctx, b){
  const g = { p: 0, pv: 0, ox: 0, oy: 0, vx: 0, vy: 0, m: 0, t: 0, w: b.w, h: b.h, r: { left: 0, top: 0, width: b.w, height: b.h } };
  ctx.glassKind(b, g);
  b._gs = g; g.down = true; g.up = false; g.x0 = b.w / 2; g.y0 = b.h / 2;
  ctx.glassAim(g, g.x0, g.y0);
  ctx._glass.add(b);
  let now = 1000;
  return { g, run(ms, fx, fy){ const out = []; for(let t = 0; t < ms; t += 1000 / 60){ if(fx != null) ctx.glassAim(g, fx, fy); now += 1000 / 60; ctx.glassFrame(now); if(b._gs) out.push({ p: g.p, ox: g.ox, oy: g.oy, sx: g.sx, sy: g.sy }); } return out; } };
}

test("the owner's press sinks the glass ~8 % instead of swelling it, and everyone else's still swells", () => {
  for(const owner of [true, false]){
    const ctx = engine(owner), b = new El("iconbtn", 40, 40), t = press(ctx, b);
    t.run(300);
    if(owner){
      assert.ok(Math.abs(t.g.sx - .92) < .003 && Math.abs(t.g.sy - .92) < .003, "a round button sinks to 0.92: " + t.g.sx);
      assert.equal(b.vars.has("--pcx"), false, "the owner's label rides with its glass (no counter-move written)");
      assert.equal(b.vars.get("--pcscale"), "1.0000 1.0000", "a round button's label sinks with it");
    }else{
      assert.ok(Math.abs(t.g.sx - 1.082) < .003, "everyone else's round button swells 8.2 %: " + t.g.sx);
      assert.ok(b.vars.has("--pcx") && b.vars.has("--pcscale"), "everyone else's label parallax is written");
    }
  }
  // a long capsule sinks by the same pixels as a circle of its height, not by its length
  const ctx = engine(true), cap = new El("wl-search", 256, 44), t = press(ctx, cap);
  t.run(300);
  assert.ok(Math.abs(t.g.sy - .92) < .003 && t.g.sx > .98, "the capsule: " + t.g.sx + " × " + t.g.sy);
  // its text is not squashed: it sinks by one even scale, the mean of the two
  const [kx, ky] = cap.vars.get("--pcscale").split(" ").map(Number), even = (t.g.sx + t.g.sy) / 2;
  assert.ok(Math.abs(kx * t.g.sx - even) < 1e-3 && Math.abs(ky * t.g.sy - even) < 1e-3, "label scale " + kx + " " + ky);
});

test("the owner's glass hangs on the finger: soft, lagging, bounded, stretched along the pull", () => {
  const ctx = engine(true), b = new El("iconbtn", 40, 40), t = press(ctx, b);
  t.run(250);
  const L = t.g.Lx;
  assert.ok(Math.abs(L - 6.4) < 1e-9, "the pull is 16 % of the short side: " + L);
  // the finger jumps 120 px to the right: the glass lags (not there in 50 ms), then rests within its pull
  const f = t.run(800, 20 + 120, 20);
  const at50 = f[2], end = f.at(-1);
  assert.ok(at50.ox < .6 * end.ox, "it lags the finger: " + at50.ox + " of " + end.ox);
  assert.ok(end.ox > .95 * L && end.ox <= L + 1e-6 && Math.abs(end.oy) < 1e-6, "it rests at its pull: " + end.ox);
  assert.ok(end.sx > end.sy && end.sx < .92 * 1.06 && end.sy > .92 * .97, "drawn out along the pull: " + end.sx + " × " + end.sy);
  // the reach: a finger one button away gives about 3/4 of the pull
  const g2 = press(engine(true), new El("iconbtn", 40, 40));
  g2.run(200); const near = g2.run(900, 20 + 36, 20).at(-1);
  assert.ok(near.ox > .7 * L && near.ox < .8 * L, "a button away: " + near.ox);
});

test("let go, the owner's glass springs past its size and back; a touch the page took to scroll goes back calmly", () => {
  for(const calm of [false, true]){
    const ctx = engine(true), b = new El("iconbtn", 40, 40), t = press(ctx, b);
    t.run(300);
    t.g.down = false; t.g.calmUp = calm;
    const f = t.run(1200);
    const minP = Math.min(...f.map(s => s.p)), peak = Math.max(...f.map(s => s.sx));
    if(calm) assert.ok(minP > -.08, "no bounce after a pan: " + minP);
    else{
      assert.ok(minP < -.15 && minP > -.3, "it overshoots its size (the video: +2-3 %): " + minP);
      assert.ok(peak > 1.012 && peak < 1.03, "peak scale " + peak);
      const tPeak = f.findIndex(s => s.p === minP) / 60;
      assert.ok(tPeak > .12 && tPeak < .3, "the peak comes at ~0.2 s: " + tPeak);
    }
    assert.equal(b._gs, null, "it comes to rest and lets go");
  }
});

test("«Мой cTrader»'s big plates light up but stay where they are; calm and quiet surfaces are untouched", () => {
  const ctx = engine(true);
  for(const cls of ["mc-tile", "mc-link", "mc-bal"]){
    const plate = new El(cls, 372, 120), t = press(ctx, plate);
    const f = t.run(600, 186 + 80, 60);
    assert.equal(t.g.nu, false, cls);
    assert.ok(f.every(s => s.ox === 0 && s.oy === 0), "the plate does not follow the finger: " + cls);
  }
  // «Поделиться статистикой» is no plate but a capsule of glass: it hangs on the finger as the rest (a wide bar: half the pull)
  const pill = new El("mc-pill", 372, 52), tp = press(ctx, pill);
  assert.equal(tp.g.nu, true, "the share capsule answers the finger");
  const row = new El("wl-row", 412, 120), r = press(ctx, row);
  assert.equal(r.g.nu, false, "a row keeps its quiet press");
  const seg = new El("seg", 90, 34); seg.matches = sel => sel.includes(".seg button");
  const s = press(ctx, seg);
  assert.equal(s.g.calm, true);
  assert.equal(s.g.nu, false);
});

test("a join: the owner's approach reaches out and hands over to one body by its neck; everyone else's is unchanged", () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext([section("const lqS = ", "\n"), "const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));", fn("lqgApproach"), "this.A = lqgApproach;"].join("\n"), ctx);
  const pair = { gap: 10 };
  assert.equal(ctx.A(pair, 11, 21, true), null, "never at rest");
  const far = ctx.A(pair, 7.9, 21, true), out = ctx.A(pair, 6.3, 21, true), close = ctx.A(pair, 4.5, 21, true);
  assert.ok(far && far.t === 0 && far.weight > 0 && far.weight < .4 && far.pull > 0, "reaching out, no neck yet: " + JSON.stringify(far));
  // as on the video, the facing ends draw out toward each other (one outline, the members' ends handed over) before a neck
  assert.ok(out.t === 0 && out.draw === 1 && out.pull > 1.2 && out.weight < 1, "drawn out, still apart: " + JSON.stringify(out));
  assert.ok(close.t > .4 && close.t < .9 && close.weight === 1 && close.draw === 1 && close.soft === 1, "a neck, one body: " + JSON.stringify(close));
  assert.ok(close.pull < .1 * out.pull, "the drawn-out ends go back into the neck (no second rim inside the joined glass)");
  // everyone else's: the Codex values
  assert.equal(ctx.A(pair, 5, 21), null);
  const old = ctx.A(pair, 1, 21);
  assert.deepEqual(Object.keys(old).sort(), ["draw", "pull", "t", "weight"]);
  assert.ok(Math.abs(old.weight - .8788) < 1e-3 && old.t > 0, JSON.stringify(old));
});

test("the owner's neck is a round fillet touching both ends with the waist it was asked for", () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fn("lqgFillet") + "\nthis.F = lqgFillet;", ctx);
  for(const [gap, n] of [[4, 2], [2.4, 9], [0, 9], [-3, 9], [6, 12]]){
    const r = 19, D = 2 * r + gap, [x1, y1, x2, y2, R] = ctx.F(0, 0, r, r, D, 0, r, r, n);
    // the fillet's centre is R + r from both ends' centres, above the line between them
    const fx = D / 2, fy = -Math.sqrt((r + R) ** 2 - (D / 2) ** 2);
    assert.ok(Math.abs(Math.hypot(x1, y1) - r) < 1e-6 && Math.abs(Math.hypot(x2 - D, y2) - r) < 1e-6, "on both ends");
    assert.ok(Math.abs(Math.hypot(x1 - fx, y1 - fy) - R) < 1e-6 && Math.abs(Math.hypot(x2 - fx, y2 - fy) - R) < 1e-6, "tangent to the fillet");
    assert.ok(Math.abs((-fy - R) - n) < 1e-4 || (gap < 0 && R < .02), "the waist: " + (-fy - R) + " for " + n);
    assert.ok(y1 < 0 && y2 < 0 && Math.abs(x1 + x2 - D) < 1e-6, "symmetric, on the top side");
  }
  // the outline's other side (right to left) runs below the line
  const [, y1b] = ctx.F(40, 0, 19, 19, 0, 0, 19, 19, 9);
  assert.ok(y1b > 0);
});

test("an outline with the owner's link draws the fillet (one loop, no corner commands); without it, the old bridge", () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext([fn("lqgFillet"), fn("lqgContour"), "this.C = lqgContour;"].join("\n"), ctx);
  const box = (cx) => ({ cx, cy: 22, hw: 21, hh: 21, r: 21, sx: .95, sy: .9 });
  const soft = ctx.C([box(21), box(66)], [{ t: .6, pull: .8, soft: 1 }, 0], true);
  assert.equal((soft.match(/M/g) || []).length, 1);
  assert.ok(!/NaN/.test(soft) && soft.endsWith("Z"));
  assert.equal((soft.match(/C/g) || []).length, 0, "no cubic bridge");
  assert.ok((soft.match(/ 0 0 0 /g) || []).length === 2, "two concave fillet arcs");
  const old = ctx.C([box(21), box(66)], [{ t: .6, pull: .8 }, 0], true);
  assert.equal((old.match(/C/g) || []).length, 4, "everyone else's: two cubic halves a side");
});

test("the owner's glass keeps the finger whichever way it goes (no browser pan takes it), only under html.lgnew", () => {
  const rules = css.match(/:root\.lgnew\[data-glass="on"\][^{]*\{touch-action:[^}]*\}/g) || [];
  const none = rules.find(r => r.endsWith("{touch-action:none}")), pany = rules.find(r => r.includes("touch-action:pan-y pinch-zoom"));
  assert.ok(none && pany, "both owner touch-action rules exist");
  for(const sel of [".wl-logo", ".wl-search", ".ab-bal", ".fabnew", ".bignew", ".sheet .close", ".lw-bar button", "body.route-chart .chtrade :is(.cht,.cht-lot)", ".chartbox:not(.sub) :is(.chfs,.chlast)"])
    assert.ok(none.includes(sel), "no pan on " + sel);
  for(const sel of [".mc-act", ".mc-acsel", ".mc-pill", ".ot-go", ".btn"]) assert.ok(pany.includes(sel), "a sideways drag keeps " + sel);
  assert.ok(!/mc-tile|mc-link|mc-bal/.test(pany + none), "the big plates keep the page's pan");
  // the final review's last ones: the instrument page's sell / buy and lot caret, the alerts, «Добавить инструмент», the toggles
  const last = rules.find(r => r.includes(".ctp-cap"));
  assert.ok(last && last.endsWith("{touch-action:pan-y pinch-zoom}"), "the last glass buttons keep a sideways drag");
  for(const sel of [".ctp-cap", ".ctp-px", ".ctp-caret-btn", ".pa-chip", ".pa-bell", ".pa-all", ".wl-addbtn", ".wl-head .ic[data-act]", ".pill-toggle button", ".seg:not(.seg-drag) button"])
    assert.ok(last.includes(sel), "pan-y on " + sel);
  assert.ok(!/seg-drag\)? button|\.seg\.seg-drag/.test(last.replace(".seg:not(.seg-drag) button", "")), "the segmented drops keep their own gesture");
  // everyone else's rules are the old ones
  assert.ok(css.includes(':root[data-glass="on"]:not([data-lgoff~="headers"]) :is(.ab-bal,.wl-search,.wl-logo){touch-action:pan-y pinch-zoom}'));
  assert.ok(css.includes(':root[data-glass="on"]:not([data-lgoff~="tradebar"]) :is(.cht,.cht-lot){touch-action:pan-y pinch-zoom}'));
});

// The final review (2026-12-20/21, dark and Aurora): joined glass showed a SECOND RIM - the pressed member's own light (.lg-milk:
// its inset rim and lit disc) inside the one body, and beside the drawn-out outline while the pair reached out; the trade
// bar's pressed half drew its own capsule inside the bar. The owner's light leaves the facing end; everyone else's as before.
test("the owner's joined glass is one body: the pressed light leaves its facing end, the trade bar's half has no rim of its own", () => {
  const owner = css.match(/:root\.lgnew\[data-glass="on"\] :is\(\.wl-topbar,\.appbar,\.mini-tools,\.ot-steps,\.lw-bar\) \.pressing\.lq-on[^{]*>\.lg-milk\{[^}]*\}/g) || [];
  assert.equal(owner.length, 4, "the stops, and one mask per facing side (start / end / both)");
  assert.ok(owner[0].includes("--lc-inner:calc(var(--lc-pad,0px) + var(--lc-r));--lc-outer:calc(var(--lc-pad,0px) + var(--lc-r)*1.5)"),
    "clear from the end to the cap's centre, back to full across another half radius");
  for(const r of owner.slice(1)){
    assert.ok(/var\(--lc-(start|end)-m,var\(--lc-(start|end),#000\)\)/.test(r), "its own (faster) fade, the rim's as the fallback: " + r.slice(0, 120));
    assert.equal((r.match(/-webkit-mask-image:/g) || []).length, 1); assert.equal((r.match(/(^|[;{])\s*mask-image:/g) || []).length, 1);
  }
  assert.ok(owner[1].includes(".lq-prev:not(.lq-next)") && !owner[1].includes("--lc-end"), "a start-side join masks its start alone");
  assert.ok(owner[2].includes(".lq-next:not(.lq-prev)") && !owner[2].includes("--lc-start"), "an end-side join masks its end alone");
  assert.ok(owner[3].includes("min(var(--lc-inner),50%)") && owner[3].includes("max(calc(100% - var(--lc-inner)),50%)"), "both sides: each owns its half");
  // the trade bar's halves (one capsule): the owner's pressed face is light alone, feathered, the bar's rim the only one
  const tb = css.match(/:root\.lgnew\[data-glass="on"\] \.chtrade \.cht\.pressing>\.lg-milk\{[^}]*\}/);
  assert.ok(tb && tb[0].includes("box-shadow:none") && tb[0].includes("mask-composite:intersect") && tb[0].includes("-webkit-mask-composite:source-in"), "the trade bar face");
  // everyone else's: the old rules, untouched
  assert.ok(css.includes(':root[data-glass="on"] .pressing.lq-on>.lg-milk{\n  --lc-inner:0px;--lc-outer:calc(var(--lc-r)*1.5);'));
  assert.ok(css.includes(':root[data-glass="on"] .cht.pressing>.lg-milk{translate:var(--pdx,0px) var(--pdy,0px);scale:var(--psx,1) var(--psy,1);border-radius:24px}'));
  assert.ok(css.includes('.lq-on>:is(.lq-depth,.lg-milk,.lq-lens,.lg-sample){\n  --lc-inner:calc(var(--lc-pad,0px) + var(--lc-r)*.65);'));
});

test("the owner's light hands its facing end over as the square of the rim's fade; everyone else writes no such value", () => {
  const draw = fn("lqgDraw"), a = draw.indexOf("const side = (link,cls,prop) => {"), b = draw.indexOf("\n      };", a);
  assert.ok(a > 0 && b > a, "lqgDraw's side()");
  const make = nu => {
    const vars = new Map(), cls = new Set();
    const el = { style: { setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k), getPropertyValue: k => vars.get(k) || "" },
      classList: { toggle: (c, on) => on ? cls.add(c) : cls.delete(c) } };
    const side = new Function("el", "G", draw.slice(a, b + 9) + "\nreturn side;")(el, { nu });
    return { el, vars, cls, side };
  };
  for(const nu of [true, false]){
    const t = make(nu);
    t.side({ draw: .5 }, "lq-next", "--lc-end");
    assert.equal(t.vars.get("--lc-end"), "rgba(0,0,0,0.500)", "the rim's fade as before");
    assert.equal(t.vars.get("--lc-end-m"), nu ? "rgba(0,0,0,0.250)" : undefined, nu ? "the owner's light: the square" : "everyone else: none");
    t.side({ draw: .9 }, "lq-next", "--lc-end");
    if(nu) assert.equal(t.vars.get("--lc-end-m"), "rgba(0,0,0,0.010)");
    t.side({ draw: 1 }, "lq-next", "--lc-end");
    assert.ok(!t.vars.has("--lc-end") && !t.vars.has("--lc-end-m") && t.cls.has("lq-next"), "drawn out: the class's transparent end for both");
    t.side({ draw: .3 }, "lq-prev", "--lc-start"); t.side(0, "lq-prev", "--lc-start");
    assert.ok(!t.vars.has("--lc-start") && !t.vars.has("--lc-start-m") && !t.cls.has("lq-prev"), "no link: nothing left");
  }
  // let go of the join: lqgGive takes them away with the rest
  const give = fn("lqgGive");
  assert.ok(give.includes('el.style.removeProperty("--lc-start-m"); el.style.removeProperty("--lc-end-m");'));
});
