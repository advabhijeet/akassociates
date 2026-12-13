import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import worker from "../src/worker.mjs";

const origin = "https://portal.example.test";
function guardedEnv(value) {
  return new Proxy({PORTAL_MAINTENANCE_MODE: value}, {
    get(target, key) {
      if (key === "PORTAL_MAINTENANCE_MODE") return target[key];
      throw new Error("Unexpected environment access: " + String(key));
    }
  });
}

test("maintenance blocks every non-health route and method before any binding access", async () => {
  const env = guardedEnv("true");
  const paths = ["/", "/login?area=office", "/auth/callback?code=synthetic",
    "/logout", "/office", "/office/matters/detail", "/office/hearings",
    "/api/office/session", "/api/office/hearings", "/client",
    "/api/client/session", "/integrations/google/callback", "/unknown",
    "/health/", "/HEALTH"];
  for (const path of paths) {
    for (const method of ["GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"]) {
      const response = await worker.fetch(new Request(origin + path, {
        method, headers: {Cookie:"synthetic=only", Authorization:"Bearer synthetic",
          "CF-Access-Jwt-Assertion":"synthetic", Origin:origin}
      }), env);
      assert.equal(response.status, 503, method + " " + path);
      assert.equal(response.headers.get("retry-after"), "300");
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
      assert.equal(response.headers.get("content-security-policy"),
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("location"), null);
      assert.equal(response.headers.get("set-cookie"), null);
      assert.deepEqual(await response.json(), {error:"Portal temporarily unavailable"});
    }
  }
});

test("health remains generic and database-independent in maintenance", async () => {
  for (const value of ["true", "false", undefined, "invalid"]) {
    const env = guardedEnv(value);
    const response = await worker.fetch(new Request(origin + "/health"), env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {status:"ok",stage:"foundation"});
    assert.equal(response.headers.get("cache-control"), "no-store");
    const post = await worker.fetch(new Request(origin + "/health", {method:"POST"}), env);
    assert.equal(post.status, 405);
    assert.equal(post.headers.get("allow"), "GET");
  }
});

test("maintenance and malformed supplied flags skip scheduled cleanup before DB access", async () => {
  for (const value of ["true", "TRUE", "", "invalid", true, false, null]) {
    const env = guardedEnv(value);
    await worker.scheduled({}, env);
    const response = await worker.fetch(new Request(origin + "/office"), env);
    assert.equal(response.status, 503);
  }
});

test("explicit false and absent maintenance flags retain normal dispatch and cleanup", async () => {
  for (const value of ["false", undefined]) {
    const env = {PORTAL_MAINTENANCE_MODE:value, PORTAL_AUTH_ENABLED:"false"};
    assert.equal((await worker.fetch(new Request(origin + "/office"), env)).status, 503);
    assert.equal((await worker.fetch(new Request(origin + "/unknown"), env)).status, 404);
    let batches = 0;
    env.DB = {
      prepare(sql) { return {bind(...params) {return {sql,params}}}; },
      async batch(statements) {
        batches++;
        assert.equal(statements.length, 3);
        for (const table of ["auth_attempts","portal_sessions","auth_rate_windows"])
          assert.ok(statements.some(s => s.sql.includes("DELETE FROM " + table)));
      }
    };
    await worker.scheduled({}, env);
    assert.equal(batches, 1);
    env.DB.batch = async () => {throw new Error("synthetic failure")};
    await assert.rejects(worker.scheduled({}, env), /synthetic failure/);
  }
});

test("committed staging flags remain disabled and ingress unchanged", () => {
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  for (const flag of ["PORTAL_MAINTENANCE_MODE", "PORTAL_AUTH_ENABLED",
    "PORTAL_STAFF_ACCESS_ENABLED", "PORTAL_HEARING_WORKFLOW_V2",
    "GOOGLE_DRIVE_ENABLED", "PORTAL_AUTH_DIAGNOSTICS"]) {
    assert.match(config, new RegExp('"' + flag + '"\\s*:\\s*"false"'));
  }
  assert.match(config, /"workers_dev"\s*:\s*false/);
  assert.match(config, /"preview_urls"\s*:\s*false/);
});
