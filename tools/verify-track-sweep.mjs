import assert from 'node:assert/strict';
import {sweep} from '../src/lib/track-sweep.js';

const c = {mode:'contact',side:1,closed:false,x:'u',y:'0',lo:0,hi:100,start:0,points:[],speeds:[5,6],g:10,mass:2,mu:0,law:'2*t'};
const before = structuredClone(c);
const run = (key,a,b,base=c,n=3,s=1) => [...sweep(base,key,a,b,n,s)];
assert.deepEqual(run('speed',0,4),[[0,20,0,null],[2,20,2,null],[4,20,4,null]]);
assert.deepEqual(run('mass',1,3).map(r=>r[1]),[10,20,30]);
assert.deepEqual(run('g',0,10).map(r=>r[1]),[0,10,20]);
for (const [mu,peak,v] of run('mu',0,0.6)) {
    assert.equal(peak,20);
    assert.ok(Math.abs(v-Math.max(0,5-10*mu))<1e-9);
}
assert.ok(Math.abs(run('speed',4,6,{...c,hi:2})[0][3]-0.5)<1e-9);
const drive = {...c,mode:'drive'};
assert.deepEqual(run('mass',1,3,drive)[2],[3,30,2,null]);
for (const args of [['speed',1,3,drive],['mu',0,1,drive],['mass',0,1],['g',1,1],['g',0,1,c,22],['g',0,1,c,2,11],['speed',NaN,1]]) assert.throws(()=>run(...args),RangeError);
assert.equal(run('speed',0,2,c,21,10).length,21);
assert.deepEqual(c,before);
console.log('Track sweep OK: four variables, release, drive, bounds, 21 × 10 s, unchanged config');
