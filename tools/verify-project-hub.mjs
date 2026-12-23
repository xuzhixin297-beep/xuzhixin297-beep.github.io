// Run after astro build. No real user session or network required.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {mountHub} from '../src/scripts/project-hub.js';
const tick = () => new Promise(resolve => setTimeout(resolve,5));
for (const prefix of ['', '/zh-cn']) {
    const path = `${prefix}/account/projects/`;
    const doc = new JSDOM(readFileSync(`dist${path}index.html`,'utf8'),{url:`https://example.org${path}`}).window.document;
    assert.equal(doc.querySelector('[data-project-hub]').pathname,path);
    const root = doc.querySelector('#hub'), $ = selector => root.querySelector(selector);
    assert.equal(root.dataset.cn,String(!!prefix));
    let auth, owner, fail = false, delayed = false, release;
    const client = {
        auth:{onAuthStateChange(fn){auth = id => {owner=id;fn('SESSION',id ? {user:{id}} : null)};}},
        from(table){return {
            select(columns){assert.equal(columns,'id,name,updated_at');return this},
            eq(key,id){assert.equal(key,'owner_id');assert.equal(id,owner);this.id=id;return this},
            order(){return this},
            async range(start,end){
                const math = table==='math_projects';
                if (!math && fail) return {error:Error('offline')};
                if (math && delayed) await new Promise(resolve => {release=resolve});
                const data = Array.from({length:math?101:1},(_,i)=>({id:`${table}-${i}`,name:`${this.id} <b>${table} ${i}`,updated_at:math?'2026-01-01':'2026-02-01'}));
                return {data:data.slice(start,end+1)};
            }
        }}
    };
    mountHub(root,client,true);
    auth(null);assert.equal($('[data-login]').hidden,false);
    auth('A');await tick();assert.equal($('.cards').children.length,102);
    assert.equal($('.card').getAttribute('href'),`https://example.org${prefix}/physics/experiments/studio/?project=physics_projects-0`);
    assert.equal($('.card b'),null);
    $('[data-kind=math]').click();$('input').value='MATH_PROJECTS 100';$('input').oninput();
    assert.equal($('.cards').children.length,1);
    assert.equal($('.card').pathname,`${prefix}/mathematics/math-lab/`);
    $('[data-kind=physics]').click();assert.equal($('.card'),null);
    $('[data-kind=all]').click();delayed=true;$('[data-refresh]').click();await tick();
    delayed=false;fail=true;auth('B');assert.equal($('.card'),null);assert.equal($('input').value,'');await tick();
    release();await tick();assert.equal($('.cards').children.length,101);assert(!$('.cards').textContent.includes('A <b>'));
    assert.match($('[role=status]').textContent,/Physics|物理/);
    fail=false;$('[data-refresh]').click();await tick();assert.equal($('.cards').children.length,102);
    auth(null);assert.equal($('.card'),null);
    console.log('PASS',path,'pagination, sorting, links, search, recovery, stale account, logout');
}
