import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const requireBrowser=createRequire(resolve(process.env.LIBRARY_PLAYWRIGHT_DIR,'package.json'));
const {chromium}=requireBrowser('playwright');
const origin='http://127.0.0.1:8765';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(origin+'/legal-library.html');
 const form=page.locator('[data-library-search]');
 await form.waitFor({state:'visible'});
 const visible=()=>page.locator('[data-library-record]:visible').evaluateAll(nodes=>nodes.map(n=>n.dataset.libraryRecord));
 const count=async(n)=>{await page.waitForFunction(n=>document.querySelector('[data-library-result-count]').textContent==='Showing '+n+' of 5 documents.',n);assert.equal((await visible()).length,n);};
 await count(5);
 assert.equal(await page.locator('[data-library-search-entry]').count(),5);
 assert.deepEqual((await page.locator('#category-rules [data-library-record]').evaluateAll(nodes=>nodes.map(n=>n.dataset.libraryRecord))).sort(),['lib-000004','lib-000005','lib-000009']);
 assert.deepEqual(await page.locator('#category-legislation [data-library-record]').evaluateAll(nodes=>nodes.map(n=>n.dataset.libraryRecord)),['lib-000007']);
 const query=page.getByLabel('Search documents');
 await query.fill('SO 4384 E');await count(2);
 assert.deepEqual((await visible()).sort(),['lib-000007','lib-000008']);
 await query.fill('LIB-000005');await count(1);assert.deepEqual(await visible(),['lib-000005']);
 await query.fill('unmatched-zzzz-778899');await count(0);assert.ok(await page.locator('[data-library-no-results]').isVisible());
 await page.getByRole('button',{name:'Clear search and filters'}).click();await count(5);
 await page.getByLabel('Instrument type').selectOption('amendment');
 await page.getByLabel('Jurisdiction').selectOption('Delhi');await count(2);
 await page.getByLabel('Gazette / issue year').selectOption('2026');await count(1);
 await page.getByRole('button',{name:'Clear search and filters'}).click();await count(5);
 await page.getByLabel('Legal subject').selectOption('court-filing');
 await page.getByLabel('Legal status').selectOption('partially-amended');await count(1);
 await page.getByRole('button',{name:'Clear search and filters'}).click();await count(5);
 await page.getByLabel('Sort by').selectOption('gazette');await count(5);
 assert.deepEqual(await visible(),['lib-000005','lib-000009','lib-000008','lib-000007','lib-000004']);
 assert.equal(await page.locator('[data-library-category],.library-category-grid').count(),0);
 await page.getByRole('button',{name:'Clear search and filters'}).click();await count(5);
 assert.ok(await page.locator('#category-rules').isVisible());assert.ok(!(await page.locator('[data-library-filtered]').isVisible()));
 await query.focus();await query.fill('Mediation');await query.press('Enter');await count(2);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'library-query');
 await page.getByRole('button',{name:'Clear search and filters'}).click();await count(5);
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});await page.locator('[data-library-search]').scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow '+width);
  const advanced=page.locator('[data-library-advanced]');
  await page.waitForFunction(expected=>document.querySelector('[data-library-advanced]').open===expected,width===1280);
  if(width===390){
   await page.locator('[data-library-advanced-label]').focus();
   await page.keyboard.press('Enter');
   assert.equal(await advanced.evaluate(n=>n.open),true);
   await page.getByLabel('Jurisdiction').selectOption('Delhi');await count(3);
   await page.locator('[data-library-advanced-label]').click();
   assert.equal(await advanced.evaluate(n=>n.open),false);
   assert.match(await page.locator('[data-library-advanced-label]').textContent(),/1 active/);
   await page.getByRole('button',{name:'Clear search and filters'}).click();await count(5);
   assert.equal(await advanced.evaluate(n=>n.open),false);
  }
  if(process.env.LIBRARY_SCREENSHOT_DIR){
   await page.locator('#directory-title').scrollIntoViewIfNeeded();
   await page.screenshot({path:resolve(process.env.LIBRARY_SCREENSHOT_DIR,'library-'+width+'.png')});
   await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:resolve(process.env.LIBRARY_SCREENSHOT_DIR,'landing-'+width+'.png'),fullPage:true});
  }
 }
 for(const link of ['/library/delhi-e-filing-rule-3-4-amendment-2026.html','/library/mediation-act-commencement-so-4384-e-2023.html']){
  await page.goto(origin+link);
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Detail horizontal overflow '+width+' '+link);
   if(process.env.LIBRARY_SCREENSHOT_DIR)await page.screenshot({path:resolve(process.env.LIBRARY_SCREENSHOT_DIR,link.split('/').at(-1).replace('.html','-'+width+'.png')),fullPage:true});
  }
 }
 assert.deepEqual(errors,[],'Browser script errors');
 const fallback=await browser.newPage({javaScriptEnabled:false});
 await fallback.goto(origin+'/legal-library.html');assert.equal(await fallback.locator('[data-library-record]:visible').count(),5);assert.ok(!(await fallback.locator('[data-library-search]').isVisible()));
 console.log('LIB-006 browser: five visible records, search, six-facet controls, reset, sorting, empty state, tab-free category grouping, keyboard submission, mobile width and no-JS fallback passed.');
}finally{await browser.close();}
