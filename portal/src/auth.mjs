import {BILLING_BASE,billingDetailHref} from "./billing-directory.mjs";
import {canPerformBillingAction} from "./billing-policy.mjs";
import {mutateBillingProfile} from "./billing-profile-mutations.mjs";
import {mutateFeeArrangement} from "./fee-arrangement-mutations.mjs";
import {feeDetailHref} from "./fee-directory.mjs";
import {mutateQuotation} from "./quotation-mutations.mjs";
import {quotationDetailHref} from "./quotation-directory.mjs";
import {ATTEMPT_CAP, checkAuthLimit, expiredAttempts, expiredSessions} from "./auth-safeguards.mjs";
import {canAccessOffice} from "./access-policy.mjs";
import {isOfficePage,canViewOfficePage,officePage} from "./office-workspace.mjs";
import {mutateClient} from "./client-mutations.mjs";
import {detailHref} from "./client-directory.mjs";
import {mutateMatter} from "./matter-mutations.mjs";
import {mutateOnboarding} from "./onboarding-mutations.mjs";
import {onboardingDetailHref} from "./onboarding-directory.mjs";
import {mutateAssociateMatter} from "./associate-matter-mutations.mjs";
import {mutateStaff} from "./staff-mutations.mjs";
import {staffDetailHref} from "./staff-directory.mjs";
import {mutateDraft} from "./client-draft-mutations.mjs";
import {approveDraft} from "./draft-approval.mjs";
import {mutatePublication} from "./publication-mutations.mjs";
import {CLIENT_HEARINGS,CLIENT_HEARING_DETAIL,clientHearingData} from "./client-hearings.mjs";
import {isClientHearingPage,clientHearingPage} from "./client-workspace.mjs";
import {mutateHearingWorkflow} from "./hearing-workflow.mjs";
import {mutateFollowupUpdate,mutateFollowupAction,reviseFollowupListing,editFollowupParticulars} from "./hearing-followup-update.mjs";
import {hearingV2Href} from "./hearing-workspace-v2.mjs";
import {hearingDetailHref} from "./hearing-directory.mjs";
import {mutateAssignment} from "./assignment-mutations.mjs";
import {privateFields} from "./private-read.mjs";
import {matterDetailHref} from "./matter-directory.mjs";
import {normalizeEmail, verifyAuth0IdToken, verifyCloudflareToken} from "./identity.mjs";

const SESSION = "__Host-ak_session";
const ATTEMPT = "__Host-ak_attempt";
const ATTEMPT_TTL = 600;
const SESSION_TTL = 3600;
const encoder = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const hash = async value => b64(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(value))));
const opaque = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const cookie = (name,value,age) => name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
function readCookie(request, name) {
  const matches = (request.headers.get("Cookie") || "").split(";").map(v=>v.trim()).filter(v=>v.startsWith(name+"="));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(name.length+1);
  return opaque(value) ? value : null;
}
const staffPath = path => path === "/office" || path.startsWith("/office/") ||
  path === "/api/office" || path.startsWith("/api/office/") ||
  path === "/integrations" || path.startsWith("/integrations/");
const clientPath = path => path === "/client" || path.startsWith("/client/") ||
  path === "/api/client" || path.startsWith("/api/client/");
const one = (url,key) => url.searchParams.getAll(key).length === 1 ? url.searchParams.get(key) : null;

export function config(env) {
  if (env?.PORTAL_AUTH_ENABLED !== "true" || !env.DB ||
      env.PORTAL_ORIGIN !== "https://portal-staging.chambersofak.in" ||
      typeof env.AUTH0_CLIENT_SECRET !== "string" || !env.AUTH0_CLIENT_SECRET ||
      !/^[a-z0-9-]+\.[a-z0-9-]+\.auth0\.com$/.test(env.AUTH0_DOMAIN || "") ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(env.AUTH0_CLIENT_ID || "") ||
      !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.CF_ACCESS_TEAM_DOMAIN || "") ||
      !/^[a-f0-9]{64}$/.test(env.CF_ACCESS_AUD || "")) return null;
  return {
    origin: env.PORTAL_ORIGIN, auth0Issuer: "https://"+env.AUTH0_DOMAIN+"/",
    auth0ClientId: env.AUTH0_CLIENT_ID, auth0Secret: env.AUTH0_CLIENT_SECRET,
    redirectUri: env.PORTAL_ORIGIN+"/auth/callback",
    accessIssuer: "https://"+env.CF_ACCESS_TEAM_DOMAIN, accessAudience: env.CF_ACCESS_AUD,
    staffEnabled: env.PORTAL_STAFF_ACCESS_ENABLED === "true",
    hearingWorkflowV2: env.PORTAL_HEARING_WORKFLOW_V2 === "true"
  };
}
const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args);
async function member(db,id) {
  return !!await stmt(db,"SELECT 1 AS ok FROM client_memberships m JOIN clients c ON c.id=m.client_id WHERE m.user_id=? AND m.status='active' AND c.status='active' LIMIT 1",id).first();
}
async function currentSession(request, db) {
  const raw = readCookie(request,SESSION);
  if (!raw) return null;
  const row = await stmt(db,`SELECT u.id AS userId,u.email,u.role,u.status,s.email AS session_email,s.role AS session_role
    FROM portal_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>?`,await hash(raw),now()).first();
  if (!row || row.status !== "active" || normalizeEmail(row.email) !== row.session_email || row.role !== row.session_role) return null;
  return {userId:row.userId,email:normalizeEmail(row.email),role:row.role,status:row.status};
}
async function staffAuthorized(db,p,access) {
  if (!canAccessOffice(p) || !access || access.email !== p.email) return false;
  return !!await stmt(db,"SELECT 1 AS ok FROM staff_access_identities WHERE user_id=? AND issuer=? AND subject=?",p.userId,access.issuer,access.subject).first();
}
class ExchangeFailure extends Error {
  constructor(stage) { super("Identity exchange failed"); this.stage=stage; }
}
// Manual redirects work across Workers runtimes. Never follow a redirect
// carrying an authorization code, client secret or PKCE verifier.
export async function exchange(code,verifier,cfg,requestFetch=fetch) {
  let response;
  try {
    response = await requestFetch(cfg.auth0Issuer+"oauth/token",{
      method:"POST",redirect:"manual",signal:AbortSignal.timeout(10000),
      headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
      body:new URLSearchParams({grant_type:"authorization_code",client_id:cfg.auth0ClientId,
        client_secret:cfg.auth0Secret,code,code_verifier:verifier,redirect_uri:cfg.redirectUri}).toString()
    });
  } catch { throw new ExchangeFailure("exchange_transport_failed"); }
  if (!response.ok) {
    // Only fixed categories are logged, never provider response bodies or error strings.
    const status=response.status;
    if(response.body) { try { await response.body.cancel(); } catch {} }
    throw new ExchangeFailure(status>=300&&status<400?"exchange_redirect_rejected":
      status===400?"exchange_http_bad_request":status===401?"exchange_http_unauthorized":
      status===403?"exchange_http_forbidden":status===429?"exchange_http_rate_limited":
      status>=500?"exchange_http_upstream_error":"exchange_http_other_error");
  }
  let data;
  try { data=await response.json(); }
  catch { throw new ExchangeFailure("exchange_invalid_json"); }
  if (typeof data?.id_token !== "string" || !data.id_token)
    throw new ExchangeFailure("exchange_missing_id_token");
  return data.id_token;
}
function redirect(location, cookies, headers) {
  const h = new Headers(headers); h.set("Location",location);
  for (const c of cookies || []) h.append("Set-Cookie",c);
  return new Response(null,{status:303,headers:h});
}

// Only fixed HTML and validated configuration are rendered. No request or
// identity fields, external assets, scripts, or inline styles.
function logoutPage(headers, cfg, complete=false) {
  const h=new Headers(headers);
  h.set("Content-Type","text/html; charset=utf-8");
  // Native HTML POST navigation applies referrer policy to Origin as well.
  // Preserve the same-origin Origin header without disclosing cross-origin referrers.
  if (!complete) h.set("Referrer-Policy","same-origin");
  h.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' "+cfg.auth0Issuer+"v2/logout");
  const body=complete
    ? '<h1>Portal sign-out</h1><p>Your portal logout has returned. Staff: Cloudflare Access is a separate session.</p><p>Signing out of Cloudflare Access signs you out of other applications in the same Access organisation as well.</p><p><a href="/cdn-cgi/access/logout">Sign out of Cloudflare Access (all applications)</a></p><p><a href="/">Return to portal home</a></p>'
    : '<h1>Sign out of Chambers of AK</h1><p>End your portal session and continue to Auth0 sign-out.</p><form action="/logout" method="post"><button type="submit">Sign out</button></form><p><a href="/">Cancel</a></p><p>Staff: after signing out, you can also end your Cloudflare Access session. This affects other applications in the same Access organisation.</p>';
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Chambers of AK — Sign out</title></head><body><main>'+body+'</main></body></html>',{status:200,headers:h});
}

function clientFormError(headers,status,resource="client"){
  const h=new Headers(headers);
  h.set("Content-Type","text/html; charset=utf-8");
  h.set("Cache-Control","no-store");
  h.set("Referrer-Policy","no-referrer");
  h.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  const message=status===409?"The record could not be changed. It may have changed since you opened it, already been submitted, or have active dependencies. Reopen the record before trying again.":"The submitted form was invalid. Reopen the form and check its fields.";
  const billing=resource==="billing",matter=resource==="matter",hearing=resource==="hearing",staff=resource==="staff",title=billing?"Billing update not completed":staff?"Staff update not completed":hearing?"Hearing update not completed":matter?"Matter update not completed":"Client update not completed",back=billing?BILLING_BASE:staff?"/office/staff":hearing?"/office/hearings":matter?"/office/matters":"/office/clients",label=billing?"Return to Billing":staff?"Return to Staff":hearing?"Return to Hearings":matter?"Return to Cases &amp; matters":"Return to Clients";
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title></head><body><main><h1>'+title+'</h1><p>'+message+'</p><p><a href="'+back+'">'+label+'</a></p></main></body></html>',{status,headers:h});
}

// Dependency injection is only for synthetic tests. Production calls default providers.
export function createAuthHandler(deps = {}) {
  const getIdentity = deps.verifyId || verifyAuth0IdToken;
  const getAccess = deps.verifyAccess || verifyCloudflareToken;
  const tokenExchange = deps.exchange || exchange;
  const report = deps.report || (stage => console.warn("ak-auth-diagnostic:" + stage));
  return async function handleAuth(request,env,json,headers) {
    const cfg = config(env);
    if (!cfg) return null;
    const url = new URL(request.url), path = url.pathname, db = env.DB;
    // Only constant labels, never values from requests, errors, tokens or identities.
    const diagnostic = stage => {
      if (env.PORTAL_AUTH_DIAGNOSTICS === "true") {
        try { report(stage); } catch { /* diagnostics must not change authorization */ }
      }
    };
    let callbackStage = "callback_entry";
    const callbackDenied = stage => { diagnostic(stage); return denied(); };
    const denied = () => json({error:"Access denied"},403);
    const unavailable = () => json({error:"Portal not available"},503);
    const unauthorized = () => json({error:"Authentication required"},401);
    const limited = () => json({error:"Too many requests"},429,{"Retry-After":"60"});
    const method = allowed => json({error:"Method not allowed"},405,{Allow:allowed});
    if (url.origin !== cfg.origin) return denied();
    // All new non-read handlers must independently require same-origin and CSRF validation.
    try {
      if (path === "/") {
        if (request.method !== "GET") return method("GET");
        if (one(url,"signed_out")==="1") return logoutPage(headers,cfg,true);
        return json({status:"staging",office:"/office",client:"/client"},200);
      }
      if (path === "/login") {
        if (request.method !== "GET") return method("GET");
        if (!await checkAuthLimit(request,env.LOGIN_LIMITER,"login",db,env.PORTAL_RATE_LIMIT_KEY)) return limited();
        const area = url.searchParams.has("area") ? one(url,"area") : "client";
        if (!["office","client"].includes(area)) return denied();
        if (area === "office" && !cfg.staffEnabled) return unavailable();
        const state=random(), browser=random(), nonce=random(), verifier=random();
        await expiredAttempts(db,now()).run();
        // The cap and insertion are one SQL statement, not a racy read-then-write.
        const inserted=await stmt(db,`INSERT INTO auth_attempts(state_hash,browser_hash,nonce,verifier,area,expires_at)
          SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM auth_attempts) < ? RETURNING state_hash`,
          await hash(state),await hash(browser),nonce,verifier,area,now()+ATTEMPT_TTL,ATTEMPT_CAP).first();
        if (!inserted) return limited();
        const authorize = new URL(cfg.auth0Issuer+"authorize");
        authorize.search = new URLSearchParams({response_type:"code",client_id:cfg.auth0ClientId,
          redirect_uri:cfg.redirectUri,scope:"openid email",state,nonce,code_challenge:await hash(verifier),
          code_challenge_method:"S256",prompt:"login"}).toString();
        return redirect(authorize.toString(),[cookie(ATTEMPT,browser,ATTEMPT_TTL)],headers);
      }
      if (path === "/auth/callback") {
        if (request.method !== "GET") return method("GET");
        if (!await checkAuthLimit(request,env.CALLBACK_LIMITER,"callback",db,env.PORTAL_RATE_LIMIT_KEY)) return limited();
        const state=one(url,"state"), code=one(url,"code"), browser=readCookie(request,ATTEMPT);
        if (!opaque(state)) return callbackDenied("callback_invalid_state");
        if (!browser) return callbackDenied("callback_invalid_browser_cookie");
        if (!code || code.length>2048 || url.searchParams.has("error")) return callbackDenied("callback_invalid_code");
        callbackStage = "callback_attempt_lookup";
        // Consume exactly once, atomically, before contacting the identity provider.
        const attempt=await stmt(db,"DELETE FROM auth_attempts WHERE state_hash=? AND browser_hash=? AND expires_at>? RETURNING nonce,verifier,area",
          await hash(state),await hash(browser),now()).first();
        if (!attempt) return callbackDenied("callback_attempt_not_matched");
        if (attempt.area === "office" && !cfg.staffEnabled) {
          diagnostic("callback_staff_disabled"); return unavailable();
        }
        let token, identity;
        try { token=await tokenExchange(code,attempt.verifier,cfg); }
        catch (error) {
          if (error instanceof ExchangeFailure) diagnostic(error.stage);
          return callbackDenied("callback_token_exchange_rejected");
        }
        try { identity=await getIdentity(token,cfg,attempt.nonce); }
        catch { return callbackDenied("callback_id_token_rejected"); }
        callbackStage = "callback_user_lookup";
        const row=await stmt(db,"SELECT id AS userId,email,role,status,staff_revision FROM users WHERE issuer=? AND subject=?",identity.issuer,identity.subject).first();
        if (!row || row.status!=="active" || normalizeEmail(row.email)!==identity.email) return callbackDenied("callback_user_rejected");
        if (attempt.area==="office" ? !canAccessOffice(row) : row.role!=="client" || !await member(db,row.userId)) return callbackDenied("callback_role_rejected");
        callbackStage = "callback_session_write";
        // Office session alone grants no office access: Access JWT and immutable mapping
        // are independently required on every staff request, including future APIs.
        const raw=random(), old=readCookie(request,SESSION);
        const writes=[expiredSessions(db,now())];
        if (old) writes.push(stmt(db,"DELETE FROM portal_sessions WHERE token_hash=?",await hash(old)));
        // Recheck identity and account revision in the same transaction as
        // session issuance. An in-flight callback must not resurrect a
        // session across suspension/reactivation or role reassignment.
        const membership=attempt.area==="client"?" AND EXISTS (SELECT 1 FROM client_memberships cm JOIN clients c ON c.id=cm.client_id WHERE cm.user_id=users.id AND cm.status='active' AND c.status='active')":"";
        writes.push(stmt(db,"INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) SELECT ?,id,?,?,? FROM users WHERE id=? AND issuer=? AND subject=? AND lower(trim(email))=? AND role=? AND status='active' AND staff_revision=?"+membership,
          await hash(raw),identity.email,row.role,now()+SESSION_TTL,row.userId,identity.issuer,identity.subject,identity.email,row.role,row.staff_revision));
        const issued=await db.batch(writes);
        if(issued?.at(-1)?.meta?.changes!==1)return callbackDenied("callback_user_changed");
        diagnostic("callback_session_created");
        return redirect(cfg.origin+"/"+attempt.area,[cookie(SESSION,raw,SESSION_TTL),cookie(ATTEMPT,"",0)],headers);
      }
      if (path === "/logout") {
        if (request.method === "GET") return logoutPage(headers,cfg);
        if (request.method !== "POST") return method("GET, POST");
        if (request.headers.get("Origin") !== cfg.origin) return denied();
        const raw=readCookie(request,SESSION), pending=readCookie(request,ATTEMPT);
        const writes=[];
        if (raw) writes.push(stmt(db,"DELETE FROM portal_sessions WHERE token_hash=?",await hash(raw)));
        if (pending) writes.push(stmt(db,"DELETE FROM auth_attempts WHERE browser_hash=?",await hash(pending)));
        if (writes.length) await db.batch(writes);
        const end=new URL(cfg.auth0Issuer+"v2/logout");
        // Auth0 v2 logout validates the allowlisted base URL, excluding query
        // parameters. The query selects a fixed, non-authoritative page.
        end.search=new URLSearchParams({client_id:cfg.auth0ClientId,returnTo:cfg.origin+"/?signed_out=1"}).toString();
        return redirect(end.toString(),[cookie(SESSION,"",0),cookie(ATTEMPT,"",0)],headers);
      }
      if (staffPath(path)) {
        if (!cfg.staffEnabled) return unavailable();
        const action=path.match(/^\/office\/clients\/(create|edit|archive|restore)$/)?.[1];
        const matterAction=path.match(/^\/office\/matters\/(create|edit|add-clients|close|reopen|archive|restore)$/)?.[1];
        const associateEdit=path==="/office/matters/associate-edit";
        const assignmentAction=path.match(/^\/office\/matters\/(assign|revoke)$/)?.[1];
        const workflowAction=path.match(/^\/office\/hearings\/workflow\/(schedule|revise|record-outcome|adjourn|cancel|correct)$/)?.[1];
        const followupAction=path.match(/^\/office\/hearings\/workflow\/(update|resolve-followup|enrich-followup|correct-followup|revise-listing|edit-particulars|correct-record)$/)?.[1];
        const hearingAction=path.match(/^\/office\/hearings\/(create|edit|complete|cancel)$/)?.[1];
        const draftAction=path.match(/^\/office\/hearings\/(save-draft|approve-draft)$/)?.[1];
        const publicationAction=path.match(/^\/office\/hearings\/(publish|withdraw)$/)?.[1];
        const staffAction=path.match(/^\/office\/staff\/(edit-profile|suspend|activate|change-role)$/)?.[1];
        const onboardingAction=path.match(/^\/office\/staff\/onboarding\/(request|cancel|link)$/)?.[1];
        const privateRead=path.match(/^\/office\/(clients|matters|staff)\/search$/)?.[1];
        const picker=path==="/office/matters/pick-clients";
        const billingAction=path.match(/^\/office\/billing\/profiles\/(create|revise)$/)?.[1];
        const billingSearch=path===BILLING_BASE+"/search";
        const feeAction=path.match(/^\/office\/billing\/fees\/(create|revise|end)$/)?.[1];
        const quoteAction=path.match(/^\/office\/billing\/quotations\/(create|revise|reopen|approve|withdraw)$/)?.[1];
        const allowed=quoteAction||feeAction||billingAction||billingSearch||action||matterAction||associateEdit||assignmentAction||hearingAction||workflowAction||followupAction||draftAction||publicationAction||staffAction||onboardingAction||privateRead||picker?"POST":"GET";
        if (request.method !== allowed) return method(allowed);
        let access;
        try { access=await getAccess(request.headers.get("Cf-Access-Jwt-Assertion"),cfg); }
        catch { return denied(); }
        if (!access) return denied();
        const p=await currentSession(request,db);
        if (!p) return isOfficePage(path) ? redirect(cfg.origin+"/login?area=office",[],headers) : unauthorized();
        if (!await staffAuthorized(db,p,access)) return denied();
        // Check the schema only after authenticated staff authorization. A
        // disabled workflow with recorded data enters hearing maintenance mode.
        const hearingSurface=path==="/office/hearings"||path.startsWith("/office/hearings/")||path==="/office"||path==="/office/matters/detail";
        let hearingSchema=false;
        if(hearingSurface&&["owner","associate"].includes(p.role)){
          const schema=await stmt(db,"SELECT COUNT(*) n FROM sqlite_master WHERE type=\'table\' AND name IN (\'hearing_followups\',\'hearing_followup_history\')").first();
          if(!schema||![0,1,2].includes(schema.n)||schema.n===1)return unavailable();
          hearingSchema=schema.n===2;
          if(cfg.hearingWorkflowV2&&!hearingSchema)return unavailable();
          if(!cfg.hearingWorkflowV2&&hearingSchema){
            const used=await stmt(db,"SELECT EXISTS (SELECT 1 FROM hearing_followups) OR EXISTS (SELECT 1 FROM hearing_followup_history) used").first();
            if(!used||![0,1].includes(used.used))return unavailable();
            if(used.used===1){
              if(workflowAction||hearingAction||draftAction||publicationAction)return clientFormError(headers,409,"hearing");
              if(!followupAction)return unavailable();
            }
          }
        }
        if(billingSearch){
          if(!canPerformBillingAction(p,"profile.read"))return denied();
          const parsed=await privateFields(request,cfg.origin);
          if(parsed.status===403)return denied();
          if(parsed.status!==200)return clientFormError(headers,400,"billing");
          return await officePage(db,p,BILLING_BASE,headers,new URL(BILLING_BASE,cfg.origin),readCookie(request,SESSION),parsed.fields);
        }
        if(quoteAction){
          if(!canPerformBillingAction(p,["create","revise"].includes(quoteAction)?"quotation.draft":"quotation.approve"))return denied();
          const result=await mutateQuotation(db,p,access,readCookie(request,SESSION),request,cfg.origin,quoteAction);
          if(result.status===303)return redirect(cfg.origin+quotationDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"billing");
          if(result.status===403)return denied();
          return unavailable();
        }
        if(feeAction){
          if(!canPerformBillingAction(p,"fee.write"))return denied();
          const result=await mutateFeeArrangement(db,p,access,readCookie(request,SESSION),request,cfg.origin,feeAction);
          if(result.status===303)return redirect(cfg.origin+feeDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"billing");
          if(result.status===403)return denied();
          return unavailable();
        }
        if(billingAction){
          if(!canPerformBillingAction(p,"profile.write"))return denied();
          const result=await mutateBillingProfile(db,p,access,readCookie(request,SESSION),request,cfg.origin,billingAction);
          if(result.status===303)return redirect(cfg.origin+billingDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"billing");
          if(result.status===403)return denied();
          return unavailable();
        }
        if(privateRead||picker){
          if(p.role!=="owner"&&!(p.role==="associate"&&!picker&&["clients","matters"].includes(privateRead)))return denied();
          const parsed=await privateFields(request,cfg.origin);
          if(parsed.status===403)return denied();
          if(parsed.status!==200)return clientFormError(headers,400,privateRead==="staff"?"staff":privateRead==="matters"||picker?"matter":"client");
          const base=picker?"/office/matters/new":"/office/"+privateRead;
          return await officePage(db,p,base,headers,new URL(base,cfg.origin),readCookie(request,SESSION),parsed.fields);
        }
        if (action) {
          if(p.role!=="owner")return denied();
          const result=await mutateClient(db,p,access,readCookie(request,SESSION),request,cfg.origin,action);
          if(result.status===303)return redirect(cfg.origin+detailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status);
          if(result.status===403)return denied();
          return unavailable();
        }
        if (onboardingAction) {
          if(p.role!=="owner")return denied();
          const result=await mutateOnboarding(db,p,access,readCookie(request,SESSION),request,cfg,onboardingAction);
          if(result.status===303)return redirect(cfg.origin+onboardingDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"staff");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (staffAction) {
          if(p.role!=="owner")return denied();
          const result=await mutateStaff(db,p,access,readCookie(request,SESSION),request,cfg.origin,staffAction);
          if(result.status===303)return redirect(cfg.origin+staffDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"staff");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (draftAction) {
          if(!["owner","associate"].includes(p.role)||draftAction==="approve-draft"&&p.role!=="owner")return denied();
          const result=await (draftAction==="approve-draft"?approveDraft:mutateDraft)(db,p,access,readCookie(request,SESSION),request,cfg.origin);
          if(result.status===303)return redirect(cfg.origin+(cfg.hearingWorkflowV2?hearingV2Href(result.id,"client-updates"):hearingDetailHref(result.id)),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"hearing");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (publicationAction) {
          if(p.role!=="owner")return denied();
          if(publicationAction==="publish")return clientFormError(headers,409,"hearing");
          const result=await mutatePublication(db,p,access,readCookie(request,SESSION),request,cfg.origin,publicationAction);
          if(result.status===303)return redirect(cfg.origin+(cfg.hearingWorkflowV2?hearingV2Href(result.id,"client-updates"):hearingDetailHref(result.id)),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"hearing");
          if(result.status===403)return denied();
          return unavailable();
        }
        // Retire the old lifecycle routes: an old open form must not bypass full revision history.
        if (hearingAction) {
          if(p.role!=="owner")return denied();
          return clientFormError(headers,409,"hearing");
        }
        if(followupAction){
          if(!cfg.hearingWorkflowV2||!["owner","associate"].includes(p.role))return denied();
          const raw=readCookie(request,SESSION);
          const result=await (followupAction==="update"?mutateFollowupUpdate(db,p,access,raw,request,cfg.origin):followupAction==="revise-listing"?reviseFollowupListing(db,p,access,raw,request,cfg.origin):["edit-particulars","correct-record"].includes(followupAction)?editFollowupParticulars(db,p,access,raw,request,cfg.origin,followupAction):mutateFollowupAction(db,p,access,raw,request,cfg.origin,followupAction));
          if(result.status===303)return redirect(cfg.origin+hearingV2Href(result.id,"proceedings"),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"hearing");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (workflowAction) {
          if(!["owner","associate"].includes(p.role))return denied();
          if(cfg.hearingWorkflowV2&&workflowAction!=="schedule")return clientFormError(headers,409,"hearing");
          const result=await mutateHearingWorkflow(db,p,access,readCookie(request,SESSION),request,cfg.origin,workflowAction,{legacyEmptySchema:hearingSchema&&!cfg.hearingWorkflowV2,independentV2:cfg.hearingWorkflowV2});
          if(result.status===303)return redirect(cfg.origin+hearingDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"hearing");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (assignmentAction) {
          if(p.role!=="owner")return denied();
          const result=await mutateAssignment(db,p,access,readCookie(request,SESSION),request,cfg.origin,assignmentAction);
          if(result.status===303)return redirect(cfg.origin+matterDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"matter");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (associateEdit) {
          if(p.role!=="associate")return denied();
          const result=await mutateAssociateMatter(db,p,access,readCookie(request,SESSION),request,cfg.origin);
          if(result.status===303)return redirect(cfg.origin+matterDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"matter");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (matterAction) {
          if(p.role!=="owner")return denied();
          const result=await mutateMatter(db,p,access,readCookie(request,SESSION),request,cfg.origin,matterAction);
          if(result.status===303)return redirect(cfg.origin+matterDetailHref(result.id),[],headers);
          if(result.status===400||result.status===409)return clientFormError(headers,result.status,"matter");
          if(result.status===403)return denied();
          return unavailable();
        }
        if (path==="/api/office/session") return json({status:"authenticated",area:"office",role:p.role},200);
        if (isOfficePage(path)) {
          if (!canViewOfficePage(p,path)) return denied();
          return await officePage(db,p,path,headers,url,readCookie(request,SESSION),null,cfg);
        }
        return unavailable();
      }
      if (clientPath(path)) {
        if (request.method !== "GET") return method("GET");
        const p=await currentSession(request,db);
        if (!p) return isClientHearingPage(path) ? redirect(cfg.origin+"/login?area=client",[],headers) : unauthorized();
        if (p.role!=="client" || !await member(db,p.userId)) return denied();
        if (path==="/api/client/session") return json({status:"authenticated",area:"client",role:"client"},200);
        if (isClientHearingPage(path)) return await clientHearingPage(db,p,url,headers);
        if (path===CLIENT_HEARINGS||path===CLIENT_HEARING_DETAIL){const result=await clientHearingData(db,p,url);return json(result.body,result.status); }
        return unavailable();
      }
      return null;
    } catch {
      // No upstream errors, callback parameters, raw tokens or credentials in logs/responses.
      if (path === "/auth/callback") diagnostic(callbackStage + "_failed");
      return unavailable();
    }
  };
}
export const handleAuth=createAuthHandler();
