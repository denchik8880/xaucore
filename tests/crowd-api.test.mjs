// THE CROWD'S SNAPSHOT ROUTE (2026-12-16): api/_lib/crowd.js (served at /api/hist?crowd=1) keeps the population of virtual traders for a device that takes
// the market over - two slots a login, raw gzip, guarded like api/hist.js (the lease and the state's $.crowd.gen).
// Since chunks (2026-12-16): a snapshot travels in up to 16 chunks of up to 3 MiB, is readable only once all are in, and
// the newest complete one stays readable while the next one uploads.
// The routes run on a temporary SQLite file: no network, no project DB, no credentials.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { Readable } from "node:stream";

const temp = await fs.mkdtemp(path.join(os.tmpdir(), "xaucore-crowd-"));
process.env.TURSO_DATABASE_URL = "file:" + path.join(temp, "test.db").replaceAll("\\", "/").replaceAll("#", "%23");
delete process.env.TURSO_AUTH_TOKEN;
globalThis.fetch = async () => { throw new Error("Network disabled in backend tests"); };

const { db, ensureSchema } = await import("../api/_lib/db.js");
const { hashPw, newSalt } = await import("../api/_lib/auth.js");
const { default: state } = await import("../api/state.js");
const { default: crowd } = await import("../api/_lib/crowd.js");
const { default: hist } = await import("../api/hist.js");
await ensureSchema();

after(async () => { db.close(); await fs.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); });

async function fixture() {
  await db.batch(["DELETE FROM crowd_chunk", "DELETE FROM crowd", "DELETE FROM hist", "DELETE FROM states", "DELETE FROM sessions", "DELETE FROM users"], "write");
  const salt = newSalt();
  await db.execute({ sql: "INSERT INTO users(id,email,pass_hash,salt,is_guest,created_at) VALUES(?,?,?,?,0,?)", args: ["user", "test@example.invalid", hashPw("pw", salt), salt, Date.now()] });
  await db.execute({ sql: "INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)", args: ["test-token", "user", Date.now(), Date.now() + 600000] });
}
// the state route, as tests/backend-concurrency.test.mjs calls it
async function api(handler, method, body, query = {}) {
  const result = { status: 0, body: null };
  const res = { setHeader() {}, status(code) { result.status = code; return this; }, json(b) { result.body = b; return this; } };
  await handler({ method, body, query, headers: { authorization: "Bearer test-token" } }, res);
  return result;
}
// the crowd route: a raw body (req.body, as Vercel hands an application/octet-stream one) or a stream
async function call(method, { query = {}, body, stream, headers = {}, token = "test-token", handler = crowd } = {}) {
  const result = { status: 0, body: null, raw: null, headers: {} };
  const res = {
    setHeader(k, v) { result.headers[k.toLowerCase()] = v; },
    status(code) { result.status = code; return this; },
    json(b) { result.body = b; return this; },
    end(buf) { result.raw = buf; return this; },
  };
  const h = { "content-type": "application/octet-stream", ...headers };
  if (token) h.authorization = "Bearer " + token;
  const req = stream ? Object.assign(Readable.from(stream), { method, query, headers: h, body: undefined }) : { method, query, body, headers: h };
  await handler(req, res);
  return result;
}
const gz = s => zlib.gzipSync(Buffer.from(s));
const put = (sid, id, gen, data, more = {}) => call("PUT", { query: { sid, id, gen, t: "1000", n: "10000", ...more }, body: gz(data) });
// chunk k of `parts`: the raw bytes, as the client cuts its gzip stream
const putChunk = (sid, id, gen, k, parts, body, more = {}) =>
  call("PUT", { query: { sid, id, gen, t: "1000", n: "10000", k: String(k), parts: String(parts), ...more }, body });
// a population of `len` bytes that gzip cannot shrink, cut into `parts` chunks
const population = len => zlib.gzipSync(crypto.randomBytes(len), { level: 1 });
const cut = (buf, parts) => Array.from({ length: parts }, (_, i) => buf.subarray(Math.floor(buf.length * i / parts), Math.floor(buf.length * (i + 1) / parts)));
// an upload of every chunk, in the order given (default 0..parts-1); the answers
async function upload(sid, id, gen, buf, parts, order, more = {}) {
  const chunks = cut(buf, parts), answers = [];
  for (const k of order || chunks.map((_, i) => i)) answers.push(await putChunk(sid, id, gen, k, parts, chunks[k], more));
  return answers;
}
// a snapshot read whole, as the client does: k=0 (with its filters) for parts and id, then k=1.. with &id=
async function fetchAll(query = {}) {
  const first = await call("GET", { query });
  if (first.status !== 200) return { status: first.status };
  const parts = Number(first.headers["x-crowd-parts"]), id = first.headers["x-crowd-id"], bufs = [first.raw];
  for (let k = 1; k < parts; k++) {
    const r = await call("GET", { query: { ...query, id, k: String(k) } });
    assert.equal(r.status, 200);
    assert.equal(r.headers["x-crowd-id"], id);
    assert.equal(r.headers["x-crowd-parts"], String(parts));
    bufs.push(r.raw);
  }
  return { status: 200, id, parts, data: Buffer.concat(bufs), headers: first.headers };
}
const got = r => r.raw ? zlib.gunzipSync(r.raw).toString() : null;
const rows = async () => (await db.execute("SELECT slot, id, gen FROM crowd WHERE user_id = 'user' ORDER BY slot")).rows.map(r => `${r.slot}:${r.id}:${r.gen}`);
// the slots with their state: "slot:id:gen:done" or ":open"
const snaps = async () => (await db.execute("SELECT slot, id, gen, done FROM crowd WHERE user_id = 'user' ORDER BY slot")).rows
  .map(r => `${r.slot}:${r.id}:${r.gen}:${r.done ? "done" : "open"}`);
// the chunk rows: "slot.k"
const chunkRows = async (user = "user") => (await db.execute({ sql: "SELECT slot, k FROM crowd_chunk WHERE user_id = ? ORDER BY slot, k", args: [user] })).rows
  .map(r => `${r.slot}.${r.k}`);

test("the crowd route needs a signed-in account and only knows GET, PUT and DELETE", async () => {
  await fixture();
  for (const method of ["GET", "PUT", "DELETE"]) {
    assert.equal((await call(method, { token: null, query: { sid: "d", id: "a", gen: "gena", t: "1", n: "1" }, body: gz("x") })).status, 401);
    assert.equal((await call(method, { token: "not-a-session", query: { sid: "d" } })).status, 401);
  }
  assert.equal((await call("POST")).status, 405);
  assert.deepEqual(await rows(), []);
});

test("only the session driving the market stores or deletes the crowd", async () => {
  await fixture();
  await api(state, "POST", { op: "claim", sid: "driver" });
  const refused = await put("stranger", "s1", "gena", "theirs");
  assert.equal(refused.status, 409);
  assert.equal(refused.body.reason, "lease");
  assert.equal((await call("GET")).status, 404);
  assert.equal((await put("driver", "s1", "gena", "ours")).status, 200);
  // a stranger cannot wipe it either
  assert.equal((await call("DELETE", { query: { sid: "stranger" } })).status, 409);
  assert.equal(got(await call("GET")), "ours");
  const del = await call("DELETE", { query: { sid: "driver" } });
  assert.equal(del.status, 200);
  assert.equal(del.body.deleted, 1);
  assert.equal(del.body.chunks, 1);
  assert.equal((await call("GET")).status, 404);
  // a released lease: whoever comes next may write, as with /api/hist
  await api(state, "POST", { op: "release", sid: "driver" });
  assert.equal((await put("next", "s2", "gena", "next")).status, 200);
});

test("the lease is rechecked inside the write: a forced takeover mid-request wins", async () => {
  await fixture();
  await api(state, "POST", { op: "claim", sid: "old" });
  const original = db.batch.bind(db);
  let release, reached;
  const paused = new Promise(resolve => { release = resolve; });
  const reachedWrite = new Promise(resolve => { reached = resolve; });
  db.batch = async (stmts, ...args) => {
    if (stmts.some(s => typeof s === "object" && /INSERT INTO crowd/.test(s.sql))) { reached(); await paused; }
    return original(stmts, ...args);
  };
  try {
    const pending = put("old", "late", "gena", "stale");
    await reachedWrite;
    assert.equal((await api(state, "POST", { op: "claim", sid: "new", force: true })).status, 200);
    release();
    assert.equal((await pending).status, 409);
    assert.deepEqual(await rows(), []);
    assert.deepEqual(await chunkRows(), []);
  } finally { release(); db.batch = original; }
});

test("a snapshot of another market generation is refused; a state without $.crowd.gen takes any", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gennow" } } });
  const refused = await put("driver", "s1", "genold", "old");
  assert.equal(refused.status, 409);
  assert.equal(refused.body.reason, "gen");
  assert.deepEqual(await rows(), []);
  assert.equal((await put("driver", "s2", "gennow", "now")).status, 200);
  assert.deepEqual(await rows(), ["0:s2:gennow"]);
  // a state of a build before the crowd (no $.crowd), or a null one
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { legacy: true } });
  assert.equal((await put("driver", "s3", "genany", "any")).status, 200);
});

test("one request without k / parts is still a whole snapshot: two slots, each replaces the older, a retry keeps its slot", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  const slots = [];
  for (const id of ["A", "B", "C"]) {
    const r = await put("driver", id, "gena", "pop-" + id, { t: String(1000 + id.charCodeAt(0)), n: "100" + id.charCodeAt(0) });
    assert.equal(r.status, 200);
    assert.equal(r.body.bytes, gz("pop-" + id).length);
    assert.equal(r.body.complete, true);
    assert.equal(r.body.parts, 1);
    assert.equal(r.body.have, 1);
    slots.push(r.body.slot);
  }
  assert.deepEqual(slots, [0, 1, 0]);   // the third went over A, the oldest
  assert.deepEqual(await rows(), ["0:C:gena", "1:B:gena"]);
  assert.deepEqual(await chunkRows(), ["0.0", "1.0"]);
  assert.equal((await call("GET", { query: { id: "A" } })).status, 404);
  assert.equal(got(await call("GET", { query: { id: "B" } })), "pop-B");
  const newest = await call("GET");
  assert.equal(newest.status, 200);
  assert.equal(got(newest), "pop-C");
  assert.equal(newest.headers["content-type"], "application/octet-stream");
  assert.equal(newest.headers["x-crowd-id"], "C");
  assert.equal(newest.headers["x-crowd-gen"], "gena");
  assert.equal(newest.headers["x-crowd-t"], String(1000 + 67));
  assert.equal(newest.headers["x-crowd-n"], "10067");
  assert.equal(newest.headers["x-crowd-slot"], "0");
  assert.equal(newest.headers["x-crowd-parts"], "1");
  assert.ok(Number(newest.headers["x-crowd-at"]) > 0);
  // a retry of C whose answer was lost: the same slot again, B survives
  const retry = await put("driver", "C", "gena", "pop-C");
  assert.equal(retry.status, 200);
  assert.equal(retry.body.slot, 0);
  assert.deepEqual(await rows(), ["0:C:gena", "1:B:gena"]);
  // the next one goes over B, now the older; k=0&parts=1 spelt out is the same request
  assert.equal((await put("driver", "D", "gena", "pop-D", { k: "0", parts: "1" })).body.slot, 1);
  assert.deepEqual(await rows(), ["0:C:gena", "1:D:gena"]);
  assert.equal(got(await call("GET")), "pop-D");
  assert.equal(got(await call("GET", { query: { gen: "gena", id: "C" } })), "pop-C");
  assert.equal(got(await call("GET", { query: { gen: "gena", id: "C", k: "0" } })), "pop-C");
  // four uploads inside one millisecond still rotate: the write time stays above the other slot's
  const clock = Date.now, frozen = clock();
  Date.now = () => frozen;
  try {
    assert.deepEqual([(await put("driver", "E", "gena", "e")).body.slot, (await put("driver", "F", "gena", "f")).body.slot,
                      (await put("driver", "G", "gena", "g")).body.slot, (await put("driver", "H", "gena", "h")).body.slot], [0, 1, 0, 1]);
    assert.equal(got(await call("GET")), "h");
  } finally { Date.now = clock; }
});

test("a new generation drops the previous market's snapshot; DELETE empties the login", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "genone" } } });
  assert.equal((await put("driver", "A", "genone", "a")).status, 200);
  assert.equal((await put("driver", "B", "genone", "b")).status, 200);
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gentwo" } } });   // «Сбросить симулятор»
  assert.equal((await put("driver", "C", "gentwo", "c")).status, 200);
  assert.deepEqual(await rows(), ["0:C:gentwo"]);
  assert.deepEqual(await chunkRows(), ["0.0"]);
  assert.equal((await call("GET", { query: { gen: "genone" } })).status, 404);
  assert.equal(got(await call("GET")), "c");
  // another login's snapshot is not touched by this login's DELETE
  await db.execute("INSERT INTO crowd(user_id, slot, id, gen, t, n, parts, done, at) VALUES('other', 0, 'X', 'genx', 0, 0, 1, 1, 0)");
  await db.execute({ sql: "INSERT INTO crowd_chunk(user_id, slot, k, data) VALUES('other', 0, 0, ?)", args: [gz("x")] });
  const del = await call("DELETE", { query: { sid: "driver" } });
  assert.equal(del.status, 200);
  assert.equal(del.body.deleted, 1);
  assert.equal(del.body.chunks, 1);
  assert.deepEqual(await rows(), []);
  assert.deepEqual(await chunkRows(), []);
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM crowd")).rows[0].n, 1);
  assert.deepEqual(await chunkRows("other"), ["0.0"]);
});

test("a chunk above 3 MiB is refused with 413; bad metadata, k or parts out of range, or a bad body, with 400", async () => {
  await fixture();
  const CAP = 3 * 1024 * 1024, q = { sid: "driver", id: "big", gen: "gena", t: "5", n: "1" };
  const gzipLike = len => { const b = Buffer.alloc(len); b[0] = 0x1f; b[1] = 0x8b; return b; };
  assert.equal((await call("PUT", { query: q, body: gzipLike(CAP + 1) })).status, 413);
  assert.equal((await call("PUT", { query: q, body: gz("small"), headers: { "content-length": String(CAP + 1) } })).status, 413);
  assert.equal((await call("PUT", { query: q, stream: [gzipLike(CAP), Buffer.alloc(1)] })).status, 413);
  assert.equal((await call("PUT", { query: { ...q, k: "1", parts: "2" }, body: Buffer.alloc(CAP + 1) })).status, 413);   // a later chunk too
  assert.deepEqual(await rows(), []);
  const atCap = await call("PUT", { query: q, body: gzipLike(CAP) });
  assert.equal(atCap.status, 200);
  assert.equal(atCap.body.bytes, CAP);
  assert.equal((await call("GET")).raw.length, CAP);
  // chunk 0 not gzip: plain bytes, a body decoded as text on the way (a dev server's string), parsed JSON, nothing;
  // the same for chunk 0 of a snapshot in chunks
  const bad = [Buffer.from("not a gzip body at all"), gz("x").toString("utf8"), { data: "x" }, undefined];
  for (const body of bad) {
    assert.equal((await call("PUT", { query: q, body })).status, 400);
    assert.equal((await call("PUT", { query: { ...q, k: "0", parts: "3" }, body })).status, 400);
  }
  // a later chunk needs no magic, but bytes as sent: empty, decoded as text, parsed JSON or nothing is refused
  for (const body of [Buffer.alloc(0), "abc", { data: "x" }, undefined]) {
    assert.equal((await call("PUT", { query: { ...q, k: "1", parts: "2" }, body })).status, 400);
  }
  // (plain bytes pass the checks: this one is refused only because no slot writes "big" in 2 parts)
  assert.equal((await call("PUT", { query: { ...q, k: "1", parts: "2" }, body: Buffer.from("plain") })).status, 409);
  // metadata: no id, an id with a slash, a gen in capitals, no t, a negative t, n fractional or missing;
  // parts 0, 17, fractional, empty or not a number; k below 0, = parts, fractional, empty; k=1 without parts (= 1 part)
  const metas = [{ id: "" }, { id: "a/b" }, { gen: "GENA" }, { t: "" }, { t: "-1" }, { n: "1.5" }, { n: undefined },
                 { parts: "0" }, { parts: "17" }, { parts: "1.5" }, { parts: "" }, { parts: "x" },
                 { k: "-1", parts: "2" }, { k: "2", parts: "2" }, { k: "0.5", parts: "2" }, { k: "", parts: "2" }, { k: "1" }];
  for (const m of metas) assert.equal((await call("PUT", { query: { ...q, ...m }, body: gz("x") })).status, 400, JSON.stringify(m));
  assert.equal((await call("PUT", { query: { ...q, id: "p16", k: "15", parts: "16" }, body: Buffer.from("x") })).status, 409);   // 16 parts is in range
  for (const k of ["16", "-1", "x", "", "1.5"]) assert.equal((await call("GET", { query: { k } })).status, 400, k);
  assert.equal((await call("GET", { query: { id: "a b" } })).status, 400);
  assert.equal((await call("GET", { query: { k: "1" } })).status, 404);   // the snapshot has one chunk
});

test("a body that arrives as a stream (no parsed req.body) is stored whole", async () => {
  await fixture();
  const body = gz("streamed population ".repeat(500));
  const parts = [body.subarray(0, 100), body.subarray(100, 1000), body.subarray(1000)];
  const r = await call("PUT", { query: { sid: "driver", id: "S", gen: "gena", t: "1700000000000.5", n: "10000" }, stream: parts });
  assert.equal(r.status, 200);
  const back = await call("GET", { query: { id: "S" } });
  assert.deepEqual(back.raw, body);
  assert.equal(back.headers["x-crowd-t"], "1700000000000.5");
});

test("a snapshot in three chunks, sent in order or out of order, comes back byte-exact - past the old 4 MiB cap", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  // 7 MiB: one request could not carry it, three chunks of ~2.3 MiB can
  const big = population(7 * 1024 * 1024);
  const inOrder = await upload("driver", "A", "gena", big, 3, null, { t: "4242", n: "15000" });
  assert.deepEqual(inOrder.map(r => r.status), [200, 200, 200]);
  assert.deepEqual(inOrder.map(r => [r.body.k, r.body.have, r.body.complete]), [[0, 1, false], [1, 2, false], [2, 3, true]]);
  assert.deepEqual(inOrder.map(r => r.body.slot), [0, 0, 0]);
  assert.deepEqual(inOrder.map(r => r.body.bytes), cut(big, 3).map(c => c.length));
  const a = await fetchAll({ gen: "gena" });
  assert.equal(a.status, 200);
  assert.equal(a.id, "A");
  assert.equal(a.parts, 3);
  assert.ok(a.data.equals(big), "assembled byte-exact");
  assert.equal(a.headers["x-crowd-t"], "4242");
  assert.equal(a.headers["x-crowd-n"], "15000");
  assert.equal(a.headers["x-crowd-gen"], "gena");
  for (let k = 0; k < 3; k++) {
    const r = await call("GET", { query: { id: "A", k: String(k) } });
    assert.ok(r.raw.equals(cut(big, 3)[k]));
    assert.equal(r.headers["content-length"], String(cut(big, 3)[k].length));
  }
  assert.equal((await call("GET", { query: { id: "A", k: "3" } })).status, 404);
  // out of order: 0, then 2, then 1 - complete only when the last missing one lands
  const small = population(90 * 1024);
  const outOfOrder = await upload("driver", "B", "gena", small, 3, [0, 2, 1]);
  assert.deepEqual(outOfOrder.map(r => [r.status, r.body.k, r.body.have, r.body.complete]), [[200, 0, 1, false], [200, 2, 2, false], [200, 1, 3, true]]);
  assert.deepEqual(outOfOrder.map(r => r.body.slot), [1, 1, 1]);
  const b = await fetchAll({ gen: "gena" });
  assert.equal(b.id, "B");
  assert.ok(b.data.equals(small));
  assert.ok(zlib.gunzipSync(b.data).length === 90 * 1024);
  assert.ok((await fetchAll({ id: "A" })).data.equals(big), "the older snapshot is still whole");
  assert.deepEqual(await chunkRows(), ["0.0", "0.1", "0.2", "1.0", "1.1", "1.2"]);
});

test("an unfinished snapshot is invisible, and the newest complete one stays readable while it uploads", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  const A = population(20000), B = population(30000), C = population(10000);
  await upload("driver", "A", "gena", A, 2);
  // B: two of its three chunks
  const partial = await upload("driver", "B", "gena", B, 3, [0, 1]);
  assert.deepEqual(partial.map(r => r.body.complete), [false, false]);
  assert.deepEqual(await snaps(), ["0:A:gena:done", "1:B:gena:open"]);
  for (const query of [{}, { gen: "gena" }]) {
    const r = await fetchAll(query);
    assert.equal(r.id, "A");
    assert.ok(r.data.equals(A));
  }
  assert.equal((await call("GET", { query: { id: "B" } })).status, 404);
  assert.equal((await call("GET", { query: { id: "B", k: "1" } })).status, 404);
  // its last chunk: B is the newest now
  assert.equal((await putChunk("driver", "B", "gena", 2, 3, cut(B, 3)[2])).body.complete, true);
  const b = await fetchAll({ gen: "gena" });
  assert.equal(b.id, "B");
  assert.ok(b.data.equals(B));
  // the next upload takes A's slot (the one that is not the newest complete) and B answers meanwhile
  assert.equal((await putChunk("driver", "C", "gena", 0, 2, cut(C, 2)[0])).body.slot, 0);
  assert.deepEqual(await snaps(), ["0:C:gena:open", "1:B:gena:done"]);
  assert.equal((await call("GET", { query: { id: "A" } })).status, 404);
  assert.equal((await fetchAll({ gen: "gena" })).id, "B");
  assert.deepEqual(await chunkRows(), ["0.0", "1.0", "1.1", "1.2"]);   // A's chunks went with its slot
});

test("a chunk sent again overwrites itself; once the snapshot is complete a retry changes nothing", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  const other = population(5000), X = population(40000), c = cut(X, 3);
  await upload("driver", "O", "gena", other, 1);
  assert.equal((await putChunk("driver", "X", "gena", 0, 3, c[0])).body.slot, 1);
  // chunk 1 arrives garbled, then again as sent: the second overwrites the first
  assert.equal((await putChunk("driver", "X", "gena", 1, 3, Buffer.from("garbled"))).body.have, 2);
  const again = await putChunk("driver", "X", "gena", 1, 3, c[1]);
  assert.equal(again.status, 200);
  assert.equal(again.body.have, 2);
  // chunk 0 again (its answer lost): the same slot, the chunks already in stay
  const zero = await putChunk("driver", "X", "gena", 0, 3, c[0]);
  assert.equal(zero.status, 200);
  assert.equal(zero.body.slot, 1);
  assert.equal(zero.body.have, 2);
  assert.deepEqual(await chunkRows(), ["0.0", "1.0", "1.1"]);
  assert.equal((await putChunk("driver", "X", "gena", 2, 3, c[2])).body.complete, true);
  assert.ok((await fetchAll({ id: "X" })).data.equals(X));
  // the last chunk again, even garbled, and chunk 0 again: 200, nothing stored, no new slot taken (O survives)
  for (const [k, body] of [[2, Buffer.from("garbled")], [0, c[0]]]) {
    const r = await putChunk("driver", "X", "gena", k, 3, body);
    assert.equal(r.status, 200);
    assert.equal(r.body.complete, true);
    assert.equal(r.body.slot, 1);
  }
  assert.ok((await fetchAll({ id: "X" })).data.equals(X));
  assert.deepEqual(await snaps(), ["0:O:gena:done", "1:X:gena:done"]);
  // a whole single-request snapshot sent again: the same
  const single = gz("single");
  assert.equal((await call("PUT", { query: { sid: "driver", id: "S", gen: "gena", t: "1", n: "1" }, body: single })).body.slot, 0);
  assert.equal((await call("PUT", { query: { sid: "driver", id: "S", gen: "gena", t: "1", n: "1" }, body: single })).body.slot, 0);
  assert.deepEqual(await snaps(), ["0:S:gena:done", "1:X:gena:done"]);
});

test("a chunk of an id no slot is writing is refused with 409 and never mixes into another snapshot", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  const A = population(8000), B = population(9000), C = population(12000);
  await upload("driver", "A", "gena", A, 2);
  assert.equal((await putChunk("driver", "B", "gena", 0, 3, cut(B, 3)[0])).body.slot, 1);
  // C starts before B is done: it takes B's slot (A is the newest complete), B's later chunks are stale
  assert.equal((await putChunk("driver", "C", "gena", 0, 2, cut(C, 2)[0])).body.slot, 1);
  for (const k of [1, 2]) {
    const r = await putChunk("driver", "B", "gena", k, 3, cut(B, 3)[k]);
    assert.equal(r.status, 409);
    assert.equal(r.body.reason, "stale");
  }
  // a later chunk of an id never started, of C with other parts, of C under another gen
  assert.equal((await putChunk("driver", "Z", "gena", 1, 2, Buffer.from("zz"))).body.reason, "stale");
  assert.equal((await putChunk("driver", "C", "gena", 1, 3, cut(C, 2)[1])).body.reason, "stale");
  await api(state, "PUT", { sid: "driver", state: { legacy: true } });   // (a state that takes any gen, so the gen is no guard here)
  assert.equal((await putChunk("driver", "C", "genb", 1, 2, cut(C, 2)[1])).body.reason, "stale");
  assert.deepEqual(await chunkRows(), ["0.0", "0.1", "1.0"]);
  // C completes with its own bytes only
  assert.equal((await putChunk("driver", "C", "gena", 1, 2, cut(C, 2)[1])).body.complete, true);
  const c = await fetchAll({ gen: "gena" });
  assert.equal(c.id, "C");
  assert.ok(c.data.equals(C));
  assert.ok((await fetchAll({ id: "A" })).data.equals(A));
});

test("the lease and the generation are checked on every chunk: a later chunk can be refused", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  const X = population(6000), c = cut(X, 2);
  assert.equal((await putChunk("driver", "X", "gena", 0, 2, c[0])).status, 200);
  // another device takes the market over mid-upload: the old driver's next chunk is refused, X never completes
  assert.equal((await api(state, "POST", { op: "claim", sid: "new", force: true })).status, 200);
  const late = await putChunk("driver", "X", "gena", 1, 2, c[1]);
  assert.equal(late.status, 409);
  assert.equal(late.body.reason, "lease");
  assert.deepEqual(await snaps(), ["0:X:gena:open"]);
  assert.deepEqual(await chunkRows(), ["0.0"]);
  assert.equal((await call("GET")).status, 404);
  // a complete snapshot's retry is refused under a foreign lease too (no 200 for a session that does not drive)
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  await upload("driver", "Y", "gena", X, 2);
  await api(state, "POST", { op: "claim", sid: "new", force: true });
  assert.equal((await putChunk("driver", "Y", "gena", 1, 2, c[1])).body.reason, "lease");
  // the market is reset mid-upload: the state is on genb now, a later chunk of gena is refused
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  await upload("driver", "P", "gena", X, 1);
  assert.equal((await putChunk("driver", "Q", "gena", 0, 2, c[0])).status, 200);
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "genb" } } });
  const reset = await putChunk("driver", "Q", "gena", 1, 2, c[1]);
  assert.equal(reset.status, 409);
  assert.equal(reset.body.reason, "gen");
  // a refused last chunk neither completes nor prunes
  assert.deepEqual(await snaps(), ["0:P:gena:done", "1:Q:gena:open"]);
  assert.deepEqual(await chunkRows(), ["0.0", "1.0"]);
});

test("two slots rotate with snapshots in chunks, and no chunk outlives its slot", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  const pops = { A: [population(9000), 3], B: [population(7000), 2], C: [population(5000), 2], D: [population(3000), 1] };
  const slots = [];
  for (const [id, [buf, parts]] of Object.entries(pops)) {
    const answers = await upload("driver", id, "gena", buf, parts);
    assert.ok(answers.at(-1).body.complete);
    slots.push(answers[0].body.slot);
    const r = await fetchAll({ gen: "gena" });
    assert.equal(r.id, id);
    assert.ok(r.data.equals(buf));
  }
  assert.deepEqual(slots, [0, 1, 0, 1]);
  assert.deepEqual(await snaps(), ["0:C:gena:done", "1:D:gena:done"]);
  // C (2 chunks) went over A (3): A's third chunk did not stay behind, nor B's second under D
  assert.deepEqual(await chunkRows(), ["0.0", "0.1", "1.0"]);
  assert.ok((await fetchAll({ id: "C" })).data.equals(pops.C[0]));
});

test("a new generation prunes the old market's snapshot only once its own is complete", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "genone" } } });
  const A = population(4000), B = population(4000), C = population(16000);
  await upload("driver", "A", "genone", A, 2);
  await upload("driver", "B", "genone", B, 1);
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gentwo" } } });   // «Сбросить симулятор»
  assert.equal((await putChunk("driver", "C", "gentwo", 0, 2, cut(C, 2)[0])).body.slot, 0);
  // unfinished: the old market's newest snapshot is still there, the new market has none yet
  assert.deepEqual(await snaps(), ["0:C:gentwo:open", "1:B:genone:done"]);
  assert.equal((await call("GET", { query: { gen: "gentwo" } })).status, 404);
  assert.ok((await fetchAll({ gen: "genone" })).data.equals(B));
  // complete: the old market goes, rows and chunks
  assert.equal((await putChunk("driver", "C", "gentwo", 1, 2, cut(C, 2)[1])).body.complete, true);
  assert.deepEqual(await snaps(), ["0:C:gentwo:done"]);
  assert.deepEqual(await chunkRows(), ["0.0", "0.1"]);
  assert.equal((await call("GET", { query: { gen: "genone" } })).status, 404);
  assert.ok((await fetchAll({ gen: "gentwo" })).data.equals(C));
});

test("DELETE clears both tables of the login, an unfinished upload included; so does the account's reset", async () => {
  await fixture();
  await api(state, "PUT", { sid: "driver", state: { crowd: { gen: "gena" } } });
  await upload("driver", "A", "gena", population(6000), 2);
  await putChunk("driver", "B", "gena", 0, 3, cut(population(6000), 3)[0]);
  await db.execute("INSERT INTO crowd(user_id, slot, id, gen, t, n, parts, done, at) VALUES('other', 1, 'X', 'genx', 0, 0, 2, 1, 0)");
  await db.batch([{ sql: "INSERT INTO crowd_chunk(user_id, slot, k, data) VALUES('other', 1, 0, ?)", args: [gz("x")] },
                  { sql: "INSERT INTO crowd_chunk(user_id, slot, k, data) VALUES('other', 1, 1, ?)", args: [Buffer.from("y")] }], "write");
  assert.equal((await call("DELETE", { query: { sid: "stranger" } })).status, 409);
  assert.deepEqual(await chunkRows(), ["0.0", "0.1", "1.0"]);
  const del = await call("DELETE", { query: { sid: "driver" } });
  assert.equal(del.status, 200);
  assert.equal(del.body.deleted, 2);
  assert.equal(del.body.chunks, 3);
  assert.deepEqual(await rows(), []);
  assert.deepEqual(await chunkRows(), []);
  assert.deepEqual(await chunkRows("other"), ["1.0", "1.1"]);
  // /api/state's DELETE (the account's reset) takes the crowd's chunks with it
  await upload("driver", "C", "gena", population(6000), 2);
  assert.equal((await api(state, "DELETE")).status, 200);
  assert.deepEqual(await rows(), []);
  assert.deepEqual(await chunkRows(), []);
  assert.deepEqual(await chunkRows("other"), ["1.0", "1.1"]);
});

// the app's own client (public/index.html: crowdPack / crowdUpload / crowdDownload / crowdUnpack) against this route: a
// snapshot that does not compress (2.5 MB of noise) goes up in 1 MiB chunks and comes back byte for byte
test("a chunk from the session holding the lease renews it; a released lease or another session's is never touched", async () => {
  await fixture();
  await api(state, "POST", { op: "claim", sid: "driver" });
  const exp = async () => Number((await db.execute({ sql: "SELECT lease_exp FROM states WHERE user_id = ?", args: ["user"] })).rows[0].lease_exp);
  // the lease about to run out: the hand-off upload's chunk renews it
  await db.execute({ sql: "UPDATE states SET lease_exp = ? WHERE user_id = ?", args: [Date.now() + 1500, "user"] });
  const t0 = Date.now();
  assert.equal((await putChunk("driver", "s1", "gena", 0, 2, population(1000))).status, 200);
  assert.ok(await exp() >= t0 + 19000, "renewed to a full lease");
  // a stranger's refused chunk renews nothing
  const e1 = await exp();
  assert.equal((await putChunk("stranger", "s9", "gena", 0, 1, population(500))).status, 409);
  assert.equal(await exp(), e1);
  // once released, the driver's last chunk still lands but does not take the lease back
  await api(state, "POST", { op: "release", sid: "driver" });
  assert.equal((await putChunk("driver", "s1", "gena", 1, 2, population(800))).status, 200);
  assert.ok(await exp() <= Date.now(), "the released lease stays released");
});

test("the app's client sends a snapshot in chunks and reads it back exactly", async () => {
  await fixture();
  const vm = await import("node:vm"), src = (await fs.readFile(new URL("../public/index.html", import.meta.url), "utf8")).replaceAll("\r\n", "\n");
  const a = src.indexOf("async function crowdPack(p){"), b = src.indexOf("// this device takes over a market with a crowd");
  assert.ok(a > 0 && b > a, "the client's transport in index.html");
  let puts = 0;
  const shim = async (url, opt = {}) => {
    const u = new URL(url, "http://x"), query = Object.fromEntries(u.searchParams), method = opt.method || "GET";
    // the app's own URL, through the real api/hist.js (the crowd has no function of its own)
    assert.equal(u.pathname, "/api/hist"); assert.equal(query.crowd, "1");
    if (method === "PUT") puts++;
    const r = await call(method, { query, handler: hist, body: opt.body ? Buffer.from(opt.body.buffer, opt.body.byteOffset, opt.body.byteLength) : undefined });
    return { ok: r.status >= 200 && r.status < 300, status: r.status, headers: { get: k => r.headers[k.toLowerCase()] ?? null },
      arrayBuffer: async () => { const x = r.raw || Buffer.alloc(0); return x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength); } };
  };
  const ctx = vm.createContext({ XC: { token: "test-token", sid: "s1" }, fetch: shim, console, Blob, Response, TextEncoder, TextDecoder,
    CompressionStream, DecompressionStream, Uint8Array, DataView, JSON, Math, Date });
  vm.runInContext(src.slice(a, b) + "\nglobalThis.T = { crowdUpload, crowdDownload };", ctx);
  const buf = crypto.randomBytes(2.5 * 1024 * 1024), p = { id: "snapA", gen: "gena", t: 1234, n: 10000, ct: 5, meta: '{"x":1}', buf: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), cr: null, off: null };
  await ctx.T.crowdUpload({}, p);
  assert.ok(puts >= 3, "sent in chunks: " + puts);
  const got = await ctx.T.crowdDownload("gena");
  assert.ok(got, "read back");
  assert.equal(got.id, "snapA");
  assert.equal(got.meta, '{"x":1}');
  assert.ok(Buffer.from(got.buf).equals(buf), "the same bytes");
});

test("the crowd has no function of its own: the deployment stays within Vercel Hobby's 12 functions (middleware counted)", async () => {
  const root = new URL("../", import.meta.url);
  const routes = [];
  const walk = async dir => { for (const e of await fs.readdir(new URL(dir, root), { withFileTypes: true })) {
    if (e.name.startsWith("_") || e.name.startsWith(".")) continue;
    if (e.isDirectory()) await walk(dir + e.name + "/"); else if (/\.(js|mjs|ts)$/.test(e.name)) routes.push(dir + e.name); } };
  await walk("api/");
  const mw = await fs.access(new URL("middleware.js", root)).then(() => 1, () => 0);
  assert.ok(routes.length + mw <= 12, "functions: " + routes.length + " routes + " + mw + " middleware: " + routes.join(", "));
  assert.ok(!routes.includes("api/crowd.js"));
  // and /api/hist?crowd=1 is the crowd's route
  await fixture();
  const r = await call("GET", { query: { crowd: "1", gen: "gena" }, handler: hist });
  assert.equal(r.status, 404);
  assert.equal(r.body.error, "no crowd snapshot");
});
