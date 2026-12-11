import test from "node:test";
import assert from "node:assert/strict";
import {formatAuditIST,formatCivilDate,formatCivilTime} from "../src/display-time.mjs";

test("audit display converts UTC to IST without changing civil dates or accepting ambiguous timestamps",()=>{
  assert.equal(formatAuditIST("2026-12-05 11:41:42"),"2026-12-05 17:11:42");
  assert.equal(formatAuditIST("2026-12-31T20:45:00.123Z"),"2027-01-01 02:15:00");
  assert.equal(formatAuditIST("2024-02-29 19:00:00"),"2024-03-01 00:30:00");
  for(const input of [null,undefined,"","2026-12-05","2026-12-05T11:41:42","2026-02-30 11:41:42","2026-12-05 25:00:00","2026-12-05T11:41:42+05:30","<script>"])assert.equal(formatAuditIST(input),"—");
});


test("civil hearing presentation preserves calendar dates and IST times",()=>{
  assert.equal(formatCivilDate("2026-12-14"),"14 Dec 2026");
  assert.equal(formatCivilDate("2026-12-14",{weekday:true}),"Monday, 14 Dec 2026");
  assert.equal(formatCivilDate("2024-02-29"),"29 Feb 2024");
  for(const value of [null,"","2026-02-29","2026-12-32","2026-12-14T00:00:00Z","<script>"])assert.equal(formatCivilDate(value),"—");
  for(const [value,expected] of [["00:00","12:00 AM IST"],["09:05","9:05 AM IST"],["12:00","12:00 PM IST"],["14:00","2:00 PM IST"],["23:59","11:59 PM IST"],["24:00","—"],["14:60","—"],[null,"—"]])assert.equal(formatCivilTime(value),expected);
});
