import assert from 'node:assert/strict';
import { vectorResult, removeVectorRow } from '../src/lib/math-vectors.js';

const vector = text => ({kind:'vector',text,visible:true});
const point = (x,y) => ({x:[0,x],y:[0,y]});
const rows = ['(a,b)','sin(x)','1,0','v1 + v3','v4−v1','proj(v1,v3)',
    'mat(0,-1,1,0,v1)','dot(v1,v3)','angle(v3,v10)','0,1','v8+v1'].map(vector);
rows[0].visible = false;
rows[1].kind = 'function';
const original = structuredClone(rows);
const get = i => vectorResult(rows,i,3,4);
assert.deepEqual(get(0),point(3,4));
assert.deepEqual(get(3),point(4,4));
assert.deepEqual(get(4),point(1,0));
assert.deepEqual(get(5),point(3,0));
assert.deepEqual(get(6),point(-4,3));
assert.deepEqual(get(7),{info:'点积 = 3'});
assert.deepEqual(get(8),{info:'夹角 = 90°'});
assert.throws(() => get(10),/reference/);
assert.deepEqual(rows,original);

const calc = (...texts) => vectorResult(texts.map(vector),0,3,4);
assert.deepEqual(calc('mat(a,b,1,2,v2)','1,2'),point(11,5));
assert.deepEqual(calc('angle(v2,v3)','1,0','-1,0'),{info:'夹角 = 180°'});
assert.throws(() => calc('v1+v1'),/cycle/);
assert.throws(() => calc('v2+v2','proj(v1,v1)'),/cycle/);
assert.throws(() => calc('v1+v2'.padEnd(161)),/syntax/);
for (const text of ['v0+v2','v2-v3','proj(v2,v2)','angle(v2,v2)','mat(0,1,1,v2)','v2+v2;']) {
    assert.throws(() => calc(text,'0,0'),text);
}
assert.throws(() => calc('v2+v2','1e308,0'),/domain/);
const chain = Array.from({length:64},(_,i) => `v${i+2}+v${i+2}`);
assert.throws(() => calc(...chain,'1,0'),/length/);
assert.deepEqual(calc(...chain.slice(0,40),'1,0'),point(2**40,0));

removeVectorRow(rows,1);
assert.deepEqual(get(2),point(4,4));
assert.equal(rows[7].text,'angle(v2,v9)');
removeVectorRow(rows,0);
assert.equal(rows[1].text,'v0 + v1');
assert.equal(rows[4].text,'mat(0,-1,1,0,v0)');
assert.throws(() => get(1),/reference/);
removeVectorRow(rows,0);
assert.equal(rows[0].text,'v0 + v0');
console.log('Math Lab vector checks passed');
