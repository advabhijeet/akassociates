// Staging abuse controls. Cloudflare counters are approximate and location-local.
// No raw IP is persisted or logged by application code.
export const ATTEMPT_CAP = 500;
export const CLEANUP_BATCH = 500;
export async function checkAuthLimit(request, binding, path) {
  if (typeof binding?.limit !== "function") throw new Error("Rate limiter unavailable");
  const ip = request.headers.get("CF-Connecting-IP");
  // Only trust the Cloudflare-provided address at the direct public Worker ingress.
  // No workers.dev, preview URL, external forwarding Worker or spoofable XFF fallback.
  if (!ip || ip.length > 64 || !/^[0-9a-fA-F:.]+$/.test(ip)) throw new Error("Client address unavailable");
  const result = await binding.limit({key:"ak-portal-staging:"+path+":"+ip});
  if (typeof result?.success !== "boolean") throw new Error("Rate limiter unavailable");
  return result.success;
}

export function expiredAttempts(db, cutoff) {
  return db.prepare("DELETE FROM auth_attempts WHERE state_hash IN (SELECT state_hash FROM auth_attempts WHERE expires_at<=? ORDER BY expires_at LIMIT ?)").bind(cutoff,CLEANUP_BATCH);
}
export function expiredSessions(db, cutoff) {
  return db.prepare("DELETE FROM portal_sessions WHERE token_hash IN (SELECT token_hash FROM portal_sessions WHERE expires_at<=? ORDER BY expires_at LIMIT ?)").bind(cutoff,CLEANUP_BATCH);
}
export async function cleanupExpired(db, cutoff = Math.floor(Date.now()/1000)) {
  if (!db || !Number.isSafeInteger(cutoff) || cutoff<0) throw new Error("Cleanup unavailable");
  await db.batch([expiredAttempts(db,cutoff),expiredSessions(db,cutoff)]);
}
