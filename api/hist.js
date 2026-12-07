/* =========================================================================
   The chart's history — every bar the account's market has made, kept past
   what the state blob holds (user 2026-09-28: «пускай история золота на
   графике хранится, когда человек только создал аккаунт»).

   The state keeps the newest few hundred bars of each timeframe; the driving
   device cuts the oldest off in blocks and each block lands here as one
   immutable chunk: (gen, tf, k) — the account's market generation (a reset
   starts a new one), the timeframe, the chunk's number (oldest = 0).

     GET    ?gen=&tf=&k=         one chunk ({ data } or { data: null })
     PUT    { gen, tf, k, data, sid }   only the session driving the market
     PUT    { chunks: [{ gen, tf, k, data }, …], sid }   many at once (a month played out)
     DELETE                      the whole history (a reset of the account)

   Since 2026-12-06 every instrument keeps one: tf is gold's bare timeframe
   ("M1") or the instrument's ("EURUSD.M1"), and a month filled in before an
   account's first bar is numbered below zero (k = -1, -2, …).
   ========================================================================= */
import { db, ensureSchema } from "./_lib/db.js";
import { userFromReq } from "./_lib/auth.js";
import { json, allow, readJson } from "./_lib/http.js";

const MAX_CHUNK_BYTES = 256 * 1024;
const MAX_BATCH = 64, MAX_BATCH_BYTES = 3 * 1024 * 1024;
const TF_RE = /^(?:[A-Z0-9]{2,16}\.)?(?:M1|M5|M15|M30|H1|H4|D1)$/;
const okTf = tf => typeof tf === "string" && TF_RE.test(tf);
const okGen = g => typeof g === "string" && /^[a-z0-9]{4,40}$/.test(g);
const okK = k => Number.isInteger(k) && k > -1e7 && k < 1e7;
// one guarded write: only the session driving the market, and only into the market (gen) the account's state is on
const insertChunk = (user, c, now, sid) => ({
  sql: `INSERT INTO hist(user_id, gen, tf, k, data, at)
        SELECT ?,?,?,?,?,? WHERE NOT EXISTS (
          SELECT 1 FROM states WHERE user_id = ? AND COALESCE(lease_sid, '') <> ''
            AND lease_exp > ? AND lease_sid <> ?)
        AND NOT EXISTS (
          SELECT 1 FROM states WHERE user_id = ? AND CASE WHEN json_valid(data) THEN
            json_type(data, '$.hist.gen') = 'text' AND json_extract(data, '$.hist.gen') <> ?
          ELSE 0 END)
        ON CONFLICT(user_id, gen, tf, k) DO UPDATE SET data = excluded.data, at = excluded.at`,
  args: [user.id, c.gen, c.tf, c.k, c.data, now, user.id, now, sid, user.id, c.gen],
});

export default async function handler(req, res) {
  if (!allow(req, res, ["GET", "PUT", "DELETE"])) return;
  await ensureSchema();

  const user = await userFromReq(req);
  if (!user) return json(res, 401, { error: "Не авторизован" });

  if (req.method === "GET") {
    const q = req.query || {};
    const gen = String(q.gen || ""), tf = String(q.tf || ""), k = Number(q.k);
    if (!okGen(gen) || !okTf(tf) || !okK(k)) return json(res, 400, { error: "bad chunk" });
    const r = await db.execute({
      sql: "SELECT data FROM hist WHERE user_id = ? AND gen = ? AND tf = ? AND k = ?",
      args: [user.id, gen, tf, k],
    });
    return json(res, 200, { data: r.rows[0] ? String(r.rows[0].data) : null });
  }

  if (req.method === "PUT") {
    const body = await readJson(req);
    const sid = String((body && body.sid) || "");
    const raw = body && Array.isArray(body.chunks) ? body.chunks : [body];
    if (!raw.length || raw.length > MAX_BATCH) return json(res, 400, { error: "bad chunk" });
    const list = raw.map(c => ({ gen: String((c && c.gen) || ""), tf: String((c && c.tf) || ""), k: Number(c && c.k), data: c && c.data }));
    let bytes = 0;
    for (const c of list) {
      if (!okGen(c.gen) || !okTf(c.tf) || !okK(c.k) || typeof c.data !== "string") return json(res, 400, { error: "bad chunk" });
      if (c.data.length > MAX_CHUNK_BYTES) return json(res, 413, { error: "chunk too large" });
      bytes += c.data.length;
    }
    if (bytes > MAX_BATCH_BYTES) return json(res, 413, { error: "chunk too large" });
    if (list.some(c => c.gen !== list[0].gen)) return json(res, 400, { error: "bad chunk" });   // one market a batch
    // only the session that drives the market writes its history (as with the state)
    const now = Date.now(), writes = [], inserts = [];
    for (const c of list) {
      inserts.push(writes.length);
      writes.push(insertChunk(user, c, now, sid));
      // the first chunk of a market: whatever an earlier market (before a reset) left here goes
      // changes() refers to the guarded insert, so a refused writer cannot prune.
      if (c.k === 0) writes.push({ sql: "DELETE FROM hist WHERE user_id = ? AND gen <> ? AND changes() > 0", args: [user.id, c.gen] });
    }
    const results = await db.batch(writes, "write");
    if (inserts.some(i => !results[i].rowsAffected)) return json(res, 409, { error: "Сессия или поколение рынка изменились" });
    return json(res, 200, { ok: true });
  }

  // DELETE — the account's market was wiped
  await db.execute({ sql: "DELETE FROM hist WHERE user_id = ?", args: [user.id] });
  return json(res, 200, { ok: true });
}
