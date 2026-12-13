import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync('dist/index.html','utf8');
const script=readFileSync('src/scripts/page-feedback.js','utf8').replace(/^import .*$/gm,'');
const url='https://anteimudane.com/zh-cn/physics/';
const hash='#feedback=11111111-1111-1111-1111-111111111111';
let saved;
function setup(fragment='',owner=false){
    const {window:w}=new JSDOM(html,{url:url+fragment,runScripts:'outside-only'});
    const $=id=>w.document.getElementById(id);
    const main=w.document.querySelector('body > main');
    main.innerHTML='<p>牛顿定律</p><p>牛顿<b>定律</b></p>';
    const d=$('feedback-dialog'); d.showModal=()=>d.open=true;d.close=()=>{d.open=false;d.onclose()};
    w.Range.prototype.getBoundingClientRect=()=>({top:100});
    Object.assign(w,{scrollBy(){},CSS:{highlights:new Map()},Highlight:class {constructor(range){this.range=range}},isChinesePage:()=>true,href:p=>p,
        supabase:{rpc:async name=>{assert.equal(name,'feedback_review');return {data:true}},auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange(){}},from:()=>({insert:async row=>{saved=row;return {}},select:()=>({eq:()=>({maybeSingle:async()=>({data:owner?saved:null})})})})}});
    w.eval(script);return {w,$,main,d};
}
const {w,$,main,d}=setup();
const r=w.document.createRange();r.setStart(main.firstChild.firstChild,2);r.setEnd(main.lastChild.firstChild,2);w.getSelection().addRange(r);
await $('feedback-open').onclick();assert.equal($('fb-quote').textContent,'定律牛顿');assert.equal($('fb-link').value,url);
const send=()=>$('fb-form').onsubmit({preventDefault(){}});
$('fb-link').value='https://anteimudane.com.example.org/';await send();assert(!saved);
$('fb-link').value=url;$('fb-kind').value='other';await send();assert(!saved);
$('fb-note').value='更正';await send();assert.equal(saved.quote_start,2);assert.equal(saved.quote,'定律牛顿');d.close();assert.equal(w.CSS.highlights.size,0);
for(const owner of [false,true]){
    const view=setup(hash,owner);await new Promise(setImmediate);assert.equal(view.d.open,owner);
    assert.equal(view.w.CSS.highlights.size,Number(owner));if(owner)assert.equal(view.w.CSS.highlights.get('page-correction').range.toString(),saved.quote);
}
saved.quote='牛顿定律';saved.quote_start=4;const view=setup(hash,true);await new Promise(setImmediate);
assert.equal(view.w.CSS.highlights.get('page-correction').range.startContainer,view.main.lastChild.firstChild);
console.log('PASS selection, internal links, custom description, review, duplicate text and privacy');
