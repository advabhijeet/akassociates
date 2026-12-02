// Staging abuse controls. Cloudflare counters are approximate and location-local.
// No raw IP is persisted or logged by application code.
export const ATTEMPT_CAP = 500;
export const CLEANUP_BATCH = 500;
const encoder = new TextEncoder();
export const AUTH_LIMITS = Object.freeze({
  login: Object.freeze({perIp:10, global:60}),
  callback: Object.freeze({perIp:20, global:120})
});
const RATE_WINDOW = 60;
const RATE_RETENTION = 120;
const RATE_CLEANUP_BATCH = 4000;

// A single SQLite UPSERT updates or resets a window on the primary. A denied
// request returns no row and cannot increment above the configured threshold.
async function consumeWindow(db, endpoint, key, limit) {
  const row = await db.prepare(`INSERT INTO auth_rate_windows(endpoint,rate_key,window_start,hits)
    VALUES(?,?,unixepoch(),1)
    ON CONFLICT(endpoint,rate_key) DO UPDATE SET
      hits=CASE WHEN window_start<=unixepoch()-? THEN 1 ELSE hits+1 END,
      window_start=CASE WHEN window_start<=unixepoch()-? THEN unixepoch() ELSE window_start END
    WHERE window_start<=unixepoch()-? OR hits<?
    RETURNING hits`).bind(endpoint,key,RATE_WINDOW,RATE_WINDOW,RATE_WINDOW,limit).first();
  return !!row;
}

async function privateRateKey(secret, ip) {
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),
    {name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes=new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode("ak-auth-ip-v1:"+ip)));
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}

export async function checkAuthLimit(request, binding, path, db, secret) {
  const limits=AUTH_LIMITS[path];
  if (!limits || !db || typeof secret!=="string" || !/^[A-Za-z0-9_-]{43}$/.test(secret))
    throw new Error("Database rate limiter unavailable");
  if (typeof binding?.limit !== "function") throw new Error("Rate limiter unavailable");
  const ip = request.headers.get("CF-Connecting-IP");
  // Only trust the Cloudflare-provided address at the direct public Worker ingress.
  // No workers.dev, preview URL, external forwarding Worker or spoofable XFF fallback.
  if (!ip || ip.length > 64 || !/^[0-9a-fA-F:.]+$/.test(ip)) throw new Error("Client address unavailable");
  const result = await binding.limit({key:"ak-portal-staging:"+path+":"+ip});
  if (typeof result?.success !== "boolean") throw new Error("Rate limiter unavailable");
  if (!result.success) return false;
  // Count all edge-admitted requests in a shared staging-wide window before
  // creating per-IP rows. The global cap bounds row creation from rotating IPs.
  const key=await privateRateKey(secret,ip.toLowerCase());
  if (!await consumeWindow(db,path,"global",limits.global)) return false;
  return consumeWindow(db,path,key,limits.perIp);
}

export function expiredAttempts(db, cutoff) {
  return db.prepare("DELETE FROM auth_attempts WHERE state_hash IN (SELECT state_hash FROM auth_attempts WHERE expires_at<=? ORDER BY expires_at LIMIT ?)").bind(cutoff,CLEANUP_BATCH);
}
export function expiredSessions(db, cutoff) {
  return db.prepare("DELETE FROM portal_sessions WHERE token_hash IN (SELECT token_hash FROM portal_sessions WHERE expires_at<=? ORDER BY expires_at LIMIT ?)").bind(cutoff,CLEANUP_BATCH);
}
export async function cleanupExpired(db, cutoff = Math.floor(Date.now()/1000)) {
  if (!db || !Number.isSafeInteger(cutoff) || cutoff<0) throw new Error("Cleanup unavailable");
  const rates=db.prepare(`DELETE FROM auth_rate_windows
    WHERE (endpoint,rate_key) IN (SELECT endpoint,rate_key FROM auth_rate_windows
      WHERE window_start<=? ORDER BY window_start LIMIT ?)`)
    .bind(cutoff-RATE_RETENTION,RATE_CLEANUP_BATCH);
  await db.batch([expiredAttempts(db,cutoff),expiredSessions(db,cutoff),rates]);
}
