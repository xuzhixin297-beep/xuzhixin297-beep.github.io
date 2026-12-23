import {createRequire} from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const browser=await chromium.launch({channel:'chrome'});
try{for(const cn of [true,false]){
 const p=await browser.newPage({viewport:{width:cn?390:1366,height:850}}),errors=[];
 await p.addLocatorHandler(p.locator('.auth-modal-close'),x=>x.click());
 p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.dismiss());
 await p.addInitScript(()=>localStorage.setItem('antemundane:locale',location.pathname.startsWith('/zh-cn/')?'zh-cn':'en'));
 await p.route('**/*',r=>{const u=new URL(r.request().url()),path='dist'+u.pathname+(u.pathname.endsWith('/')?'index.html':'');return u.host==='local.test'&&fs.existsSync(path)?r.fulfill({path}):r.abort()});
 await p.goto(`https://local.test/${cn?'zh-cn/':''}physics/experiments/studio/`);
 const click=s=>p.locator(s).first().click(),count=()=>p.locator('#object option').count();
 const set=async(s,v)=>{await p.fill(s,v);await p.locator(s).press('Tab')};
 await click('[data-kit=pendulum]');assert.equal(await count(),2);
 await click('[data-kit=triangle]');assert.equal(await count(),5);
 await click('#undo');assert.equal(await count(),2);await click('#redo');assert.equal(await count(),5);
 await click('[data-kit=bridge]');assert.equal(await count(),5);await click('#undo');
 await p.selectOption('#object','1');await click('#polar summary');await p.selectOption('#vector-kind','v');await set('#vector-size','6');await set('#vector-angle','90');assert.equal(await p.inputValue('#param-vy'),'6');
 await p.selectOption('#vector-kind','f');await set('#vector-size','8');await set('#vector-angle','180');assert.equal(await p.inputValue('#param-fx'),'-8');
 await p.selectOption('#connections select','spring');await click('#connections button:last-of-type');await click('#next');
 await click('#double');assert.equal(await count(),2);
 await click('#phys-files button');await p.reload();await p.getByText(cn?'作品集':'Portfolio',{exact:true}).filter({visible:true}).first().click();
 await click('#phys-files ul:last-of-type li button');assert.equal(await count(),2);assert.equal(await p.inputValue('#param-vy'),'0');
 await p.selectOption('#object','1');assert.equal(await p.inputValue('#param-vy'),'6');assert.equal(await p.inputValue('#param-fx'),'-8');assert.equal(await p.inputValue('#connections select'),'spring');
 assert.deepEqual(errors,[]);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',cn?'zh':'en','undo redo limits polar link step cancel save reload');await p.close();
}} finally {await browser.close()}
