import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {projects} from '../src/scripts/physics-projects.js';

const base = 'https://example.org/physics/studio/';
const scene = {version:1, scene:'实验 + # % 🌊', config:{mass:3}};
function mount(url = base, cn = false, quota = 500000, supabaseClient = null) {
    const {window:w} = new JSDOM('<div></div>', {url, storageQuota:quota});
    const root = w.document.querySelector('div');
    const state = {data:structuredClone(scene)};
    w.confirm = () => true;
    projects(root, (en,zh) => cn ? zh : en, {
        supabaseClient, snapshot: () => state.data,
        restore(data) {
            if (data?.version !== 1) return false;
            state.data = data;
            return true;
        },
        blank() { state.data = null; },
    });
    const click = (label, scope = root) => {
        const button = [...scope.querySelectorAll('button')].find(b => b.textContent === label);
        assert.ok(button, label);
        button.click();
    };
    return {w, state, click, root, title:root.querySelector('input'), status:root.querySelector('[role=status]')};
}
const {w, state, click, root, title, status} = mount(base + '?ignored=1');
const store = w.localStorage;
click('Portfolio');
assert.match(root.textContent,/No local projects/);
title.value = '<b>球</b>';
click('Save locally');
assert.equal(root.querySelector('b'),null);
const key = store.key(0);
state.data.config.mass = 4;
click('Save locally');
assert.equal(store.length,1);
assert.equal(JSON.parse(store.getItem(key)).data.config.mass,4);
click('Save as');
assert.equal(store.length,2);
assert.match(title.value,/copy/);
click('Duplicate');
assert.equal(store.length,3);
title.value = 'Unsaved title';
w.confirm = () => false;
click('Delete');
click('New');
assert.equal(store.length,3);
assert.equal(state.data.config.mass,4);
w.confirm = () => true;
click('New');
assert.equal(state.data,null);
click('Open');
assert.equal(state.data.config.mass,4);
click('Delete');
assert.equal(store.length,2);
click('Save locally');
assert.equal(store.length,3);
let url;
w.navigator.clipboard = {writeText:async value => { url = value; }};
click('Copy snapshot link');
await Promise.resolve();
assert.ok(url.startsWith(base + '#physics='));
const shared = mount(url,true);
assert.deepEqual(shared.state.data,state.data);
assert.equal(shared.w.localStorage.length,0);
shared.click('保存到本机');
assert.equal(shared.w.localStorage.length,1);
assert.match(mount(base+'#physics=%xx').status.textContent,/Cannot open/);
assert.match(mount(base+'#physics=%7B%7D').status.textContent,/Cannot open/);
delete w.navigator.clipboard;
click('Copy snapshot link');
const manual = root.querySelector('[readonly]');
assert.equal(manual.hidden,false);
assert.equal(manual.value,url);
let blob, filename;
w.URL.createObjectURL = data => { blob = data; return 'blob:test'; };
w.URL.revokeObjectURL = () => {};
w.HTMLAnchorElement.prototype.click = function(){ filename = this.download; };
click('Export JSON');
assert.ok(filename.endsWith('.json'));
const reader = new w.FileReader();
const text = await new Promise(resolve => {reader.onload = () => resolve(reader.result);reader.readAsText(blob);});
assert.deepEqual(JSON.parse(text),state.data);
const input = root.querySelector('[type=file]');
async function load(contents,size=100) {
    Object.defineProperty(input,'files',{configurable:true,value:[{name:'测试.json',size,text:async()=>contents}]});
    await input.onchange();
}
await load('{}');
assert.match(status.textContent,/Cannot open/);
await load(text,3e6);
assert.match(status.textContent,/2 MiB/);
assert.equal(state.data.config.mass,4);
click('New');
await load(text);
assert.equal(title.value,'测试');
assert.equal(state.data.config.mass,4);
click('Save locally');
assert.equal(store.length,4);
store.clear();
click('Save locally');
assert.match(status.textContent,/changed or was deleted/);
assert.equal(store.length,0);
const offline = mount('file:///C:/lab/index.html', true);
offline.click('作品集');
assert.doesNotMatch(offline.root.textContent,/复制快照链接/);
assert.match(offline.root.textContent,/离线版请导出 JSON/);
assert.match(offline.root.textContent,/仅保存初始条件，不含记录数据/);
const small = mount(base,false,1);
small.click('Save locally');
assert.match(small.status.textContent,/Export a file/);
// Cloud regression uses an in-memory Supabase-shaped client, covering authenticated CRUD, Save as, CAS fields, and anonymous share recovery.
const cloudRows = new Map();
let nextId = 1;
function cloudClient() {
    const auth = {getSession: async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})};
    const from = (table) => {
        let mode='select', payload, filters={};
        const q={select(){return q},insert(v){mode='insert';payload=v;return q},update(v){mode='update';payload=v;return q},delete(){mode='delete';return q},eq(k,v){filters[k]=v;return q},order(){return q},limit(){return q},single(){q.one=true;return q},then(resolve){let out; if(mode==='insert'){const id=String(nextId++), row={id,name:payload.name,scene:payload.scene,snapshot:payload.snapshot,updated_at:new Date().toISOString(),share_token:null};cloudRows.set(id,row);out={data:row,error:null}} else if(mode==='select'){const rows=[...cloudRows.values()].filter(r=>Object.entries(filters).every(([k,v])=>r[k]===v));out={data:q.one?(rows[0]||null):rows,error:q.one&&!rows[0]?{code:'PGRST116'}:null}} else if(mode==='update'){const row=[...cloudRows.values()].find(r=>Object.entries(filters).every(([k,v])=>r[k]===v));if(!row)out={data:null,error:{code:'PGRST116'}};else{Object.assign(row,payload);row.updated_at=new Date().toISOString();out={data:row,error:null}}} else if(mode==='delete'){const row=[...cloudRows.values()].find(r=>Object.entries(filters).every(([k,v])=>r[k]===v));if(row)cloudRows.delete(row.id);out={data:row||null,error:row?null:{code:'PGRST116'}}} return Promise.resolve(resolve(out))}}; return q;
    };
    return {auth,from,rpc(name,args){if(name==='set_physics_project_share'){const row=cloudRows.get(args.project_id);row.share_token=args.enabled?'00000000-0000-4000-8000-'+String(row.id).padStart(12,'0'):null;return Promise.resolve({data:row.share_token,error:null})}const row=[...cloudRows.values()].find(r=>r.share_token===args.token);return Promise.resolve({data:row?[{name:row.name,scene:row.scene,snapshot:row.snapshot}]:[],error:null})}};
}
{
const fake=cloudClient(),cloud=mount(base,false,500000,fake);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
cloud.click('Portfolio');
cloud.state.data={version:1,scene:'rigid',config:{mass:7}};
cloud.title.value='Cloud one';cloud.click('Save and share cloud link');await tick();
assert.equal(cloudRows.size,1);assert.match(cloud.status.textContent,/Copy the selected/);
const url=cloud.root.querySelector('input[readonly]').value;
assert.match(url,/shared=/);
const reader=mount(url,false,500000,fake);await tick();assert.deepEqual(reader.state.data,cloud.state.data);
assert.match(mount(url).status.textContent,/not enabled/);
cloud.click('Revoke link');await tick();assert.equal(cloudRows.get('1').share_token,null);
const revoked=mount(url,false,500000,fake);await tick();assert.match(revoked.status.textContent,/Cannot open/);
cloud.click('Save cloud as');await tick();assert.equal(cloudRows.size,2);
cloud.click('Delete',cloud.root.querySelector('ul'));await tick();assert.equal(cloudRows.size,1);
console.log('PASS local projects, conflicts, JSON, snapshot, simulated cloud save, share, revoke, delete and disabled service');
}
