import test from "node:test";
import assert from "node:assert/strict";
import {clientRecords,clientDirectoryFilter,clientDetailTabs,clientDetailHref} from "../src/client-ui.mjs";
import {officeComponentCSS} from "../src/office-ui.mjs";

const record={id:"id&x",client_code:"AK-0123456789AB",display_name:'<img src=x onerror="alert(1)">',client_type:"company",status:"active"};
test("UI-02B.1 owner table and mobile cards contain the same escaped record and valid link",()=>{
  const html=clientRecords([record],{owner:true});
  const [desktop,mobile]=html.split('<ul class="directory-mobile"');
  for(const view of [desktop,mobile]){
    assert.match(view,/AK-0123456789AB/);
    assert.match(view,/&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
    assert.match(view,/Company/);
    assert.match(view,/status-positive">Active/);
    assert.match(view,/href="\/office\/clients\/detail\?id=id%26x"/);
    assert.doesNotMatch(view,/<img|<script/);
  }
  assert.ok(desktop.indexOf("record-name")<desktop.indexOf("record-code"));
  assert.match(officeComponentCSS,/\.main \.directory-desktop\{display:none\}/);
  assert.match(officeComponentCSS,/\.main \.directory-mobile\{display:grid;gap:10px\}/);
});
test("UI-02B.1 Associate presentation has no Owner action or status projection",()=>{
  const html=clientRecords([record]);
  assert.match(html,/Company/);
  assert.match(html,/AK-0123456789AB/);
  assert.doesNotMatch(html,/href=|status-pill|<th scope="col">Status|record-chevron|id%26x/);
  assert.equal(clientRecords([],{emptyMessage:"No <records>"}),'<p class="empty">No &lt;records&gt;</p>');
});
test("UI-02B.2A direct status select keeps private POST fields and applied status",()=>{
  const html=clientDirectoryFilter({q:'"><script>',status:"archived",choices:{active:"Active",archived:"Archived"},filterLabel:"Status"});
  assert.match(html,/action="\/office\/clients\/search" method="post"/);
  assert.match(html,/name="q" maxlength="100" value="&quot;&gt;&lt;script&gt;"/);
  assert.match(html,/<label class="directory-status">Status<select name="status">/);
  assert.doesNotMatch(html,/<details|<summary/);
  assert.equal(html.match(/<select name="status">/g)?.length,1);
  assert.match(html,/<select name="status">/);
  assert.match(html,/<option value="archived" selected>Archived<\/option>/);
  assert.doesNotMatch(html,/<script|disabled|\?q=/);
});
test("UI-02B.1 detail navigation uses canonical overview and encoded Manage link",()=>{
  assert.equal(clientDetailHref("id&x"),"/office/clients/detail?id=id%26x");
  const overview=clientDetailTabs("id&x","overview");
  assert.match(overview,/href="\/office\/clients\/detail\?id=id%26x" aria-current="page">Overview/);
  assert.match(overview,/href="\/office\/clients\/detail\?id=id%26x&amp;tab=manage">Manage/);
  assert.match(overview,/id=id%26x&amp;tab=matters">Matters/);
  assert.match(clientDetailTabs("id&x","matters"),/aria-current="page">Matters/);
  const manage=clientDetailTabs("id&x","manage");
  assert.equal(manage.match(/aria-current="page"/g)?.length,1);
  assert.match(manage,/aria-current="page">Manage<\/a><a href="\/office\/billing\/profiles\/detail\?id=id%26x">Billing profile<\/a>/);
});
