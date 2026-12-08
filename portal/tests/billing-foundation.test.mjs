import test from "node:test";
import assert from "node:assert/strict";
import {canPerformBillingAction} from "../src/billing-policy.mjs";
import {parseINRPaise, sumPaise, formatINRPaise, indianFinancialYear} from "../src/billing-money.mjs";

test("P04.1 explicit role/action permissions, unknown actions fail closed", () => {
  const shared = ["dashboard.read","billing-identifiers.read","profile.read","fee.read",
    "quotation.read","quotation.draft","invoice.read","invoice.draft","payment.read",
    "payment.record","allocation.read","allocation.manage","ledger.read","reports.read","document.read"];
  const restricted = ["profile.write","fee.write","quotation.approve","invoice.issue",
    "invoice.revise","invoice.cancel","payment.refund","payment.reverse",
    "adjustment.approve","settings.write","audit.read"];
  for (const role of ["owner","accounts","associate","client","unknown"]) {
    const p = {userId:"synthetic",role,status:"active"};
    for (const a of shared) assert.equal(canPerformBillingAction(p,a),["owner","accounts"].includes(role),role+" "+a);
    for (const a of restricted) assert.equal(canPerformBillingAction(p,a),role==="owner",role+" "+a);
    for (const a of ["unknown","toString","__proto__","invoice.issue ",null,42])
      assert.equal(canPerformBillingAction(p,a),false);
  }
  for (const p of [null,{}, {role:"owner",status:"active"},
    {role:"owner",status:"active",userId:""},
    {role:"owner",status:"suspended",userId:"synthetic"},
    {role:"accounts",status:"invited",userId:"synthetic"}])
    for (const a of [...shared,...restricted]) assert.equal(canPerformBillingAction(p,a),false);
});
test("P04.1 canonical INR input uses exact integer paise", () => {
  for (const [input,expected] of [["0",0],["0.01",1],["1.2",120],["25000.99",2500099],
    ["90071992547409.91",Number.MAX_SAFE_INTEGER]])
    assert.equal(parseINRPaise(input),expected);
  for (const input of [1.1,1,null,undefined,"","01","1.","0.001","-1","+1"," 1","1 ",
    "1,000","1e3","NaN","Infinity","₹1","१२","90071992547409.92","999999999999999999"])
    assert.throws(()=>parseINRPaise(input));
});
test("P04.1 exact signed totals and formatting reject overflow/coercion", () => {
  assert.equal(sumPaise([10,20,-1]),29);
  assert.equal(sumPaise([]),0);
  assert.equal(sumPaise([Number.MAX_SAFE_INTEGER,1,-1]),Number.MAX_SAFE_INTEGER);
  assert.equal(formatINRPaise(-1),"-0.01");
  assert.equal(formatINRPaise(0),"0.00");
  assert.equal(formatINRPaise(Number.MAX_SAFE_INTEGER),"90071992547409.91");
  for (const input of [[Number.MAX_SAFE_INTEGER,1],[-Number.MAX_SAFE_INTEGER,-1],[0.1],["1"],[NaN],null])
    assert.throws(()=>sumPaise(input));
  for (const input of [0.1,"1",Infinity,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>formatINRPaise(input));
});
test("P04.1 Indian FY uses validated civil dates and leap-year boundaries", () => {
  const previous={startYear:2025,endYear:2026,startDate:"2025-04-01",endDate:"2026-03-31"};
  const current={startYear:2026,endYear:2027,startDate:"2026-04-01",endDate:"2027-03-31"};
  assert.deepEqual(indianFinancialYear("2026-03-31"),previous);
  assert.deepEqual(indianFinancialYear("2026-04-01"),current);
  assert.deepEqual(indianFinancialYear("2027-03-31"),current);
  assert.equal(indianFinancialYear("2028-02-29").startYear,2027);
  assert.equal(indianFinancialYear("2000-02-29").startYear,1999);
  for (const input of ["2026-02-29","1900-02-29","2026-04-31","2026-00-01","2026-12-00",
    "2026-13-01","2026-4-01","2026-04-01T00:00:00Z","2026-04-01 ","0000-01-01",null])
    assert.throws(()=>indianFinancialYear(input));
});
