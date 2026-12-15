import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { JSDOM } from 'jsdom';

const read = path => readFileSync(new URL('../' + path, import.meta.url),'utf8');
const alice = crypto.randomUUID(), bob = crypto.randomUUID();
const db = new PGlite();
const query = async (sql,args) => (await db.query(sql,args)).rows;
const user = id => db.exec(`reset role; set role ${id ? 'authenticated' : 'anon'}; set request.jwt.claim.sub = '${id ?? ''}';`);
const share = async (id,on) => (await query('select public.set_math_project_share($1,$2) as token',[id,on]))[0].token;
const view = token => query('select * from public.read_math_project($1)',[token]);
const first = JSON.stringify({tool:'2d'}), latest = JSON.stringify({tool:'3d'});
try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
        create table auth.users (id uuid primary key); insert into auth.users values ('${alice}'),('${bob}');
        create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
        grant usage on schema auth to authenticated;`);
    const migration = read('docs/supabase-math-projects.sql');
    await db.exec(migration);
    await user(alice);
    const [row] = await query(`insert into math_projects(name,snapshot,thumbnail) values ('A',$1,'data:image/png;base64,AAAA') returning *`,[first]);
    assert.equal(row.owner_id,alice);
    assert.equal(row.tool,'2d');
    assert.equal(row.share_token,null);
    await assert.rejects(query(`insert into math_projects(name,snapshot) values ('bad','{}')`),/not-null/);
    await assert.rejects(query('update math_projects set share_token = gen_random_uuid()'),/permission denied/);
    await assert.rejects(query('update math_projects set owner_id = $1',[bob]),/permission denied/);
    const token = await share(row.id,true);
    assert.notEqual(token,row.id);
    assert.equal(await share(row.id,true),token);
    await db.exec('reset role');
    await db.exec(migration);
    await user(null);
    await assert.rejects(query('select * from math_projects'),/permission denied/);
    await assert.rejects(share(row.id,false),/permission denied/);
    assert.deepEqual(await view(row.id),[]);
    assert.deepEqual(await view(token),[{name:'A',snapshot:first}]);
    await user(bob);
    assert.deepEqual(await query('select * from math_projects'),[]);
    assert.deepEqual(await query("update math_projects set name='X' returning *"),[]);
    assert.deepEqual(await query('delete from math_projects returning *'),[]);
    await assert.rejects(share(row.id,false),/unavailable/);
    await query('insert into math_projects(name,snapshot) select * from read_math_project($1)',[token]);
    const [copy] = await query('select * from math_projects');
    assert.equal(copy.owner_id,bob);
    assert.equal(copy.share_token,null);
    await user(alice);
    await query("update math_projects set name='B', snapshot=$1",[latest]);
    assert.deepEqual(await query("update math_projects set name='stale' where updated_at=$1 returning id",[row.updated_at]),[]);
    assert.deepEqual(await view(token),[{name:'B',snapshot:latest}]);
    await share(row.id,false);
    assert.deepEqual(await view(token),[]);
    const next = await share(row.id,true);
    assert.notEqual(next,token);
    assert.deepEqual(await view(token),[]);
    await query('delete from math_projects');
    assert.deepEqual(await view(next),[]);
    await user(bob);
    assert.deepEqual(await query('select snapshot from math_projects'),[{snapshot:first}]);
    console.log('PASS: SQL replay, owner CRUD, RLS, bearer read, latest save, revoke, rotation, delete and independent copy');
} finally { await db.close(); }

// Exercise the actual event handlers without contacting a live Supabase project.
const template = read('src/components/MathProjects.astro').match(/<dialog[\s\S]*?<\/dialog>/)[0];
const source = read('src/scripts/math-projects.js').replace(/^import .*;/,'').replace('export async function','async function');
const id = crypto.randomUUID();
async function editor(search,valid = true) {
    const {window} = new JSDOM(`<input id="project-name"><button id="cloud-save"></button><button id="share"></button>
        <button id="portfolio"></button><span id="receipt"></span><input id="share-url" hidden>${template}`,
        {url:`https://example.org/zh-cn/mathematics/math-lab/${search}`,runScripts:'outside-only'});
    const $ = key => window.document.getElementById(key);
    const writes = [];
    const row = {id,name:'Test',snapshot:first,tool:'2d',updated_at:new Date().toISOString()};
    const api = {
        auth:{getSession:async()=>({data:{session:{user:{id:bob}}}}),onAuthStateChange:()=>{}},
        rpc:()=>api, from:()=>api, eq:()=>api, select:()=>api, order:()=>api, range:()=>({data:[row]}),
        single:()=>({data:row}), insert:payload=>{writes.push(['insert',payload]);return api;},
        update:payload=>{writes.push(['update',payload]);return api;}, delete:()=>{writes.push(['delete']);return api;},
    };
    window.prompt = ()=>'Copy';
    window.confirm = ()=>false;
    $('math-projects').showModal = function(){this.open=true;};
    $('math-projects').close = function(){this.open=false;};
    const setup = window.Function('supabase',`${source}\nreturn setupProjects;`)(api);
    await setup({t:(_,zh)=>zh, snapshot:()=>latest, restore:()=>valid, thumbnail:async()=>''});
    return {window,$,writes};
}
for (const search of [`?project=${id}`,`?shared=${id}`,'?project=bad']) {
    const {$,writes} = await editor(search,false);
    assert.ok($('cloud-save').disabled && $('share').disabled && $('project-as').disabled);
    await $('cloud-save').onclick();
    assert.equal(writes.length,0);
}
const shared = await editor(`?shared=${id}`);
assert.equal(shared.$('share').disabled,true);
await shared.$('cloud-save').onclick();
assert.equal(shared.writes[0][0],'insert');
assert.equal(shared.window.location.search,`?project=${id}`);
await shared.$('cloud-save').onclick();
assert.equal(shared.writes[1][0],'update');
const portfolio = await editor('?projects=1');
assert.ok(portfolio.$('math-projects').open);
const card = portfolio.$('projects-list').firstElementChild;
assert.equal(card.querySelector('h3').textContent,'Test');
await card.querySelector('[data-act=delete]').onclick();
assert.equal(portfolio.writes.length,0);
await card.querySelector('[data-act=copy]').onclick();
assert.equal(portfolio.writes[0][0],'insert');
console.log('PASS: editor restore guards, shared save-as, subsequent update, portfolio auto-open, cancel delete and duplicate');
