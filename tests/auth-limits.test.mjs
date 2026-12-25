// 2026-12-19, user: «проверь ... никто не может ли угадать чей-то пароль». Before: 30 wrong passwords in 1.2 s, then the
// right one passed; reset codes could be asked every minute forever; the owner key had no count at all.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// never the project's DB, network or mail service
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "xaucore-limits-"));
process.env.TURSO_DATABASE_URL = "file:" + path.join(temp, "test.db").replaceAll("\\", "/").replaceAll("#", "%23");
delete process.env.TURSO_AUTH_TOKEN;
process.env.RESEND_API_KEY = "test-only";
process.env.OWNER_KEY = "test-owner-key-not-real-0123456789";
globalThis.fetch = async () => ({ ok: true });          // (the "letter" goes nowhere)

const { db, ensureSchema } = await import("../api/_lib/db.js");
const { hashPw, newSalt } = await import("../api/_lib/auth.js");
const { netOf, RULES } = await import("../api/_lib/limit.js");
const { default: login } = await import("../api/auth/login.js");
const { default: register } = await import("../api/auth/register.js");
const { default: forgot } = await import("../api/auth/forgot.js");
const { default: reset } = await import("../api/auth/reset.js");
const { default: owner } = await import("../api/owner.js");
await ensureSchema();
after(async () => { db.close(); await fs.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });

const clock = Date.now;
let shift = 0;
Date.now = () => clock() + shift;
const later = ms => { shift += ms; };

async function fixture() {
  shift = 0;
  await db.batch(["DELETE FROM auth_tries", "DELETE FROM sessions", "DELETE FROM pw_resets", "DELETE FROM users"], "write");
  const salt = newSalt();
  await db.execute({ sql: "INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)",
                     args: ["user", "test@example.invalid", hashPw("right-password", salt), salt, Date.now()] });
}
async function call(handler, method, body, ip = "198.51.100.7") {
  const result = { status: 0, body: null, cookie: null };
  const res = { setHeader(k, v) { if (k === "Set-Cookie") result.cookie = v; }, status(code) { result.status = code; return this; }, json(b) { result.body = b; return this; } };
  await handler({ method, body, query: {}, headers: { "x-real-ip": ip, host: "localhost:8777" } }, res);
  return result;
}
const signIn = (password, ip) => call(login, "POST", { email: "test@example.invalid", password }, ip);

test("five wrong passwords close the account's sign-in, even for the right one", async () => {
  await fixture();
  for (let i = 0; i < 5; i++) assert.equal((await signIn("guess" + i)).status, 401);
  const closed = await signIn("right-password");
  assert.equal(closed.status, 429);
  assert.ok(closed.body.wait > 50 && closed.body.wait <= 60, "about a minute: " + closed.body.wait);
  // (another address changes nothing: the account itself is closed)
  assert.equal((await signIn("right-password", "203.0.113.9")).status, 429);
  later(61000);
  assert.equal((await signIn("right-password")).status, 200);
});

test("the waits double after the free tries and stop at 30 minutes", async () => {
  await fixture();
  for (let i = 0; i < 5; i++) await signIn("guess" + i);
  const waits = [];
  for (let k = 0; k < 7; k++) {
    const w = (await signIn("nope")).body.wait;
    waits.push(Math.round(w / 60));
    later(w * 1000 + 10);
    assert.equal((await signIn("guess-again")).status, 401);   // the one try after the wait goes through...
  }
  assert.deepEqual(waits, [1, 2, 4, 8, 16, 30, 30]);             // ...and closes it twice as long
});

test("parallel guesses are counted one by one", async () => {
  await fixture();
  const replies = await Promise.all(Array.from({ length: 20 }, (_, i) => signIn("burst" + i)));
  assert.equal(replies.filter(r => r.status === 401).length, 5);
  assert.equal(replies.filter(r => r.status === 429).length, 15);
});

test("a right password clears the account's count: an owner's typos never pile up", async () => {
  await fixture();
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 4; i++) assert.equal((await signIn("typo" + i)).status, 401);
    assert.equal((await signIn("right-password")).status, 200);
  }
});

test("one network address may not spray a password over many accounts", async () => {
  await fixture();
  for (let i = 0; i < RULES.authIp.free; i++) {
    assert.equal((await call(login, "POST", { email: `nobody${i}@example.invalid`, password: "123456" })).status, 401);
  }
  assert.equal((await call(login, "POST", { email: "nobody-more@example.invalid", password: "123456" })).status, 429);
  // registration counts on the same address
  assert.equal((await call(register, "POST", { email: "fresh@example.invalid", password: "fresh-password" })).status, 429);
  // another address is not touched, and the real owner of the account still gets in from theirs
  assert.equal((await signIn("right-password", "192.0.2.44")).status, 200);
});

test("an address with no account answers like one with an account", async () => {
  await fixture();
  for (const email of ["test@example.invalid", "nobody@example.invalid"]) {
    assert.equal((await call(forgot, "POST", { email })).status, 200);
    const again = await call(forgot, "POST", { email });
    assert.equal(again.status, 429);
    assert.equal(again.body.error, "Код уже отправлен — подождите минуту");
  }
});

test("five reset codes a day an address, then a day's wait", async () => {
  await fixture();
  for (let i = 0; i < 5; i++) { assert.equal((await call(forgot, "POST", { email: "test@example.invalid" })).status, 200); later(61000); }
  const sixth = await call(forgot, "POST", { email: "test@example.invalid" });
  assert.equal(sixth.status, 429);
  assert.equal(sixth.body.error, "Слишком много писем с кодом");
  assert.ok(sixth.body.wait > 23 * 3600, "about a day: " + sixth.body.wait);
  // 5 codes × 5 tries = at most 25 guesses a day at a million codes
  assert.equal(RULES.mailEmail.free * 5, 25);
});

test("a letter that never went out does not count: five failures leave the day's five letters (2026-12-24)", async () => {
  await fixture(); const sent = globalThis.fetch; const warn = console.error; console.error = () => {};
  try {
    globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => "down", json: async () => ({}) });
    for (let i = 0; i < 7; i++) { const r = await call(forgot, "POST", { email: "test@example.invalid" }); assert.equal(r.status, 502, "try " + i + ": " + JSON.stringify(r.body)); later(61000); }
    assert.equal(Number((await db.execute("SELECT count(*) n FROM pw_resets")).rows[0].n), 0, "no code is left of them");
  } finally { globalThis.fetch = sent; console.error = warn; }
  for (let i = 0; i < 5; i++) { assert.equal((await call(forgot, "POST", { email: "test@example.invalid" })).status, 200, "letter " + i); later(61000); }
  assert.equal((await call(forgot, "POST", { email: "test@example.invalid" })).status, 429, "and the sixth waits as before");
});

test("a network address sends at most 20 letters a day", async () => {
  await fixture();
  for (let i = 0; i < 20; i++) assert.equal((await call(forgot, "POST", { email: `other${i}@example.invalid` })).status, 200);
  assert.equal((await call(forgot, "POST", { email: "other-more@example.invalid" })).status, 429);
  // (the refused one still took its address's minute: a burst never spends the day's five)
  assert.equal((await call(forgot, "POST", { email: "other-more@example.invalid" }, "192.0.2.80")).status, 429);
  assert.equal((await call(forgot, "POST", { email: "other-last@example.invalid" }, "192.0.2.80")).status, 200);
});

test("a done reset opens a sign-in closed by someone else's guesses", async () => {
  await fixture();
  for (let i = 0; i < 5; i++) await signIn("attacker" + i, "203.0.113.66");
  assert.equal((await signIn("right-password")).status, 429);
  const code = "123456", salt = newSalt();
  await db.execute({ sql: "INSERT INTO pw_resets(email,user_id,code_hash,salt,expires_at,sent_at,tries) VALUES(?,?,?,?,?,?,0)",
                     args: ["test@example.invalid", "user", hashPw(code, salt), salt, Date.now() + 600000, Date.now()] });
  assert.equal((await call(reset, "POST", { email: "test@example.invalid", code, password: "brand-new-pass" })).status, 200);
  assert.equal((await signIn("brand-new-pass")).status, 200);
});

test("the owner key: five tries an address, then a wait, the right key too", async () => {
  await fixture();
  for (let i = 0; i < 5; i++) assert.equal((await call(owner, "POST", { key: "wrong" + i })).status, 401);
  const closed = await call(owner, "POST", { key: process.env.OWNER_KEY });
  assert.equal(closed.status, 429);
  assert.equal(closed.cookie, null);
  assert.equal((await call(owner, "POST", { key: process.env.OWNER_KEY }, "192.0.2.5")).status, 200);
  later(61000);
  const ok = await call(owner, "POST", { key: process.env.OWNER_KEY });
  assert.equal(ok.status, 200);
  assert.match(ok.cookie, /^xc_owner=/);
});

test("no raw address or email is stored with the counts", async () => {
  await fixture();
  await signIn("x", "198.51.100.200");
  await call(forgot, "POST", { email: "nobody@example.invalid" }, "198.51.100.200");
  const keys = (await db.execute("SELECT key FROM auth_tries")).rows.map(r => String(r.key)).join(" ");
  assert.ok(keys.length > 0);
  assert.ok(!/198\.51|example|@/.test(keys), keys);
});

test("an IPv6 caller counts by its /64", () => {
  assert.equal(netOf("2a02:2378:1050:ab12:1:2:3:4"), netOf("2a02:2378:1050:ab12:ffff::9"));
  assert.notEqual(netOf("2a02:2378:1050:ab12::1"), netOf("2a02:2378:1050:ab13::1"));
  assert.equal(netOf("::ffff:203.0.113.5"), "203.0.113.5");
});

test("the screen says how long to wait, in every language", async () => {
  const html = await fs.readFile(new URL("../public/index.html", import.meta.url), "utf8");
  for (const s of ["Слишком много попыток. Попробуйте через {0} мин", "Слишком много писем с кодом. Попробуйте через {0} ч"]) {
    const row = new RegExp('^"' + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '":\\[("[^"]+",?){4}\\],$', "m");
    assert.match(html, row);
  }
  assert.match(html, /screenAuth\(authErrText\(e\), "err"\)/);
  assert.match(html, /e && e\.status === 429 \? authErrText\(e\) : e && !e\.status \? L\(e\.message \|\| "Нет связи с сервером"\) : L\("Неверный ключ"\)/);
  // a hidden mirror asks every 30 s
  assert.match(html, /if\(typeof document !== "undefined" && document\.hidden\)\{ const t = Date\.now\(\); if\(Math\.abs\(t - \(XC\._pollHidAt \|\| 0\)\) < 30000\) return;/);
  // and every message the routes send has its words in the other languages
  for (const s of ["Слишком много попыток входа", "Слишком много писем с кодом", "Слишком много попыток"]) assert.ok(html.includes('\n"' + s + '":["'), s);
});
