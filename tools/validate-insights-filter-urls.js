// Regression tests for client-only filters and legacy shared links.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const window = {};
const context = { window, URL, URLSearchParams, document: { readyState: 'loading', addEventListener() {} } };
vm.runInNewContext(read('assets/js/themes/citadel-of-kang/modules/blog/blog-page.js'), context);
const { readFilterUrl, writeFilterUrl } = window.CitadelBlogPage;
const base = 'https://chambersofak.in/legal-updates.html';
const clean = (value) => JSON.parse(JSON.stringify(value));
assert.deepEqual(clean(readFilterUrl(base + '?tag=MSME&q=Section+15')), { category: '', tag: 'MSME', q: 'Section 15' });
assert.deepEqual(clean(readFilterUrl(base + '#category=Guide&tag=MSME&q=Section+15')), { category: 'Guide', tag: 'MSME', q: 'Section 15' });
assert.deepEqual(clean(readFilterUrl(base + '?tag=old#tag=New')), { category: '', tag: 'New', q: '' });
assert.deepEqual(clean(readFilterUrl(base + '#latest-articles')), { category: '', tag: '', q: '' });
assert.equal(writeFilterUrl(base + '?tag=MSME&utm_source=test', { tag: 'MSME' }).href, base + '?utm_source=test#tag=MSME');
assert.equal(writeFilterUrl(base + '#tag=MSME', {}).href, base);
assert.equal(writeFilterUrl(base + '#latest-articles', {}).href, base + '#latest-articles');
const value = 'Section 31(3) & Buyer + Defence';
assert.equal(readFilterUrl(writeFilterUrl(base, { q: value }).href).q, value);
for (const file of ['assets/js/runtime/insights-runtime.js','assets/js/themes/citadel-of-kang/article-footer.js']) {
  const source = read(file);
  assert.ok(source.includes('legal-updates.html#tag='));
  assert.ok(!source.includes('legal-updates.html?tag='));
}
console.log('Insights filter URL regression tests passed.');
