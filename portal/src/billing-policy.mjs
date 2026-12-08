// Operation-level policy, not authentication. Call only with a freshly
// verified server-derived principal; enforce again in transactional writes.
// P04 exposes no client financial routes. Keep legal permissions separate.
import {canManageBilling} from "./access-policy.mjs";

const shared = new Set([
  "dashboard.read", "billing-identifiers.read", "profile.read",
  "fee.read", "quotation.read", "quotation.draft",
  "invoice.read", "invoice.draft", "payment.read", "payment.record",
  "allocation.read", "allocation.manage", "ledger.read", "reports.read",
  "document.read"
]);
const ownerOnly = new Set([
  "profile.write", "fee.write", "quotation.approve",
  "invoice.issue", "invoice.revise", "invoice.cancel",
  "payment.refund", "payment.reverse", "adjustment.approve",
  "settings.write", "audit.read"
]);
export function canPerformBillingAction(principal, action) {
  if (!canManageBilling(principal) || typeof action !== "string") return false;
  return shared.has(action) || (principal.role === "owner" && ownerOnly.has(action));
}
