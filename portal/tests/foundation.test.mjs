import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";
import {canAccessOffice, canAccessMatter, canManageBilling, canViewClientBilling} from "../src/access-policy.mjs";

const person = (role, userId = "u1", status = "active") => ({role,userId,status});
const scope = {assignedUserIds:["a1"],authorizedClientUserIds:["c1"],approvedForClient:true};

test("anonymous and unrecognized roles denied", () => {
  for (const p of [null, person("unknown"), person("owner","u1","suspended"), person("client","c1","invited")]) {
    assert.equal(canAccessOffice(p),false);
    assert.equal(canAccessMatter(p,scope,"client"),false);
    assert.equal(canManageBilling(p),false);
    assert.equal(canViewClientBilling(p,["c1"]),false);
  }
});
test("office and billing separation", () => {
  assert.equal(canAccessOffice(person("owner")),true);
  assert.equal(canAccessOffice(person("associate")),true);
  assert.equal(canAccessOffice(person("accounts")),true);
  assert.equal(canAccessOffice(person("client")),false);
  assert.equal(canManageBilling(person("accounts")),true);
  assert.equal(canManageBilling(person("associate")),false);
});
test("matter assignments and client publication boundaries", () => {
  assert.equal(canAccessMatter(person("owner"),scope),true);
  assert.equal(canAccessMatter(person("associate","a1"),scope),true);
  assert.equal(canAccessMatter(person("associate","a2"),scope),false);
  assert.equal(canAccessMatter(person("accounts"),scope),false);
  assert.equal(canAccessMatter(person("client","c1"),scope),false);
  assert.equal(canAccessMatter(person("client","c1"),scope,"client"),true);
  assert.equal(canAccessMatter(person("client","c2"),scope,"client"),false);
  assert.equal(canAccessMatter(person("client","c1"),{...scope,approvedForClient:false},"client"),false);
});
test("client billing scope", () => {
  assert.equal(canViewClientBilling(person("client","c1"),["c1"]),true);
  assert.equal(canViewClientBilling(person("client","c2"),["c1"]),false);
  assert.equal(canViewClientBilling(person("associate"),["u1"]),false);
});
test("health is generic and all portal routes fail closed", async () => {
  const request = (path,method="GET") => worker.fetch(new Request("https://portal.example.test"+path,{method}));
  const health=await request("/health");
  assert.equal(health.status,200);
  assert.deepEqual(await health.json(),{status:"ok",stage:"foundation"});
  assert.equal(health.headers.get("cache-control"),"no-store");
  assert.match(health.headers.get("x-robots-tag"),/noindex/);
  assert.equal((await request("/health","POST")).status,405);
  for (const path of ["/","/office","/office/cases","/client","/client/bills","/api","/api/clients","/integrations","/integrations/google/connect","/integrations/google/callback?code=synthetic&state=synthetic"]) {
    assert.equal((await request(path)).status,503);
    assert.equal((await request(path,"POST")).status,503);
  }
  assert.equal((await request("/database/migrations/0001_foundation.sql")).status,404);
});
