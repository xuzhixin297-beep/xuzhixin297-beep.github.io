import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {compileProgram,dt} from '../src/lib/physics-program.js';
import {program} from '../src/scripts/physics-program.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
const body=compileProgram(`A=point(2,3)
A.mass=2
A.force=(6,-4)
B=point(A.x+2,A.y+3)
v=vec(A,B)
d=dot(v,v)
r=B.x+B.y`);
for(let i=0;i<120;i++)body.step();
close(body.time,1); close(body.values.get('A').x,3.5); close(body.values.get('A').y,2);
close(body.values.get('d'),13); close(body.values.get('r'),10.5);
close(compileProgram('a=-2^2+2^3^2+3(2+1)').values.get('a'),517);
for(const invalid of ['','t=1','a=window','a=1/0','a=sqrt(-1)','a=alert(1)','a=1;foo()','a=2\na=3','a=b\nb=a','a=1\nb=a.x','A=point(0,0)\nA.mass=0','A=point(1,2)\nA.force=1','a=slider(2,1,0)','a=1\nb=a.constructor','a=1e9','a=1000001','a=2^1024','a='+'-'.repeat(150)+'1','a=0#'+'x'.repeat(4096),Array.from({length:65},(_,i)=>`x${i}=0`).join('\n')])assert.throws(()=>compileProgram(invalid),undefined,invalid);
const unstable=compileProgram('a=1/(1-120t)'); assert.throws(()=>unstable.step()); close(unstable.time,0);
const {window}=new JSDOM('<main></main><aside></aside>',{pretendToBeVisual:true});
const calls=[];
window.HTMLCanvasElement.prototype.getContext=()=>new Proxy({measureText:()=>({width:12})},{get:(target,key)=>target[key]??((...args)=>{calls.push([key,...args]);})});
let raf; window.requestAnimationFrame=fn=>{raf=fn;return 1;};window.cancelAnimationFrame=()=>{raf=null;};
const host=window.document.querySelector('main'), get=sel=>host.querySelector(sel);
const lab=program(host,en=>en,false), initial=lab.snapshot();
assert.ok(calls.some(([op])=>op==='arc')&&calls.some(([op])=>op==='rotate'));
const sample=compileProgram(initial.source); close(sample.values.get('F').y,1.5); close(sample.values.get('d'),4.5*(Math.sqrt(3)+1));
sample.step(); assert.ok(sample.values.get('A').force.y>0); close(sample.time,dt);
const input=get('input'); input.value='90'; input.dispatchEvent(new window.Event('input'));
const saved=lab.snapshot(); assert.equal(saved.sliders.θ,90); assert.match(get('[data-program=readout]').textContent,/d = 9/);
get('[data-program=play]').click(); raf(0);raf(50);
assert.match(get('[data-program=readout]').textContent,/A = \(2\.003/);
for(const cfg of [null,{}, {...saved,balls:[1]}, {...saved,sliders:{θ:400}}, {...saved,sliders:{θ:'1'}},{...saved,sliders:{unknown:0}}, {...saved,source:'a=1/0'}]){
    assert.equal(lab.restore(cfg),false);assert.deepEqual(lab.snapshot(),saved);assert.ok(raf);
}
lab.pause();assert.equal(raf,null);
const text=get('textarea');text.value='A=point(';text.dispatchEvent(new window.Event('input'));
assert.match(get('[role=status]').textContent,/Line 1/);assert.deepEqual(lab.snapshot(),saved);assert.ok(get('[data-program=play]').disabled);
get('[data-program=reset]').click(); assert.equal(text.value,saved.source);assert.equal(get('[role=status]').textContent,'');
for(const option of [...get('select').options].slice(1)){
    get('select').value=option.value;get('select').dispatchEvent(new window.Event('change'));
    const m=compileProgram(lab.snapshot().source);for(let i=0;i<300;i++)m.step();
}
const embed=window.document.querySelector('aside');const reader=program(embed,(_,zh)=>zh,true);
assert.equal(reader.restore(JSON.parse(JSON.stringify(saved))),true);assert.deepEqual(reader.snapshot(),saved);
assert.ok(embed.querySelector('[data-program=editor]').hidden);assert.equal(embed.querySelector('button').textContent,'播放');
embed.querySelector('[data-program=step]').click();assert.ok(embed.textContent.includes('0.008 s'));
window.close();console.log('Program: DSL, limits, motion, examples, Canvas calls, edit recovery, sliders, playback, atomic snapshots and embedded controls passed.');
