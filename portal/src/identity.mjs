import {createRemoteJWKSet, jwtVerify} from "jose";

const resolvers = new Map();
function remoteKeys(url) {
  if (!resolvers.has(url)) resolvers.set(url, createRemoteJWKSet(new URL(url), {
    timeoutDuration: 5000, cooldownDuration: 30000, cacheMaxAge: 600000
  }));
  return resolvers.get(url);
}
function validText(s, max = 320) {
  return typeof s === "string" && s.length > 0 && s.length <= max && !/[\x00-\x1f\x7f]/.test(s);
}
export function normalizeEmail(s) {
  return validText(s) && s === s.trim() && /^[^\s@]+@[^\s@]+$/.test(s) ? s.toLowerCase() : null;
}
function checkToken(token) {
  if (!validText(token, 16384)) throw new Error("Invalid identity token");
}
export async function verifyAuth0IdToken(token, cfg, nonce, keys = remoteKeys(cfg.auth0Issuer + ".well-known/jwks.json")) {
  checkToken(token);
  const {payload: p} = await jwtVerify(token, keys, {
    issuer: cfg.auth0Issuer, audience: cfg.auth0ClientId, algorithms: ["RS256"],
    requiredClaims: ["sub", "exp", "iat", "nonce", "email", "email_verified"],
    maxTokenAge: "10m", clockTolerance: 5
  });
  const audiences = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (audiences.length !== 1 || audiences[0] !== cfg.auth0ClientId ||
      (p.azp !== undefined && p.azp !== cfg.auth0ClientId) ||
      p.nonce !== nonce || p.email_verified !== true ||
      !normalizeEmail(p.email) || !validText(p.sub, 255)) throw new Error("Invalid identity claims");
  return {issuer: p.iss, subject: p.sub, email: normalizeEmail(p.email)};
}
export async function verifyCloudflareToken(token, cfg, keys = remoteKeys(cfg.accessIssuer + "/cdn-cgi/access/certs")) {
  checkToken(token);
  const {payload: p} = await jwtVerify(token, keys, {
    issuer: cfg.accessIssuer, audience: cfg.accessAudience, algorithms: ["RS256"],
    requiredClaims: ["sub", "exp", "iat", "email", "type"],
    maxTokenAge: "8h", clockTolerance: 5
  });
  if (p.type !== "app" || !normalizeEmail(p.email) || !validText(p.sub, 255))
    throw new Error("Invalid Access identity");
  return {issuer: p.iss, subject: p.sub, email: normalizeEmail(p.email)};
}
