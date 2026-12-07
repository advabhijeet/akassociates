// P03D.6: shared associate scope. Only server-derived user IDs are bound.
// Historical access covers assigned closed matters, never archived matters.
export const associateLinkScope="EXISTS (SELECT 1 FROM matter_assignments ma JOIN users u ON u.id=ma.user_id JOIN staff_access_identities sa ON sa.user_id=u.id WHERE ma.matter_id=m.id AND ma.user_id=? AND u.role='associate' AND u.status='active')";
export const associateMatterScope="m.status IN ('active','closed') AND "+associateLinkScope;
