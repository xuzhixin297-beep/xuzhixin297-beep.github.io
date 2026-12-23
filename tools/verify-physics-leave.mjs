import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
setTimeout(()=>process.exit(2),55000).unref();
const b=await chromium.launch({channel:'chrome'});
try {
for(const cn of [false,true]) {
 const p=await b.newPage({viewport:{width:cn?390:1366,height:800}});
 p.setDefaultTimeout(8000);
 await p.addInitScript(()=>localStorage.setItem('antemundane:locale',location.pathname.startsWith('/zh-cn/')?'zh-cn':'en'));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  const path=(['/desmos-2d.js','/lab-leave.js'].includes(u.pathname)?'src/scripts':'dist')+u.pathname+(u.pathname.endsWith('/')?'index.html':'');
  return u.host==='local.test'&&fs.existsSync(path)?r.fulfill({path}):r.abort();
 });
 const base='https://local.test/'+(cn?'zh-cn/':'');
 const dialogs=[];let accept=false;
 p.on('dialog',d=>{dialogs.push([d.type(),d.message()]);return accept?d.accept():d.dismiss()});
 const dirty=()=>p.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
 const leave=()=>p.evaluate(()=>{const a=document.createElement('a');a.href='/';document.body.append(a);a.click()});
 console.log('physics');await p.goto(base+'physics/experiments/studio/');
 await p.waitForSelector('#phys-files input',{state:'attached'});
 assert.equal(await dirty(),false,'initial physics');
 await p.evaluate(()=>document.querySelector('#phys-files input').value='Draft');
 await leave();assert.equal(dialogs.pop()[0],'confirm');assert(await dirty());
 await p.evaluate(()=>document.querySelector('#phys-files button').click());assert.equal(await dirty(),false,'saved physics');
 console.log('PASS',cn?'zh':'en','physics cancellation and saving');await p.close();
}
} finally {await b.close()}
