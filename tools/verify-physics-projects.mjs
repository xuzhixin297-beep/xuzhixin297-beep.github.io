import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {projects} from '../src/scripts/physics-projects.js';

const base = 'https://example.org/physics/studio/';
const scene = {version:1, scene:'实验 + # % 🌊', config:{mass:3}};
function mount(url = base, cn = false, quota = 500000) {
    const {window:w} = new JSDOM('<div></div>', {url, storageQuota:quota});
    const root = w.document.querySelector('div');
    const state = {data:structuredClone(scene)};
    w.confirm = () => true;
    projects(root, (en,zh) => cn ? zh : en, {
        snapshot: () => state.data,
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
console.log('PASS: bilingual projects, CRUD, cancel, conflicts, quota, JSON roundtrip, share, manual copy and invalid snapshots');
