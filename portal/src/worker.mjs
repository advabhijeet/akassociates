import {handleAuth} from "./auth.mjs";
import {cleanupExpired} from "./auth-safeguards.mjs";

const headers = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Content-Type": "application/json; charset=utf-8"
};

function json(body, status, extra = {}) {
  return new Response(JSON.stringify(body), {status, headers: {...headers, ...extra}});
}

// Missing flag preserves compatibility with pre-maintenance local environments.
// An unexpected supplied value fails closed rather than reopening the Portal.
function maintenanceActive(env) {
  const value = env?.PORTAL_MAINTENANCE_MODE;
  return value !== undefined && value !== "false";
}

export default {
  async scheduled(_controller, env) {
    // No credentials or identity data in scheduled logs. Reject on failure so
    // the platform reports the failed invocation. Only the staging DB is bound.
    if (maintenanceActive(env)) return;
    await cleanupExpired(env.DB);
  },
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/health") {
      if (request.method !== "GET") return json({error: "Method not allowed"}, 405, {Allow: "GET"});
      return json({status: "ok", stage: "foundation"}, 200);
    }
    // Before authentication, rate limits, sessions, provider calls or D1 work.
    // Applies to every non-health path and method, including logout/callbacks.
    if (maintenanceActive(env)) {
      return json({error: "Portal temporarily unavailable"}, 503, {"Retry-After": "300"});
    }
    const authenticated = await handleAuth(request, env, json, headers);
    if (authenticated) return authenticated;
    // Fail closed until explicitly enabled; unknown API paths remain unavailable.
    if (path === "/" || path === "/login" || path === "/logout" || path === "/auth" || path.startsWith("/auth/") || path === "/office" || path.startsWith("/office/") ||
        path === "/client" || path.startsWith("/client/") ||
        path === "/api" || path.startsWith("/api/") ||
        path === "/integrations" || path.startsWith("/integrations/")) {
      return json({error: "Portal not available"}, 503);
    }
    return json({error: "Not found"}, 404);
  }
};
