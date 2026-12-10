import test from "node:test";
import assert from "node:assert/strict";
import {clientTypeLabel,clientTypeLabels,displayINR,statusPill,officeComponentCSS} from "../src/office-ui.mjs";
import {formatINRPaise,parseINRPaise} from "../src/billing-money.mjs";

test("UI-02A display INR preserves exact integer paise and Indian grouping",()=>{
  for(const [value,expected] of [[0,"₹0.00"],[1,"₹0.01"],[99999,"₹999.99"],[100000,"₹1,000.00"],[123456789,"₹12,34,567.89"],[-123456789,"−₹12,34,567.89"],[Number.MAX_SAFE_INTEGER,"₹9,00,71,99,25,47,409.91"]]){
    assert.equal(displayINR(value),expected);
  }
  for(const value of [NaN,Infinity,1.5,"100",Number.MAX_SAFE_INTEGER+1])assert.throws(()=>displayINR(value));
  assert.equal(formatINRPaise(123456789),"1234567.89");
  assert.equal(parseINRPaise("1234567.89"),123456789);
  assert.throws(()=>parseINRPaise("₹12,34,567.89"));
});
test("UI-02A status presentation preserves text and escapes unknown labels",()=>{
  for(const [label,tone] of [["Active","positive"],["Scheduled","info"],["Draft","neutral"],["Suspended","warning"],["Recorded — term elapsed","warning"],["Withdrawn","neutral"]]){
    assert.equal(statusPill(label),'<span class="status-pill status-'+tone+'">'+label+'</span>');
  }
  assert.equal(statusPill('<script>alert("x")</script>'),'<span class="status-pill status-neutral">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</span>');
  assert.equal(statusPill("constructor"),'<span class="status-pill status-neutral">constructor</span>');
  assert.equal(statusPill(null),'<span class="status-pill status-neutral">—</span>');
});
test("UI-02A client type labels are shared and allowlisted",()=>{
  for(const [key,label] of Object.entries(clientTypeLabels))assert.equal(clientTypeLabel(key),label);
  for(const key of ["constructor","__proto__","<img>",null])assert.equal(clientTypeLabel(key),"—");
  assert.ok(Object.isFrozen(clientTypeLabels));
  assert.match(officeComponentCSS,/--ui-control-radius/);
  assert.match(officeComponentCSS,/\.main \.status-pill/);
  assert.doesNotMatch(officeComponentCSS,/@import|url\(/i);
});
