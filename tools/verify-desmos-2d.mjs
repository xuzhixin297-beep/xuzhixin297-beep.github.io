// Run after build with PLAYWRIGHT_CORE pointing to playwright-core if not installed locally.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const browser=await chromium.launch({channel:'chrome'});
try {
  for(const width of [390,1366]) {
    const p=await browser.newPage({viewport:{width,height:800}});
    p.setDefaultTimeout(5000);
    const base='https://local.test/'+(width===390?'zh-cn/':'')+'mathematics/math-lab/';
    let calls=0;
    await p.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.hostname==='www.desmos.com'){calls++;return r.abort()}
      if(u.hostname!=='local.test')return r.abort();
      if(u.pathname==='/test-module.js')return r.fulfill({path:'src/scripts/desmos-2d.js'});
      const path='dist'+u.pathname+(u.pathname.endsWith('/')?'index.html':'');
      return fs.existsSync(path)?r.fulfill({path}):r.abort();
    });
    await p.goto(base);
    await p.addLocatorHandler(p.locator('.auth-modal-close'), async close=>close.click());
    assert.equal(await p.locator('.engines a').count(),2);
    await p.locator('.engines a').last().click();
    await p.waitForFunction(()=>/not configured|尚未配置|加载失败|Could not start/.test(document.querySelector('#desmos-panel output').textContent));
    assert(await p.locator('#lab').isHidden());
    assert(await p.locator('#desmos-panel .graph').evaluate(g=>g.clientHeight>200 && document.documentElement.scrollWidth<=innerWidth));
    await p.click('[data-full]');await p.keyboard.press('Escape');
    await p.click('#desmos-panel a[href="?tool=2d"]');await p.waitForSelector('#lab');
    const count=calls;
    await p.goto(base+'?tool=2d&engine=desmos&projects=1');
    assert(await p.locator('#desmos-panel').isHidden());assert.equal(calls,count);
    await p.goto(base);
    await p.evaluate(async()=>{const {mount}=await import('/test-module.js');mount(document.querySelector('#desmos-panel'),'test')});
    await p.waitForFunction(()=>!document.querySelector('[data-retry]').hidden);
    assert.equal(calls,count+1);
    await p.evaluate(()=>{
      window.Desmos={GraphingCalculator:()=>({getState:()=>({expressions:{list:[window.value]}}),setState:s=>window.value=s.expressions.list[0]})};
      document.querySelector('[data-retry]').click();
    });
    p.on('dialog',d=>d.accept());
    assert.equal(await p.evaluate(()=>{
      window.value=42;document.querySelector('[data-save]').click();window.value=7;
      document.querySelector('[data-restore]').click();return window.value;
    }),42);
    console.log(width,'PASS: dual entry, recovery, native route, mock draft roundtrip');
    if(process.env.TEST_DESMOS_BUILD){
      const token='10000000-2222-3333-4444-555555555555';
      const state={graph:{},expressions:{list:[{type:'expression',latex:'y=x^2'}]}};
      const snapshot=JSON.stringify({version:2,engine:'desmos',tool:'2d',sdkVersion:'1.12',state});
      await p.route('**/rest/v1/rpc/read_math_project',r=>r.fulfill({json:{name:'QA',snapshot}}));
      await p.route('https://www.desmos.com/api/**',r=>r.fulfill({contentType:'text/javascript',body:`window.Desmos={GraphingCalculator:g=>({getState:()=>window.graphState||{},setState:s=>{window.graphState=s;g.textContent=s.expressions.list[0].latex},resize(){},destroy(){}})}`}));
      await p.goto(base+'?tool=2d&engine=desmos');
      await p.waitForSelector('#desmos-panel #cloud-save');
      await p.click('#portfolio');await p.waitForSelector('#projects-login');
      await p.goto(base+'?shared='+token);
      await p.waitForSelector('#desmos-panel.ready');
      assert.equal(await p.inputValue('#project-name'),'QA');assert(await p.isDisabled('#share'));
      assert.equal(await p.textContent('#desmos-panel .graph'),'y=x^2');
      await p.goto(base+'?embed=1&shared='+token);await p.waitForSelector('#desmos-panel.ready');
      assert(await p.isHidden('#desmos-panel nav'));assert(await p.isHidden('#cloud-save'));
      assert.equal(await p.textContent('#desmos-panel .graph'),'y=x^2');
      console.log(width,'PASS: guest, shared graph, embed');
    }
  }
} finally {await browser.close()}
