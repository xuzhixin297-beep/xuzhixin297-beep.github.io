import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {dt,measure,orbit,preset,readSpace,step} from '../src/lib/physics-space.js';
import {forces} from '../src/lib/physics-space-solver.js';
import {space} from '../src/scripts/physics-space.js';

const close=(v,w,t=1e-9)=>assert.ok(Math.abs(v-w)<t,`${v} != ${w}`);
const advance=(c,n=240)=>{for(let i=0;i<n;i++) step(c.balls,c);};
const old={gravity:0,G:1,speed:1,yaw:30,pitch:28,balls:orbit().balls.map(({x,y,z,vx,vy,vz,mass})=>({x,y,z,vx,vy,vz,mass}))};
assert.deepEqual(readSpace(old),orbit());
for (const id of ['orbit','spring','pendulum','three-body','collision','charged']) {
    const c=preset(id); assert.deepEqual(readSpace(JSON.parse(JSON.stringify(c))),c);
}
for (const patch of [{zoom:0},{forces:'false'},{links:null},{Bx:Infinity},{auto:1},{restitution:-1},
    ...[{name:3},{name:'a'.repeat(33)},{radius:0},{charge:20},{fixed:0}].map(p=>({balls:[{...orbit().balls[0],...p}]})),
    ...[{a:1},{b:2},{a:0.1},{type:'bad'},{length:0},{k:NaN}].map(l=>({links:[{...preset('spring').links[0],...l}]})),
    {links:Array(2).fill(preset('spring').links[0])}]) assert.equal(readSpace({...orbit(),...patch}),null);
const p=preset('pendulum'); advance(p,2400); close(measure(p.balls,0,1)[0],2.5); close(p.balls[0].z,2); assert.ok(Math.abs(p.balls[1].y)>0.01);
const s=preset('spring'); close(forces(s.balls,s,dt)[0].x,12,0.002);
advance(s); close(measure(s.balls,0,1)[0],2+Math.cos(Math.sqrt(24)),0.001);
for (const type of ['rope','rod']) {
    const c=preset('spring'); c.links[0]={type,a:0,b:1,length:4}; advance(c);
    close(measure(c.balls,0,1)[0],type==='rope'?3:4);
}
const collision=preset('collision'); Object.assign(collision.balls[1],{y:0,z:0,mass:1}); advance(collision,480);
close(collision.balls[0].vx,-0.9); close(collision.balls[1].vx,0.9);
const field=preset('charged'); field.Ez=0; advance(field,2400); close(measure(field.balls,0,1)[1],Math.hypot(1.6,0.4));
const e=preset('charged'); e.Bz=0; advance(e); close(e.balls[0].vz,0.65); close(e.balls[1].vz,-0.65);
const triple=preset('three-body'); advance(triple,2400); close(measure(triple.balls,0,1)[0],Math.sqrt(12),0.0001);
console.log('P2 numerical, forces, v1 and validation passed');

const {window}=new JSDOM('<div id="editor"></div><div id="reader"></div>');
let callback,blob;
Object.assign(globalThis,{window,document:window.document,ResizeObserver:class {observe(){}},cancelAnimationFrame(){},requestAnimationFrame(fn){callback=fn;return 1;}});
const text=[];
const ctx=new Proxy({fillText(v){text.push(v);}},{get:(o,k)=>o[k]??(()=>{})});
Object.defineProperties(window.HTMLCanvasElement.prototype,{clientWidth:{value:500},clientHeight:{value:400},getContext:{value:()=>ctx}});
window.HTMLAnchorElement.prototype.click=function(){assert.equal(this.download,'space.csv');};
URL.createObjectURL=data=>{blob=data;return 'blob:space';};
const host=document.querySelector('#editor'), reader=document.querySelector('#reader');
const lab=space(host,(en)=>en), embed=space(reader,(_,zh)=>zh,true);
const ui=k=>host.querySelector(`[data-ps="${k}"]`);
const change=(key,value,event='change')=>{const node=ui(key); node.value=value; node.dispatchEvent(new window.Event(event));};
const load=id=>host.querySelector(`[data-preset="${id}"]`).click();
assert.ok(lab.restore(old)); load('pendulum'); change('name','Pivot <b>');
assert.ok(text.includes('1 Pivot <b>')); assert.equal(lab.snapshot().balls[0].name,'Pivot <b>'); assert.equal(host.querySelector('b'),null);
assert.ok(embed.restore(lab.snapshot())); assert.deepEqual(embed.snapshot(),lab.snapshot());
assert.ok(reader.querySelector('.ps-measure').textContent.includes('距离 2.500')); assert.equal(reader.querySelector('.ps-editor'),null);
const before=lab.snapshot(); assert.equal(lab.restore({...before,links:[{}]}),false); assert.deepEqual(lab.snapshot(),before);
ui('link-remove').click(); change('link-type','rod'); change('link-length','2.5'); ui('link-add').click();
assert.equal(lab.snapshot().links[0].type,'rod'); ui('link-add').click();assert.equal(lab.snapshot().links.length,1);
change('zoom','2','input'); assert.equal(lab.snapshot().auto,false); assert.equal(lab.snapshot().zoom,2);
ui('fixed').click(); assert.equal(lab.snapshot().balls[0].fixed,false);
load('three-body'); change('link-a','1');change('link-b','2');ui('link-add').click();
const remove=Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='Remove'); remove.click();
assert.equal(lab.snapshot().links[0].a,0); remove.click(); assert.equal(lab.snapshot().links.length,0);
load('collision'); assert.ok(ui('collisions').checked); change('radius','0'); assert.equal(lab.snapshot().balls[0].radius,0.32);
load('charged'); assert.ok(text.includes('B')&&text.includes('E')&&text.some(t=>t.endsWith(' N')));
host.querySelector('.ps-stage button').click(); callback(performance.now()+100); lab.pause();
ui('csv').click(); const rows=(await blob.text()).split('\r\n');assert.ok(rows.length>=4);assert.match(rows[0],/distance_1_2_m/);
assert.ok(rows.at(-1).split(',').every(v=>Number.isFinite(+v)));
console.log('P2 jsdom editor, Chinese reader, mock canvas labels, animation and CSV passed:',rows.length-1,'samples');
