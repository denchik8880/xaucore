/* =========================================================================
   The crowd's population — the 10,000 virtual traders the driving device
   simulates, kept here so that a device taking the market over restores the
   same clients instead of seeding new ones (2026-12-16, CROWD-SPEC §8,
   map-store §3.5).

   Served at /api/hist?crowd=1 (api/hist.js hands the request over): a Vercel
   Hobby deployment takes at most 12 functions, and a route of its own was the
   twelfth beside middleware.js - its deploy failed at "Deploying outputs".

   The population is one gzip byte stream, sent raw: no JSON, no base64 (a
   quarter less to send on the way out of a hidden tab). So the metadata goes
   in the query string on the way in and in headers on the way out.

   2026-12-16: the stream travels in CHUNKS. Measured that day at ~1.9 MB gzip
   for 10,500 slots and ~2.7 MB for 15,000 (ACTIVE_MAX), and it grows with the
   population: one request had to stay below Vercel's 4.5 MB body limit, and
   Turso is untested with one multi-MB blob a row. Now up to 16 chunks of up
   to 3 MiB, one row each (crowd_chunk); the crowd row is the snapshot's
   metadata. A snapshot is visible only once ALL of its chunks are in, and the
   newest complete one stays readable while the next one uploads.

     PUT    ?sid=&id=&gen=&t=&n=&k=&parts=   body: chunk k (0-based) of `parts`, Content-Type: application/octet-stream
            the chunks end to end are the gzip stream (only chunk 0 starts with its magic); no k / parts = k=0, parts=1
            (the whole snapshot in one request, the form before chunks). Every chunk: only the session driving the
            market (as /api/hist), only into the market (gen) the state is on (its $.crowd.gen).
            Chunk 0 of an id (and gen) no slot holds claims a slot: a free one, else the one that is not the newest
            complete snapshot (an upload still in progress there is dropped), and drops that slot's old chunks; t and n
            are chunk 0's. Chunks 1.. go to the slot writing that id, in any order; a chunk sent again overwrites itself
            (once the snapshot is complete it is kept as stored: 200, no 409 loop for a retry whose answer was lost).
            The last missing chunk completes it: at = above the other slot's, and other generations' rows go
            -> 200 { ok, slot, k, parts, have, complete, at, bytes }   (have: the chunks the slot holds)
             | 400 bad metadata / k or parts out of range / chunk 0 not gzip / a later chunk empty or decoded as text
             | 409 { error, reason }: "lease" (another session drives), "gen" (the state is on another market),
                   "stale" (no slot is writing this id with these parts: a newer upload took its slot, or its chunk 0
                   never landed - start over from chunk 0)
             | 413 a chunk above 3 MiB
     GET    [?k=][&id=][&gen=]       chunk k (default 0) of the newest COMPLETE snapshot (of that id / gen when given):
            its bytes, headers X-Crowd-Id, X-Crowd-Gen, X-Crowd-T, X-Crowd-N, X-Crowd-At, X-Crowd-Slot, X-Crowd-Parts.
            Read k=0 (with gen) for parts and id, then k=1.. with &id= so that two snapshots never mix
            -> 200 application/octet-stream | 400 bad k / id / gen | 404 { error } when there is none (or k >= parts)
     DELETE ?sid=                   every snapshot of the login («Сбросить симулятор»), lease-guarded
            -> 200 { ok, deleted, chunks } | 409

   id: the client's snapshot id ([A-Za-z0-9_-], up to 64); gen: the market generation, as /api/hist's;
   t: the game time the snapshot stands at; n: the number of clients in it; at: the server's write time.
   ========================================================================= */
import { db, ensureSchema } from "./db.js";
import { userFromReq } from "./auth.js";
import { json, allow } from "./http.js";

// 2026-12-16: 3 MiB a chunk keeps one request well below Vercel's 4.5 MB body limit; 16 of them (48 MiB) is no practical
// cap for a population of ~2.7 MB at ACTIVE_MAX, and keeps a snapshot's rows few
const MAX_CHUNK_BYTES = 3 * 1024 * 1024;
const MAX_PARTS = 16;
// as api/state.js: a chunk from the session holding the lease renews it, so a hand-off upload (the tab hidden, the state
// pushed) is not cut off by the lease running out between the state's last push and the snapshot's last chunk
const LEASE_MS = 20000;
const okGen = g => typeof g === "string" && /^[a-z0-9]{4,40}$/.test(g);   // (as /api/hist)
const okId = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
// a query value as a number: an empty or missing one is not 0
const num = v => v === undefined || v === null || v === "" ? NaN : Number(v);
// an optional one (k, parts): missing is the default, present it must be a number
const opt = (v, d) => v === undefined || v === null ? d : num(v);
// "another session holds a live lease" - the same rule as /api/hist's insertChunk
const LEASE_HELD = `SELECT 1 FROM states WHERE user_id = ? AND COALESCE(lease_sid, '') <> ''
                      AND lease_exp > ? AND lease_sid <> ?`;
// "the state is on another market": its $.crowd.gen, when it has one, is not this snapshot's
const GEN_OTHER = `SELECT 1 FROM states WHERE user_id = ? AND CASE WHEN json_valid(data) THEN
                     json_type(data, '$.crowd.gen') = 'text' AND json_extract(data, '$.crowd.gen') <> ?
                   ELSE 0 END`;

/* The raw body, or null when it is above `max`. On Vercel an application/octet-stream body arrives as a Buffer
   (req.body); one nobody has read yet is still the request stream. A text body (a string: Vercel's text/plain, and
   every non-JSON body of today's dev-server.js) has been decoded as UTF-8 and is not the bytes sent any more: the
   handler refuses it after the size check. */
async function readBody(req, max) {
  const len = Number(req.headers && req.headers["content-length"]);
  if (len > max) return null;
  const b = req.body;
  if (Buffer.isBuffer(b)) return b.length > max ? null : b;
  if (b instanceof Uint8Array) return b.length > max ? null : Buffer.from(b.buffer, b.byteOffset, b.byteLength);
  if (typeof b === "string") return Buffer.byteLength(b) > max ? null : Buffer.from(b, "utf8");
  if (b != null || typeof req[Symbol.asyncIterator] !== "function") return Buffer.alloc(0);   // parsed JSON / a form
  const parts = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) return null;
    parts.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  }
  return Buffer.concat(parts);
}
// chunk 0 starts with the gzip magic; a snapshot in one chunk is at least the smallest member (18 bytes)
const isGzipHead = (buf, whole) => buf.length >= (whole ? 18 : 2) && buf[0] === 0x1f && buf[1] === 0x8b;

export default async function handler(req, res) {
  if (!allow(req, res, ["GET", "PUT", "DELETE"])) return;
  await ensureSchema();

  const user = await userFromReq(req);
  if (!user) return json(res, 401, { error: "Не авторизован" });
  const q = req.query || {};

  if (req.method === "GET") {
    const id = String(q.id || ""), gen = String(q.gen || ""), k = opt(q.k, 0);
    if ((id && !okId(id)) || (gen && !okGen(gen)) || !Number.isInteger(k) || k < 0 || k >= MAX_PARTS) {
      return json(res, 400, { error: "bad snapshot" });
    }
    // only a complete snapshot (done): one still uploading is invisible, the newest complete one answers meanwhile
    const r = await db.execute({
      sql: `SELECT s.slot, s.id, s.gen, s.t, s.n, s.parts, s.at, c.data FROM crowd s
            LEFT JOIN crowd_chunk c ON c.user_id = s.user_id AND c.slot = s.slot AND c.k = ?
            WHERE s.user_id = ? AND s.done = 1 AND (? = '' OR s.id = ?) AND (? = '' OR s.gen = ?)
            ORDER BY s.at DESC LIMIT 1`,
      args: [k, user.id, id, id, gen, gen],
    });
    const row = r.rows[0];
    if (!row) return json(res, 404, { error: "no crowd snapshot" });
    if (row.data == null) return json(res, 404, { error: "no such chunk" });   // k >= parts
    const data = Buffer.from(row.data);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(data.length));
    res.setHeader("X-Crowd-Id", String(row.id));
    res.setHeader("X-Crowd-Gen", String(row.gen));
    res.setHeader("X-Crowd-T", String(row.t));
    res.setHeader("X-Crowd-N", String(row.n));
    res.setHeader("X-Crowd-At", String(row.at));
    res.setHeader("X-Crowd-Slot", String(row.slot));
    res.setHeader("X-Crowd-Parts", String(row.parts));
    res.status(200);
    return res.end(data);
  }

  const sid = String(q.sid || "");
  const now = Date.now();

  if (req.method === "PUT") {
    const id = String(q.id || ""), gen = String(q.gen || ""), t = num(q.t), n = num(q.n);
    const parts = opt(q.parts, 1), k = opt(q.k, 0);
    if (!okId(id) || !okGen(gen) || !Number.isFinite(t) || t < 0 || !Number.isInteger(n) || n < 0 || n > 1e7
        || !Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS || !Number.isInteger(k) || k < 0 || k >= parts) {
      return json(res, 400, { error: "bad snapshot" });
    }
    const decoded = typeof req.body === "string";   // decoded as UTF-8 on the way: not the bytes sent
    const data = await readBody(req, MAX_CHUNK_BYTES);
    if (!data) return json(res, 413, { error: "chunk too large" });
    if (decoded || (k === 0 ? !isGzipHead(data, parts === 1) : !data.length)) return json(res, 400, { error: "bad snapshot" });

    /* One write transaction, the statements guarded as /api/hist's insertChunk (no other live lease holder, the state's
       $.crowd.gen is this snapshot's) and chained by changes(), which refers to the statement just before: a refused
       or skipped step skips the ones that hang on it. */
    const guard = `NOT EXISTS (${LEASE_HELD}) AND NOT EXISTS (${GEN_OTHER})`, guardArgs = [user.id, now, sid, user.id, gen];
    const stmts = [];
    if (k === 0) {
      // the claim: chunk 0 of an id (and gen) no slot holds - a retried chunk 0 keeps its slot and the chunks already
      // in. A free slot first, else the one that is not the newest complete snapshot (so that one stays readable while
      // this uploads; an unfinished upload there is dropped and its later chunks get 409), else (two unfinished) the
      // older. `at` stays above the other slot's, so "older" is never a tie within a millisecond
      stmts.push({
        sql: `INSERT INTO crowd(user_id, slot, id, gen, t, n, parts, done, at)
              SELECT ?, COALESCE(
                       (SELECT CASE COUNT(*) WHEN 0 THEN 0 WHEN 1 THEN 1 - MAX(slot) END FROM crowd WHERE user_id = ?),
                       (SELECT 1 - slot FROM crowd WHERE user_id = ? AND done = 1 ORDER BY at DESC, slot DESC LIMIT 1),
                       (SELECT slot FROM crowd WHERE user_id = ? ORDER BY at, slot LIMIT 1)),
                     ?, ?, ?, ?, ?, 0, MAX(?, COALESCE((SELECT MAX(at) FROM crowd WHERE user_id = ?) + 1, 0))
              WHERE NOT EXISTS (SELECT 1 FROM crowd WHERE user_id = ? AND id = ? AND gen = ?) AND ${guard}
              ON CONFLICT(user_id, slot) DO UPDATE SET id = excluded.id, gen = excluded.gen, t = excluded.t,
                                                       n = excluded.n, parts = excluded.parts, done = 0, at = excluded.at`,
        args: [user.id, user.id, user.id, user.id, id, gen, t, n, parts, now, user.id, user.id, id, gen, ...guardArgs],
      }, {
        // a claimed slot starts empty: the chunks of the snapshot it held go (only when the claim above wrote)
        sql: `DELETE FROM crowd_chunk WHERE user_id = ? AND changes() > 0
                AND slot = (SELECT slot FROM crowd WHERE user_id = ? AND id = ? AND gen = ?)`,
        args: [user.id, user.id, id, gen],
      });
    }
    const write = stmts.length;
    stmts.push({
      // the chunk, into the slot writing this id with these parts; sent again, it overwrites itself. A complete
      // snapshot takes nothing more (a retry of its chunk is answered 200 below, its bytes kept as stored)
      sql: `INSERT INTO crowd_chunk(user_id, slot, k, data)
            SELECT user_id, slot, ?, ? FROM crowd
            WHERE user_id = ? AND id = ? AND gen = ? AND parts = ? AND done = 0 AND ${guard}
            ON CONFLICT(user_id, slot, k) DO UPDATE SET data = excluded.data`,
      args: [k, data, user.id, id, gen, parts, ...guardArgs],
    }, {
      // the last missing chunk landed: the snapshot is complete, and from now on the newest
      sql: `UPDATE crowd SET done = 1,
                   at = MAX(?, COALESCE((SELECT MAX(o.at) FROM crowd o WHERE o.user_id = crowd.user_id AND o.slot <> crowd.slot) + 1, 0))
            WHERE user_id = ? AND id = ? AND gen = ? AND done = 0 AND changes() > 0
              AND parts = (SELECT COUNT(*) FROM crowd_chunk c WHERE c.user_id = crowd.user_id AND c.slot = crowd.slot)`,
      args: [now, user.id, id, gen],
    }, {
      // a new market (a reset): the snapshot of the one before goes - only once this one is complete, so a refused or
      // unfinished upload never prunes (as /api/hist's k = 0)
      sql: "DELETE FROM crowd WHERE user_id = ? AND gen <> ? AND changes() > 0",
      args: [user.id, gen],
    }, {
      // ...and the chunks of the slots it emptied
      sql: `DELETE FROM crowd_chunk WHERE user_id = ? AND changes() > 0
              AND slot NOT IN (SELECT slot FROM crowd WHERE user_id = ?)`,
      args: [user.id, user.id],
    }, {
      // the lease of the session sending, while it holds it live (never one released or another session's)
      sql: `UPDATE states SET lease_exp = MAX(lease_exp, ?) WHERE user_id = ? AND ? <> '' AND lease_sid = ? AND lease_exp > ?`,
      args: [now + LEASE_MS, user.id, sid, sid, now],
    }, {
      // the outcome, read inside the same transaction: the guards, and the slot of this id
      sql: `SELECT EXISTS (${LEASE_HELD}) AS held, EXISTS (${GEN_OTHER}) AS other, s.slot, s.parts, s.done, s.at,
                   (SELECT COUNT(*) FROM crowd_chunk c WHERE c.user_id = s.user_id AND c.slot = s.slot) AS have
            FROM (SELECT 1) LEFT JOIN crowd s ON s.user_id = ? AND s.id = ? AND s.gen = ?`,
      args: [...guardArgs, user.id, id, gen],
    });
    const out = await db.batch(stmts, "write");
    const wrote = out[write].rowsAffected > 0, o = out[out.length - 1].rows[0];
    if (Number(o.held)) return json(res, 409, { error: "Сессия или поколение рынка изменились", reason: "lease" });
    if (Number(o.other)) return json(res, 409, { error: "Сессия или поколение рынка изменились", reason: "gen" });
    if (o.slot == null || Number(o.parts) !== parts || (!wrote && !Number(o.done))) {
      return json(res, 409, { error: "snapshot replaced", reason: "stale" });
    }
    return json(res, 200, { ok: true, slot: Number(o.slot), k, parts, have: Number(o.have), complete: Number(o.done) === 1,
                            at: Number(o.at), bytes: data.length });
  }

  // DELETE — the account's market was reset; only the session driving it (the reset's own PUT just renewed its lease)
  const [held, chunks, gone] = await db.batch([
    { sql: LEASE_HELD, args: [user.id, now, sid] },
    { sql: `DELETE FROM crowd_chunk WHERE user_id = ? AND NOT EXISTS (${LEASE_HELD})`, args: [user.id, user.id, now, sid] },
    { sql: `DELETE FROM crowd WHERE user_id = ? AND NOT EXISTS (${LEASE_HELD})`, args: [user.id, user.id, now, sid] },
  ], "write");
  if (held.rows.length) return json(res, 409, { error: "Симуляция запущена в другой сессии" });
  return json(res, 200, { ok: true, deleted: gone.rowsAffected, chunks: chunks.rowsAffected });
}
