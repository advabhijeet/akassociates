import test from "node:test";
import assert from "node:assert/strict";
import {formatAuditIST} from "../src/display-time.mjs";

test("audit display converts UTC to IST without changing civil dates or accepting ambiguous timestamps",()=>{
  assert.equal(formatAuditIST("2026-12-05 11:41:42"),"2026-12-05 17:11:42");
  assert.equal(formatAuditIST("2026-12-31T20:45:00.123Z"),"2027-01-01 02:15:00");
  assert.equal(formatAuditIST("2024-02-29 19:00:00"),"2024-03-01 00:30:00");
  for(const input of [null,undefined,"","2026-12-05","2026-12-05T11:41:42","2026-02-30 11:41:42","2026-12-05 25:00:00","2026-12-05T11:41:42+05:30","<script>"])assert.equal(formatAuditIST(input),"—");
});
