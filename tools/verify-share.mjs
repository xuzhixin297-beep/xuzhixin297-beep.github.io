// Run after build. Only synthetic friends and in-memory messages are used.
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = path => readFileSync(path,'utf8');
const id='12345678-1234-1234-1234-123456789012';
const origin='https://anteimudane.com';
const path='/zh-cn/physics/forum/post/?id='+id;
const {window:w}=new JSDOM(read('dist/index.html'),{url:origin+path+'&next=private#secret',runScripts:'outside-only'});
const el = id=>w.document.getElementById(id);
const dialog=el('share-dialog');
dialog.showModal=()=>dialog.open=true;
dialog.close=()=>{dialog.open=false;dialog.onclose()};
let copied, guest=false, fail=true;
const requests=[];
Object.assign(w,{matchMedia:()=>({matches:true}),isChinesePage:()=>true,href:p=>'/zh-cn'+p,personName:n=>n,
    loadFriendships:async()=>guest?{user:null}:{user:{id:'me'},friends:['A','B'].map(name=>({userId:name,display_name:name}))},
    supabase:{auth:{onAuthStateChange(){}},rpc:(name,args)=>({abortSignal(){assert.equal(name,'dm_send');requests.push(args);return {data:args.p_peer==='A'||!fail};}})}});
w.navigator.clipboard={writeText:async value=>{copied=value}};
w.eval(read('src/scripts/share-page.js').replace(/^import .*$/gm,''));
assert(el('share-open').hidden); el('tools-toggle').click(); assert(!el('share-open').hidden);
el('share-open').click(); await new Promise(setImmediate);
assert(dialog.open);assert.equal(copied,origin+path);assert.equal(requests.length,0);
const boxes=dialog.querySelectorAll('input[type=checkbox]');assert.equal(boxes.length,2);
for(const box of boxes)box.click();
await el('share-send').onclick();assert.equal(requests.length,2);assert(boxes[0].disabled && boxes[1].checked);
fail=false;await el('share-send').onclick();assert.equal(requests.length,3);assert.deepEqual(requests[1],requests[2]);assert.equal(requests[2].p_body,copied);
el('share-close').click();assert(!dialog.open);guest=true;
w.history.replaceState(null,'','/account/messages/?peer=private#secret');el('share-open').click();await new Promise(setImmediate);
assert.equal(copied,origin+'/account/messages/');assert(el('share-send').hidden);assert(el('share-people').querySelector('a'));
w.navigator.clipboard=undefined;await el('share-copy').onclick();assert.match(el('share-feedback').textContent,/手动/);
w.close();console.log('PASS collapse, guest, copy, privacy, multi-send, retry, close, clipboard denial');
