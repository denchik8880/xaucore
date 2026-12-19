import { ensureSchema } from "../_lib/db.js";
import { EMAIL_RE, createUser, createSession, getUserById, getUserByEmail, sessionInfo } from "../_lib/auth.js";
import { json, allow, readJson } from "../_lib/http.js";
import { RULES, limitKey, clientIp, take } from "../_lib/limit.js";

export default async function handler(req, res) {
  if (!allow(req, res, ["POST"])) return;
  await ensureSchema();

  const { email, password } = await readJson(req);
  const e = String(email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return json(res, 400, { error: "Неверный email" });
  if (!password || String(password).length < 6) return json(res, 400, { error: "Пароль минимум 6 символов" });
  // 2026-12-19: counted with sign-in on the network address, so «этот email уже занят» is no free list of who is here
  const gate = await take(limitKey("auth-ip", clientIp(req)), RULES.authIp);
  if (!gate.ok) return json(res, 429, { error: "Слишком много попыток входа", wait: gate.wait });
  if (await getUserByEmail(e)) return json(res, 409, { error: "Этот email уже занят" });

  const id = await createUser(e, password);
  if (!id) return json(res, 409, { error: "Этот email уже занят" });
  const token = await createSession(id);
  json(res, 200, sessionInfo(await getUserById(id), token));
}
