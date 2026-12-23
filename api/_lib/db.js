/* =========================================================================
   XAUCORE — database layer (Turso / libSQL).

   Prod (Vercel, read-only FS): set TURSO_DATABASE_URL + TURSO_AUTH_TOKEN.
   Local dev: falls back to a local SQLite file (file:./data/local.db) so you
   can run without a Turso account. Same libSQL client either way.
   ========================================================================= */
import { createClient } from "@libsql/client";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const url = process.env.TURSO_DATABASE_URL || "file:./data/local.db";
const authToken = process.env.TURSO_AUTH_TOKEN || undefined;

// a local file: url needs its directory to exist (never hit on Vercel/Turso)
if (url.startsWith("file:")) {
  const file = url.slice("file:".length).replace(/^\/+/, "");
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); } catch { /* ignore */ }
}

export const db = createClient({ url, authToken, intMode: "number" });

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users(
     id         TEXT PRIMARY KEY,
     email      TEXT UNIQUE,
     pass_hash  TEXT,
     salt       TEXT,
     is_guest   INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS sessions(
     token      TEXT PRIMARY KEY,
     user_id    TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS states(
     user_id    TEXT PRIMARY KEY,
     data       TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS settings(
     key   TEXT PRIMARY KEY,
     value TEXT
   )`,
  // one live password-reset code per address: only its hash is kept, and it
  // dies on use, on expiry or after five wrong tries
  `CREATE TABLE IF NOT EXISTS pw_resets(
     email      TEXT PRIMARY KEY,
     user_id    TEXT NOT NULL,
     code_hash  TEXT NOT NULL,
     salt       TEXT NOT NULL,
     expires_at INTEGER NOT NULL,
     sent_at    INTEGER NOT NULL,
     tries      INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  // 2026-12-19: tries at a password, a reset code by mail, the owner key - a hashed key a row (api/_lib/limit.js)
  `CREATE TABLE IF NOT EXISTS auth_tries(
     key      TEXT PRIMARY KEY,
     n        INTEGER NOT NULL,
     first_at INTEGER NOT NULL,
     until    INTEGER NOT NULL DEFAULT 0
   )`,
  // the chart's history past what the state keeps (user 2026-09-28: «пускай история золота на графике хранится, когда
  // человек только создал аккаунт»): the oldest bars of each timeframe, cut off in blocks, one immutable chunk a row.
  // gen: the account's market (a reset starts a new one); k: the chunk's number, oldest first
  `CREATE TABLE IF NOT EXISTS hist(
     user_id TEXT NOT NULL,
     gen     TEXT NOT NULL,
     tf      TEXT NOT NULL,
     k       INTEGER NOT NULL,
     data    TEXT NOT NULL,
     at      INTEGER NOT NULL,
     PRIMARY KEY(user_id, gen, tf, k)
   )`,
  // 2026-12-16: the crowd's population (10,000 virtual traders, one gzip stream of ~1.9-2.7 MB, growing with them) for a
  // device that takes the market over, so it restores the same clients instead of seeding new ones (api/_lib/crowd.js). Never
  // inside states.data: mirrors download that on every rev. Two slots a login, a new snapshot writes the one that is not
  // the newest complete: the state still names the previous snapshot (S.crowd.snap.id) until its own next push lands,
  // and a takeover in between must find it. A row is a snapshot's metadata: parts = its chunks, done = 1 once all are in
  // (only then can it be read)
  `CREATE TABLE IF NOT EXISTS crowd(
     user_id TEXT NOT NULL,
     slot    INTEGER NOT NULL CHECK(slot IN (0, 1)),
     id      TEXT NOT NULL,
     gen     TEXT NOT NULL,
     t       INTEGER NOT NULL,
     n       INTEGER NOT NULL,
     parts   INTEGER NOT NULL,
     done    INTEGER NOT NULL DEFAULT 0,
     at      INTEGER NOT NULL,
     PRIMARY KEY(user_id, slot)
   )`,
  // ...and its bytes, one row a chunk (k = 0..parts-1, up to 3 MiB each) instead of the whole stream in one blob: the
  // stream travels in chunks, so it is never bound by one request (Vercel: 4.5 MB) nor by one row
  `CREATE TABLE IF NOT EXISTS crowd_chunk(
     user_id TEXT NOT NULL,
     slot    INTEGER NOT NULL CHECK(slot IN (0, 1)),
     k       INTEGER NOT NULL,
     data    BLOB NOT NULL,
     PRIMARY KEY(user_id, slot, k)
   )`,
];

/* Additive migrations for databases created before a column existed. SQLite has
   no "ADD COLUMN IF NOT EXISTS", so re-running these throws "duplicate column
   name" — which is exactly the success case and is swallowed below. */
const MIGRATIONS = [
  `ALTER TABLE states ADD COLUMN lease_sid TEXT`,
  `ALTER TABLE states ADD COLUMN lease_exp INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE states ADD COLUMN lease_at  INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE states ADD COLUMN rev       INTEGER NOT NULL DEFAULT 0`,
  // small, high-frequency mirror frame (price / positions / candle tips) so other
  // devices can follow live without re-downloading the ~250 KB state blob
  `ALTER TABLE states ADD COLUMN live      TEXT`,
  `ALTER TABLE states ADD COLUMN live_at   INTEGER NOT NULL DEFAULT 0`,
  // when another device last asked for that frame: the driving one publishes it every second only while one does (2026-12-22)
  `ALTER TABLE states ADD COLUMN watch_at  INTEGER NOT NULL DEFAULT 0`,
  // orders placed on a device that is not currently driving the market; the
  // driver drains this queue and executes them through the real engine
  `ALTER TABLE states ADD COLUMN ops       TEXT`,
];

/* The tables' version: a mark of the two lists above, kept in `settings` once they have run. A function that wakes up asks
   for it - one short question - instead of running every statement again: some thirty round trips, ~3 s of every cold start,
   the wait the owner filmed at the app's opening (2026-12-23). A changed list has another mark and runs once. */
const SCHEMA_MARK = crypto.createHash("sha256").update(SCHEMA.concat(MIGRATIONS).join(";")).digest("hex").slice(0, 16);
async function schemaCurrent() {
  try {
    const r = await db.execute("SELECT value FROM settings WHERE key = 'schema_mark'");
    return !!r.rows[0] && r.rows[0].value === SCHEMA_MARK;
  } catch { return false; }                       // no such table yet: a new database
}

let schemaReady = null;
/** Create tables on first use. Cached for the life of the (warm) instance. */
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      if (await schemaCurrent()) return;
      for (const sql of SCHEMA) await db.execute(sql);
      for (const sql of MIGRATIONS) {
        try { await db.execute(sql); }
        catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
      }
      await db.execute({ sql: "INSERT INTO settings(key, value) VALUES('schema_mark', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", args: [SCHEMA_MARK] });
    })().catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}
