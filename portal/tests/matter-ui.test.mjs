import test from "node:test";
import assert from "node:assert/strict";
import {matterRecords} from "../src/matter-ui.mjs";
const m={id:"id&x",title:"Matter <script>",matter_code:"MAT-1",case_number:"TEST/1",forum:"Test court",stage:"Evidence",status:"closed",client_count:2};
test("UI-02B.2A matter cards and desktop table preserve escaped scoped metadata",()=>{
  const html=matterRecords([m],{includeClientCount:true});
  const parts=html.split('<ul class="directory-mobile"');assert.equal(parts.length,2);
  for(const part of parts){for(const value of ["Matter &lt;script&gt;","MAT-1","TEST/1","Test court","Evidence","Closed","id=id%26x"])assert.ok(part.includes(value),value);assert.doesNotMatch(part,/<script>/);}
  assert.match(parts[0],/<th scope="col">Clients/);assert.match(parts[1],/<dt>Clients<\/dt><dd>2<\/dd>/);
  const associate=matterRecords([m]);assert.doesNotMatch(associate,/<th scope="col">Clients|<dt>Clients/);
  assert.equal(matterRecords([],{emptyMessage:"No <matters>"}),'<p class="empty">No &lt;matters&gt;</p>');
});
