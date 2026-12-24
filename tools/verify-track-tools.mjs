import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {tracks} from '../src/scripts/physics-tracks.js';

const {window}=new JSDOM('<main></main>',{pretendToBeVisual:true});
for(const key of ['document','Option','requestAnimationFrame','cancelAnimationFrame']) globalThis[key]=window[key];
window.HTMLCanvasElement.prototype.getContext=()=>new Proxy({}, {get:()=>()=>{}});
window.HTMLCanvasElement.prototype.scrollIntoView=()=>{};
const host=document.querySelector('main'), $=s=>host.querySelector(s);
const lab=tracks(host,(_,zh)=>zh),before=lab.snapshot();
const action=k=>$(`[data-do=${k}]`).click();
const heights=$('[name=heights]');
for(const text of ['1,,2','1','0,x',Array(65).fill(1).join(',')]){
 heights.value=text;action('terrain');assert.deepEqual(lab.snapshot(),before);
 assert.ok($('[data-terrain] [role=alert]').textContent);
}
for(const option of $('[name=profile]').options){
 heights.value=option.value;action('terrain');assert.ok(lab.canSave());
 const c=lab.snapshot();assert.equal(c.closed,false);assert.equal(c.start,0);
 assert.deepEqual(c.points,option.value.split(',').map((y,i)=>[-7+2*i,+y]));
 assert.deepEqual(c.speeds,before.speeds);
 action('undo');assert.deepEqual(lab.snapshot(),before);
 assert.ok(lab.restore(JSON.parse(JSON.stringify(c))));assert.deepEqual(lab.snapshot(),c);
 assert.ok(lab.restore(before));
}
const line={...before,closed:false,x:'u',y:'0',lo:-4,hi:4};
assert.ok(lab.restore(line));
const canvas=$('canvas');canvas.getBoundingClientRect=()=>({left:0,top:0,width:960,height:610});
$('[data-track-meter]').open=true;$('[data-meter=ruler]').click();
for(const [clientX,clientY] of [[0,0],[300,400]])canvas.onpointerdown({clientX,clientY,button:0});
assert.match($('[data-distance]').textContent,/5\.000 m/);
$('[data-meter=watch]').click();action('step');$('[data-meter=record]').click();
assert.match($('[data-records]').textContent,/0\.017 s/);assert.deepEqual(lab.snapshot(),line);
action('jump');
const demo=lab.snapshot();
assert.equal(demo.landing.bounce,.5);
assert.equal(lab.restore({...demo,landing:null}),false);
assert.equal(lab.restore({...demo,landing:{points:[[0,0],[0,1]],bounce:1}}),false);
assert.deepEqual(lab.snapshot(),demo);
assert.ok(lab.restore(JSON.parse(JSON.stringify(demo))));
$('[data-gate=enable]').click();
for(let i=0;i<126;i++)action('step');
const rows=$('[data-gate=records]').rows;
assert.equal(rows.length,2);
assert.equal(rows[0].cells[3].textContent,'0.8');
assert.equal(rows[0].cells[6].textContent,'0.4');
assert.match($('[data-read]').textContent,/碰撞次数 1 · 最近 2.000 s/);
action('off');assert.equal(rows.length,0);assert.ok(!lab.snapshot().landing);
action('undo');assert.deepEqual(lab.snapshot(),demo);
window.close();console.log('Track tools OK: invalid input, three terrain profiles, undo, snapshot round-trip, ruler, stopwatch and records');
