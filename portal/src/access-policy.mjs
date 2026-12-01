// Pure authorization rules. Only server-derived verified session principals and
// freshly loaded database relationships may be supplied by future API handlers.
const staffRoles = new Set(["owner", "associate", "accounts"]);
function active(p) {
  return p?.status === "active" && typeof p.userId === "string" && p.userId.length > 0;
}
export function canAccessOffice(p) {
  return active(p) && staffRoles.has(p.role);
}
export function canAccessMatter(p, scope, audience = "internal") {
  if (!active(p) || !scope || !["internal", "client"].includes(audience)) return false;
  if (p.role === "owner") return true;
  if (p.role === "associate") return scope.assignedUserIds?.includes(p.userId) === true;
  if (p.role === "client" && audience === "client") {
    return scope.approvedForClient === true && scope.authorizedClientUserIds?.includes(p.userId) === true;
  }
  return false;
}
export function canManageBilling(p) {
  return active(p) && (p.role === "owner" || p.role === "accounts");
}
export function canViewClientBilling(p, authorizedClientUserIds) {
  if (!active(p)) return false;
  if (canManageBilling(p)) return true;
  return p.role === "client" && authorizedClientUserIds?.includes(p.userId) === true;
}
