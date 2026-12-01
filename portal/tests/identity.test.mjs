import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPair, SignJWT, exportJWK, createLocalJWKSet} from "jose";
import {verifyAuth0IdToken, verifyCloudflareToken} from "../src/identity.mjs";
const cfg={auth0Issuer:"https://synthetic.jp.auth0.com/",auth0ClientId:"synthetic-client",
  accessIssuer:"https://synthetic.cloudflareaccess.com",accessAudience:"synthetic-aud"};
const {privateKey,publicKey}=await generateKeyPair("RS256");
const keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:"test",alg:"RS256",use:"sig"}]});
const issue=(issuer,audience,claims={},expiry="5m",key=privateKey)=>new SignJWT(claims)
  .setProtectedHeader({alg:"RS256",kid:"test"}).setIssuer(issuer).setAudience(audience)
  .setSubject("synthetic-sub").setIssuedAt().setExpirationTime(expiry).sign(key);
const claims={email:"staff@example.test",email_verified:true,nonce:"nonce-1"};
test("Auth0 accepts only verified signed identity with matching nonce, issuer and audience",async()=>{
  const valid=await issue(cfg.auth0Issuer,cfg.auth0ClientId,claims);
  assert.deepEqual(await verifyAuth0IdToken(valid,cfg,"nonce-1",keys),{issuer:cfg.auth0Issuer,subject:"synthetic-sub",email:"staff@example.test"});
  for(const [issuer,aud,p,expiry] of [
    ["https://other.test/",cfg.auth0ClientId,claims,"5m"],
    [cfg.auth0Issuer,"wrong",claims,"5m"],
    [cfg.auth0Issuer,cfg.auth0ClientId,{...claims,email_verified:false},"5m"],
    [cfg.auth0Issuer,cfg.auth0ClientId,{...claims,nonce:"wrong"},"5m"],
    [cfg.auth0Issuer,cfg.auth0ClientId,claims,"-1m"],
    [cfg.auth0Issuer,[cfg.auth0ClientId,"other"],claims,"5m"]
  ]) await assert.rejects(verifyAuth0IdToken(await issue(issuer,aud,p,expiry),cfg,"nonce-1",keys));
  const attacker=await generateKeyPair("RS256");
  await assert.rejects(verifyAuth0IdToken(await issue(cfg.auth0Issuer,cfg.auth0ClientId,claims,"5m",attacker.privateKey),cfg,"nonce-1",keys));
});
test("Access JWT validates application type, issuer, audience and signature",async()=>{
  const data={email:"staff@example.test",type:"app"};
  const valid=await issue(cfg.accessIssuer,[cfg.accessAudience],data);
  assert.equal((await verifyCloudflareToken(valid,cfg,keys)).subject,"synthetic-sub");
  for(const token of [
    await issue(cfg.accessIssuer,"wrong",data),
    await issue("https://other.cloudflareaccess.com",cfg.accessAudience,data),
    await issue(cfg.accessIssuer,cfg.accessAudience,{...data,type:"org"}),
    await issue(cfg.accessIssuer,cfg.accessAudience,data,"-1m"),
    "not-a-jwt"
  ]) await assert.rejects(verifyCloudflareToken(token,cfg,keys));
});
