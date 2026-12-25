/* =========================================================================
   XAUCORE — attempt limits for sign-in, password reset and the owner key
   (2026-12-19, user: «никто не может ли угадать чей-то пароль»).

   Before: a wrong password could be retried without end (30 in 1.2 s, then the
   right one passed), and a new reset code could be asked every minute forever.

   One row a key in `auth_tries`: n attempts since first_at; while `until` is in
   the future the key is closed and nothing behind it is even checked (a
   password is not hashed, a code not compared), so a lock teaches nothing.

   An attempt is TAKEN before the password is checked, in one write: a burst of
   parallel requests cannot all slip past a "check, then count" race.
   A rule: `free` attempts per `window`; the last free one closes the key for
   `base`, every later one for twice as long as the one before, at most `max`.
   The email's key is cleared by a right password (and by a reset), so an
   owner's own typos never pile up; an address's key is not (one's own account
   could otherwise wash a guessing run clean).

   Keys are hashed: no raw IP or address is stored here.
   (lives in _lib/: not a route, so the Hobby plan's 12 functions are untouched)
   ========================================================================= */
import crypto from "node:crypto";
import { db, ensureSchema } from "./db.js";

const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;

export const RULES = {
  // one account's password: 5 tries, then 1, 2, 4 ... 30 minutes between tries
  loginEmail: { free: 5, window: DAY, base: MIN, max: 30 * MIN },
  // one network address over sign-in, registration and reset: spraying one
  // password over many accounts. Generous: a phone network shares addresses.
  authIp: { free: 40, window: 15 * MIN, base: 15 * MIN, max: HOUR },
  // reset codes by mail: one a minute an address - an address with no account too,
  // so the wait doesn't tell who is registered - and 5 an address a day
  mailMin: { free: 1, window: MIN, base: MIN, max: MIN },
  mailEmail: { free: 5, window: DAY, base: DAY, max: DAY },
  // ...and 20 letters a network address a day (a stranger can't flood inboxes)
  mailIp: { free: 20, window: DAY, base: DAY, max: DAY },
  // the owner key: 5 tries, then 1, 2, 4 ... 60 minutes, per network address
  ownerIp: { free: 5, window: DAY, base: MIN, max: HOUR },
};

export const limitKey = (kind, value) =>
  kind + ":" + crypto.createHash("sha256").update("xaucore-limit|" + kind + "|" + String(value)).digest("hex").slice(0, 40);

/** An IPv6 address counts by its /64 (one line hands out the whole block). */
export function netOf(ip) {
  const a = String(ip || "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a);
  if (v4) return v4[1];
  if (!a.includes(":")) return a || "unknown";
  const [head, tail] = a.split("::");
  const h = head ? head.split(":") : [], t = tail != null && tail !== "" ? tail.split(":") : [];
  const groups = tail == null ? h : h.concat(Array(Math.max(0, 8 - h.length - t.length)).fill("0"), t);
  return groups.slice(0, 4).map(g => (parseInt(g, 16) || 0).toString(16)).join(":") + "::/64";
}

/** The caller's network address. On Vercel x-real-ip / x-forwarded-for are set
    by the platform; locally (dev-server.js) the socket's. */
export function clientIp(req) {
  const h = (req && req.headers) || {};
  const real = String(h["x-real-ip"] || "").trim();
  const fwd = String(h["x-forwarded-for"] || "").split(",")[0].trim();
  return netOf(real || fwd || (req && req.socket && req.socket.remoteAddress) || "unknown");
}

const lockFor = (rule, n) => Math.min(rule.max, rule.base * 2 ** Math.min(20, n - rule.free));

/**
 * Take one attempt on `key`. Returns { ok:true } when it may go ahead, or
 * { ok:false, wait } (seconds) while the key is closed. The attempt that uses
 * the last free one goes ahead and closes the key: for base, then twice as
 * long after each further attempt, up to max. Counting and closing are one
 * write, so parallel requests are counted one by one.
 */
export async function take(key, rule, now = Date.now()) {
  await ensureSchema();
  const fresh = now - rule.window;
  const n1 = `CASE WHEN auth_tries.first_at < ? THEN 1 ELSE auth_tries.n + 1 END`;
  const r = await db.execute({
    sql: `INSERT INTO auth_tries(key, n, first_at, until) VALUES(?, 1, ?, ?)
          ON CONFLICT(key) DO UPDATE SET
            n        = ${n1},
            first_at = CASE WHEN auth_tries.first_at < ? THEN ? ELSE auth_tries.first_at END,
            until    = CASE WHEN ${n1} >= ? THEN ? + min(?, ? * (1 << min(20, ${n1} - ?))) ELSE 0 END
          WHERE auth_tries.until <= ?
          RETURNING n`,
    args: [key, now, rule.free <= 1 ? now + lockFor(rule, 1) : 0,
           fresh,
           fresh, now,
           fresh, rule.free, now, rule.max, rule.base, fresh, rule.free,
           now],
  });
  if (!r.rows.length) {
    const cur = await db.execute({ sql: "SELECT until FROM auth_tries WHERE key = ?", args: [key] });
    const until = cur.rows[0] ? Number(cur.rows[0].until) : now;
    return { ok: false, wait: Math.max(1, Math.ceil((until - now) / 1000)) };
  }
  // old rows go now and then (a key untouched for a day and a half is free anyway)
  if (Math.random() < 0.01) {
    db.execute({ sql: "DELETE FROM auth_tries WHERE first_at < ? AND until < ?", args: [now - DAY - 12 * HOUR, now] }).catch(() => {});
  }
  return { ok: true };
}

/** Take an attempt on several keys; the first closed one answers. */
export async function takeAll(pairs, now = Date.now()) {
  for (const [key, rule] of pairs) {
    const t = await take(key, rule, now);
    if (!t.ok) return t;
  }
  return { ok: true };
}

/** Give one attempt back: what it was for did not happen (a letter that never went out). */
export async function giveBack(key) {
  await ensureSchema();
  await db.execute({ sql: "UPDATE auth_tries SET n = max(0, n - 1), until = 0 WHERE key = ?", args: [key] });
}

/** Forget a key's attempts (a right password, a done reset). */
export async function clear(key) {
  await ensureSchema();
  await db.execute({ sql: "DELETE FROM auth_tries WHERE key = ?", args: [key] });
}
