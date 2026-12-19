import { ensureSchema } from "../_lib/db.js";
import { getUserByEmail, createSession, hashPw, newSalt, timingSafeEq, sessionInfo } from "../_lib/auth.js";
import { json, allow, readJson } from "../_lib/http.js";
import { RULES, limitKey, clientIp, takeAll, clear } from "../_lib/limit.js";

// (an address with no account is hashed too, so the answer's time doesn't tell who is registered)
const NOBODY_SALT = newSalt();

export default async function handler(req, res) {
  if (!allow(req, res, ["POST"])) return;
  await ensureSchema();

  const { email, password } = await readJson(req);
  const e = String(email || "").trim().toLowerCase();
  // 2026-12-19: a limited number of tries an account and a network address (api/_lib/limit.js)
  const emailKey = limitKey("login", e);
  const gate = await takeAll([[emailKey, RULES.loginEmail], [limitKey("auth-ip", clientIp(req)), RULES.authIp]]);
  if (!gate.ok) return json(res, 429, { error: "Слишком много попыток входа", wait: gate.wait });

  const u = await getUserByEmail(e);
  const tried = hashPw(password || "", u && u.salt ? u.salt : NOBODY_SALT);
  if (!u || !u.pass_hash || !timingSafeEq(tried, u.pass_hash)) {
    return json(res, 401, { error: "Неверный email или пароль" });
  }
  await clear(emailKey);
  json(res, 200, sessionInfo(u, await createSession(u.id)));
}
