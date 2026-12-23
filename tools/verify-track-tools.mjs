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
 assert.ok($('[role=alert]').textContent);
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
window.close();console.log('Track tools OK: invalid input, three terrain profiles, undo, snapshot round-trip, ruler, stopwatch and records');
