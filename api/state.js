/* =========================================================================
   Per-user simulator state — the account OWNS the simulation.

   The whole `S` object is one JSON blob, so a frozen state resumes
   byte-for-byte on any device. The problem that adds the lease below: the price
   engine runs in the BROWSER, so two devices signed into the same account each
   advanced their own market and then overwrote each other — same account, two
   different gold prices.

   Fix: exactly ONE session may drive the simulation at a time.

     - a session identifies itself with an opaque `sid` (per browser tab)
     - POST {op:"claim", sid}  takes the lease when it is free or expired
       ({force:true} steals it — the "continue here" button)
     - PUT  {state, sid}       is REFUSED (409) unless `sid` holds the lease,
       and renews it on success
     - GET                     always returns the authoritative state + who holds
       the lease, so a follower can mirror it or take over

   The lease is short (LEASE_MS) and renewed by every push, so closing the tab
   frees the simulation within seconds and the other device can pick it up.
   ========================================================================= */
import { db, ensureSchema } from "./_lib/db.js";
import { userFromReq } from "./_lib/auth.js";
import { json, allow, readJson } from "./_lib/http.js";

const LEASE_MS = 20000;          // a lease outlives a couple of missed pushes
const WATCH_MS = 15000;          // a mirror asked for the live frame this lately: somebody watches (it asks every 1.2 s)
const MAX_STATE_BYTES = 4 * 1024 * 1024;
// 2026-12-14 (backend-9): an order is a few hundred bytes; only the queue's length was capped (50 × 4.5 MB an account)
const MAX_ORDER_BYTES = 4 * 1024;
// Check ownership in the write itself: a SELECT followed by an UPDATE lets a
// stale request overwrite a lease another device acquired between the two.
const MAY_WRITE = `(states.lease_sid IS NULL OR states.lease_sid = '' OR
                    COALESCE(states.lease_exp, 0) <= ? OR states.lease_sid = ?)`;
// NOBODY WRITES OVER WHAT IT HAS NOT SEEN (2026-12-24). A phone whose upload had failed tried it again when its network was back -
// and laid a copy hours old over everything another device had done meanwhile: the lease was free, and that was all that
// was asked. Every state and every live frame says now which copy it goes on from (base: its rev), and is refused once a
// newer one lies here - unless that newer one is the same device's own, its answer lost on the way (push: the mark in it).
// (args: base, base, push. Without a base, a client that has not reloaded: as before)
const NOT_OLDER = `(? IS NULL OR states.rev <= ? OR states.data = 'null'
                    OR CASE WHEN json_valid(states.data) THEN json_extract(states.data, '$.sync.push') END = ?)`;
const baseOf = v => (Number.isInteger(v) ? v : null);
const markOf = v => (typeof v === "string" && v && v.length <= 64 ? v : null);
const ORDER_QUEUE = `CASE WHEN json_valid(states.ops) THEN
                      CASE WHEN json_type(states.ops) = 'array' THEN states.ops ELSE '[]' END
                    ELSE '[]' END`;
// 2026-12-15 (two trading accounts, review): a queued order for another account than the first (its _acct), and a new or
// a removed account, are only for a driving client that knows accounts (its op:live says cv >= 2). A client that has not
// reloaded runs every order on the first account - a sum in hryvnias as dollars - and drops acctNew / acctDel: they stay
// queued for a client that knows them, whenever one drives again.
// (a price alert is the login's, whatever account its device showed)
const forOtherAcct = o => !!o && typeof o === "object" && (o.kind === "acctNew" || o.kind === "acctDel"
  || (o._acct != null && String(o._acct) !== "1" && o.kind !== "alertAdd" && o.kind !== "alertDel"));
const FOR_OTHER_ACCT = `(json_extract(q.value,'$.kind') IN ('acctNew','acctDel')
                         OR (json_extract(q.value,'$._acct') IS NOT NULL AND CAST(json_extract(q.value,'$._acct') AS TEXT) <> '1'
                             AND COALESCE(json_extract(q.value,'$.kind'),'') NOT IN ('alertAdd','alertDel')))`;

// have: the rev of the copy the device holds - the same one here is not read nor sent again (~600 KB), only said to be the
// same (2026-12-23, the app's opening)
async function readRow(userId, have) {
  // live: the driving device's last frame when it is newer than the copy - its last seconds, a trade among them, that never
  // came up as a whole state (2026-12-23, xcFold). Newer: come later, or MADE later (2026-12-24: a copy is seconds on its way
  // up; one from before a trade landed after the frame that told of it, and the trade was lost with a phone put away)
  const r = await db.execute({
    sql: `SELECT CASE WHEN rev = ? AND data <> 'null' THEN NULL ELSE data END AS data, updated_at, lease_sid, lease_exp, rev,
          (rev = ? AND data <> 'null') AS same, CASE WHEN data <> 'null' AND json_valid(live) AND (live_at > updated_at
            OR json_extract(live, '$.at') > CASE WHEN json_valid(data) THEN json_extract(data, '$.sync.at') END) THEN live ELSE NULL END AS live
          FROM states WHERE user_id = ?`,
    args: [have || -1, have || -1, userId],
  });
  return r.rows[0] || null;
}
// why a write was refused: the lease, and whether only the copy was older than the account's
async function refusal(userId, sid, base, seen) {
  const r = await db.execute({
    sql: "SELECT lease_sid, lease_exp, rev, live_at, data <> 'null' AS some FROM states WHERE user_id = ?", args: [userId] });
  const row = r.rows[0] || null, lease = leaseOf(row, sid, Date.now()), rev = row ? Number(row.rev || 0) : 0;
  const older = base != null && !!row && !!row.some && (rev > base || (seen != null && Number(row.live_at || 0) > seen));
  return { lease, rev, stale: older && (lease.free || lease.mine) };
}
const leaseOf = (row, sid, now) => {
  const holder = row && row.lease_sid ? String(row.lease_sid) : null;
  const exp = row ? Number(row.lease_exp || 0) : 0;
  const live = !!holder && exp > now;
  return { holder: live ? holder : null, exp: live ? exp : 0, mine: live && holder === sid, free: !live };
};

export default async function handler(req, res) {
  if (!allow(req, res, ["GET", "PUT", "POST", "DELETE"])) return;
  await ensureSchema();

  const user = await userFromReq(req);
  if (!user) return json(res, 401, { error: "Не авторизован" });

  const now = Date.now();

  if (req.method === "GET") {
    const sid = String((req.query && req.query.sid) || "");
    // ?live=1 is the mirror poll: the small frame the driver publishes ~1/s plus
    // the lease + rev, WITHOUT the ~250 KB state blob. ?meta=1 is the same minus
    // the frame (just "who is driving / has anything changed").
    if (req.query && (req.query.meta || req.query.live)) {
      const wantLive = !!req.query.live;
      const r = await db.execute({
        // (push: the mark of the copy's own writer - a device back from the background knows its last write for its own, 2026-12-23)
        sql: `SELECT updated_at, lease_sid, lease_exp, rev, live_at${wantLive ? ", live, watch_at" : ", CASE WHEN json_valid(data) THEN json_extract(data, '$.sync.push') END AS push"}
              FROM states WHERE user_id = ?`,
        args: [user.id],
      });
      const row = r.rows[0] || null;
      const out = {
        updatedAt: row ? Number(row.updated_at) : 0,
        rev: row ? Number(row.rev || 0) : 0,
        liveAt: row ? Number(row.live_at || 0) : 0,
        lease: leaseOf(row, sid, now),
      };
      if (wantLive && row && row.live) { try { out.live = JSON.parse(row.live); } catch { /* ignore */ } }
      if (row && row.push) out.push = String(row.push);
      // 2026-12-22: the driving device is told that it is watched (op:live's answer) - one short write in five seconds
      if (wantLive && !req.query.hid && row && out.lease.holder && !out.lease.mine && now - Number(row.watch_at || 0) > 5000) {
        try { await db.execute({ sql: "UPDATE states SET watch_at = ? WHERE user_id = ?", args: [now, user.id] }); } catch { /* the frame matters more */ }
      }
      return json(res, 200, out);
    }
    const have = Math.max(0, Math.floor(Number((req.query && req.query.have) || 0)) || 0);
    const row = await readRow(user.id, have);
    let state = null;
    if (row && !row.same) { try { state = JSON.parse(row.data); } catch { /* corrupt row -> null */ } }
    let live = null;
    if (row && row.live) { try { live = JSON.parse(row.live); } catch { /* the copy alone then */ } }
    return json(res, 200, {
      state, ...(row && row.same ? { same: true } : {}), ...(live ? { live } : {}),
      updatedAt: row ? Number(row.updated_at) : 0,
      rev: row ? Number(row.rev || 0) : 0,
      lease: leaseOf(row, sid, now),
    });
  }

  if (req.method === "POST") {
    const body = await readJson(req);

    // An order placed on a device that is not currently driving the market.
    // Trading is allowed from ANY device: the order is queued here and the
    // driver executes it through the real engine on its next heartbeat.
    if (body && body.op === "order") {
      const order = body.order;
      if (!order || typeof order !== "object") return json(res, 400, { error: "bad order" });
      // the trading account it is for (two per login since 2026-12-15) comes beside the order and is kept on it as _acct;
      // none from an older client (the driver takes the first account then)
      const acct = typeof body.acct === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(body.acct) ? body.acct : undefined;
      // cid: the request's own name (2026-12-24) - sent again after a lost answer it is the same one, and is queued once (the driving
      // device keeps the names it has run: S.appliedOps)
      const cid = typeof body.cid === "string" && /^[A-Za-z0-9_-]{8,48}$/.test(body.cid) ? body.cid : null;
      const id = cid || `${now}-${Math.random().toString(36).slice(2, 8)}`;
      const entry = JSON.stringify({ ...order, _acct: acct, _id: id, _at: now, _from: String(body.sid || "") });
      if (entry.length > MAX_ORDER_BYTES) return json(res, 413, { error: "Слишком большой запрос" });
      const r = await db.execute({
        sql: `INSERT INTO states(user_id, data, updated_at, ops, rev) VALUES(?,'null',0,json_array(json(?)),0)
              ON CONFLICT(user_id) DO UPDATE SET ops = json_insert(${ORDER_QUEUE}, '$[#]', json(?))
              WHERE json_array_length(${ORDER_QUEUE}) < 50
                AND NOT EXISTS (SELECT 1 FROM json_each(${ORDER_QUEUE}) AS w WHERE json_extract(w.value,'$._id') = ?)
              RETURNING json_array_length(ops) AS pending`,
        args: [user.id, entry, entry, id],
      });
      if (!r.rows.length) {
        const w = cid && (await db.execute({ sql: `SELECT json_array_length(${ORDER_QUEUE}) AS n FROM states
          WHERE user_id = ? AND EXISTS (SELECT 1 FROM json_each(${ORDER_QUEUE}) AS w WHERE json_extract(w.value,'$._id') = ?)`, args: [user.id, cid] })).rows[0];
        if (w) return json(res, 200, { queued: true, again: true, pending: Number(w.n) });
        return json(res, 429, { error: "Слишком много ордеров в очереди" });
      }
      return json(res, 200, { queued: true, pending: Number(r.rows[0].pending) });
    }

    // Release the lease on the way out (tab hidden / closed) so another device
    // picks the market up in ~1s instead of waiting for the TTL.
    if (body && body.op === "release") {
      const sid = String(body.sid || "");
      await db.execute({
        sql: "UPDATE states SET lease_exp = 0 WHERE user_id = ? AND lease_sid = ?",
        args: [user.id, sid],
      });
      return json(res, 200, { ok: true });
    }

    // The mirror heartbeat: a few KB of price / positions / candle tips, written
    // ~1/s by the driver so other devices follow live. Touches only the `live`
    // column — the heavy state blob is left alone — renews the lease, and hands
    // back any orders other devices queued so the driver can execute them.
    if (body && body.op === "live") {
      const sid = String(body.sid || "");
      const frame = JSON.stringify(body.live || null);
      if (frame.length > 512 * 1024) return json(res, 413, { error: "live frame too large" });
      // Acknowledging clients can retry a lost heartbeat: only a successful PUT
      // of the corresponding account snapshot removes delivered orders.
      // Keep drain-on-read for pre-upgrade clients until they refresh.
      const base = baseOf(body.base), mark = markOf(body.push);
      const durable = body.delivery === "ack";
      const knowsAccts = Number(body.cv) >= 2;           // (a client of two accounts; see FOR_OTHER_ACCT)
      const [written, queued] = await db.batch([{
        sql: `INSERT INTO states(user_id, data, updated_at, live, live_at, lease_sid, lease_exp, lease_at, rev, ops)
              VALUES(?,'null',0,?,?,?,?,?,0,'[]')
              ON CONFLICT(user_id) DO UPDATE SET live      = excluded.live,
                                                 live_at   = excluded.live_at,
                                                 lease_sid = excluded.lease_sid,
                                                 lease_exp = excluded.lease_exp
              WHERE ${MAY_WRITE} AND ${NOT_OLDER}`,
        args: [user.id, frame, now, sid || null, now + LEASE_MS, now, now, sid, base, base, mark],
      }, {
        sql: "SELECT ops, watch_at FROM states WHERE user_id = ? AND lease_sid IS ?",
        args: [user.id, sid || null],
      }, {
        // (a drain-on-read client older than accounts keeps the orders it is not handed)
        sql: `UPDATE states SET ops = CASE WHEN ? = 1 THEN '[]' ELSE (
                SELECT json_group_array(json(q.value)) FROM json_each(${ORDER_QUEUE}) AS q WHERE ${FOR_OTHER_ACCT}) END
              WHERE user_id = ? AND lease_sid IS ? AND ? = 0`,
        args: [knowsAccts ? 1 : 0, user.id, sid || null, durable ? 1 : 0],
      }], "write");
      if (!written.rowsAffected) return json(res, 409, { error: "Симуляция запущена в другой сессии", ...(await refusal(user.id, sid, base)) });
      let ops = [];
      try { const q = JSON.parse((queued.rows[0] && queued.rows[0].ops) || "[]"); if (Array.isArray(q)) ops = q; } catch { /* corrupt queue */ }
      if (!knowsAccts) ops = ops.filter(o => !forOtherAcct(o));
      // watch: another device follows this one now, so its frames and its state are wanted at once (2026-12-22)
      const watch = now - Number((queued.rows[0] && queued.rows[0].watch_at) || 0) < WATCH_MS;
      return json(res, 200, { ok: true, liveAt: now, ops, watch,
                              lease: { holder: sid, exp: now + LEASE_MS, mine: true, free: false } });
    }

    if (!body || body.op !== "claim") return json(res, 400, { error: "bad op" });
    const sid = String(body.sid || "");
    if (!sid) return json(res, 400, { error: "sid required" });

    const exp = now + LEASE_MS;
    const claimed = await db.execute({
        sql: `INSERT INTO states(user_id, data, updated_at, lease_sid, lease_exp, lease_at, rev)
              VALUES(?,?,?,?,?,?,0)
              ON CONFLICT(user_id) DO UPDATE SET lease_sid = excluded.lease_sid,
                                                 lease_exp = excluded.lease_exp,
                                                 lease_at  = excluded.lease_at
              WHERE ? OR ${MAY_WRITE}`,
        args: [user.id, "null", 0, sid, exp, now, body.force ? 1 : 0, now, sid],
      });
    if (!claimed.rowsAffected) {
      const cur = leaseOf(await readRow(user.id), sid, Date.now());
      return json(res, 409, { error: "Терминал уже открыт в другой сессии", lease: cur, granted: false });
    }
    return json(res, 200, { granted: true, lease: { holder: sid, exp, mine: true, free: false } });
  }

  if (req.method === "PUT") {
    const body = await readJson(req);
    const state = body && body.state;
    const sid = String((body && body.sid) || (req.query && req.query.sid) || "");
    if (!state || typeof state !== "object") return json(res, 400, { error: "bad state" });

    const data = JSON.stringify(state);
    if (data.length > MAX_STATE_BYTES) return json(res, 413, { error: "state too large" });
    const exp = now + LEASE_MS;
    const applied = Array.isArray(state.appliedOps)
      ? state.appliedOps.slice(-100).filter(id => typeof id === "string" && id.length <= 64) : [];
    // 2026-12-14 (backend-1/5): a state the client took from its own cache (not read from the server this session) says
    // which rev it came from ("base"). It is refused once another device has written after that rev - unless the account
    // holds no market yet - so an old or offline copy never replaces a newer market. Without base: as before.
    // 2026-12-24: every copy says it (NOT_OLDER); its own mark is in it (state.sync.push)
    // seen: a mirror's copy says the last frame it saw as well - one that came after it holds trades it does not have
    const base = baseOf(body && body.base), mark = markOf(state.sync && state.sync.push), seen = baseOf(body && body.seen);
    // The lease check, snapshot and removal of exactly these operations are
    // one SQLite write. Orders added after the heartbeat remain queued.
    const written = await db.execute({
      sql: `INSERT INTO states(user_id, data, updated_at, lease_sid, lease_exp, lease_at, rev)
            VALUES(?,?,?,?,?,?,1)
            ON CONFLICT(user_id) DO UPDATE SET data       = excluded.data,
                                               updated_at = excluded.updated_at,
                                               lease_sid  = excluded.lease_sid,
                                               lease_exp  = excluded.lease_exp,
                                               ops        = CASE WHEN ? = 0 OR COALESCE(states.ops,'[]') = '[]'
                                                 THEN states.ops ELSE (
                                                   SELECT json_group_array(json(q.value))
                                                   FROM json_each(${ORDER_QUEUE}) AS q
                                                   WHERE NOT EXISTS (
                                                     SELECT 1 FROM json_each(?) AS a
                                                     WHERE a.value = json_extract(q.value,'$._id')
                                                   )
                                                 ) END,
                                               rev        = states.rev + 1
            WHERE ${MAY_WRITE} AND ${NOT_OLDER} AND (? IS NULL OR states.live_at <= ?)
            RETURNING rev`,
      args: [user.id, data, now, sid || null, exp, now, applied.length, JSON.stringify(applied), now, sid, base, base, mark, seen, seen],
    });
    // (stale: the lease was free or this session's, only the copy was older than the account's)
    if (!written.rows.length) return json(res, 409, { error: "Симуляция запущена в другой сессии", ...(await refusal(user.id, sid, base, seen)) });
    return json(res, 200, { updatedAt: now, rev: Number(written.rows[0].rev), lease: { holder: sid, exp, mine: true, free: false } });
  }

  // DELETE — wipe the account's simulation (used by "reset")
  await db.batch([
    { sql: "DELETE FROM states WHERE user_id = ?", args: [user.id] },
    { sql: "DELETE FROM hist WHERE user_id = ?", args: [user.id] },
    { sql: "DELETE FROM crowd WHERE user_id = ?", args: [user.id] },   // the crowd's population goes with it (2026-12-16)
    { sql: "DELETE FROM crowd_chunk WHERE user_id = ?", args: [user.id] },   // ...its bytes too (2026-12-16: chunks)
  ], "write");
  return json(res, 200, { ok: true });
}
