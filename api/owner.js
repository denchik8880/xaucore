/* =========================================================================
   /api/owner — owner sign-in / sign-out (see api/_lib/owner.js for the design).

   GET                     -> { configured, isOwner }
   POST   { key }          -> validate key, Set-Cookie xc_owner   -> { ok, isOwner }
   DELETE                  -> clear the cookie                     -> { ok, isOwner:false }

   Allow-listed through the gate so the owner can sign in from the closed page.
   ========================================================================= */
import { json, allow, readJson } from "./_lib/http.js";
import { RULES, limitKey, clientIp, take, clear } from "./_lib/limit.js";
import {
  checkOwnerKey, ownerConfigured, makeOwnerToken,
  ownerCookie, clearOwnerCookie, isOwnerRequest,
} from "./_lib/owner.js";

// Signed owner sessions only. Do not persist the rollout on a device or in a market snapshot.
const OWNER_PREVIEW = { revision: 1, blur: 0.4, frost: 0, veil: 0.85, tint: 0.5 };

const isLocalhost = (req) => /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/i.test(req.headers.host || "");

export default async function handler(req, res) {
  if (!allow(req, res, ["GET", "POST", "DELETE"])) return;
  const secure = !isLocalhost(req);

  if (req.method === "GET") {
    const isOwner = isOwnerRequest(req.headers.cookie || "");
    res.setHeader("Vary", "Cookie");
    return json(res, 200, {
      configured: ownerConfigured(), isOwner,
      ...(isOwner ? { preview: OWNER_PREVIEW } : {}),
    });
  }

  if (req.method === "POST") {
    if (!ownerConfigured()) return json(res, 503, { error: "Владельческий доступ не настроен" });
    const { key } = await readJson(req);
    // 2026-12-19: 5 tries a network address, then 1, 2, 4 ... 60 minutes (api/_lib/limit.js). A database that can't be
    // reached doesn't lock the owner out: the key is then checked without the count (the gate fails open the same way)
    const ipKey = limitKey("owner-ip", clientIp(req));
    let gate = { ok: true };
    try { gate = await take(ipKey, RULES.ownerIp); } catch { /* no count */ }
    if (!gate.ok) return json(res, 429, { error: "Слишком много попыток", wait: gate.wait });
    if (!checkOwnerKey(key)) return json(res, 401, { error: "Неверный ключ" });
    await clear(ipKey).catch(() => {});
    res.setHeader("Set-Cookie", ownerCookie(makeOwnerToken(), { secure }));
    return json(res, 200, { ok: true, isOwner: true, preview: OWNER_PREVIEW });
  }

  // DELETE -> sign out of owner mode
  res.setHeader("Set-Cookie", clearOwnerCookie({ secure }));
  return json(res, 200, { ok: true, isOwner: false });
}
