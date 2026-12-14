import assert from 'node:assert/strict';
import { freePoint, moveRow, rowOptions, sliderScale, validScale } from '../src/lib/math-row-options.js';
import { resolveRows } from '../src/lib/math-symbols.js';

const rows=[{kind:'vector',text:'(1,2)'},{kind:'vector',text:'(3,4)'},
    {kind:'vector',text:'v1+v2'},{kind:'matrix',text:'mat(1,0,0,1,g1)'}];
moveRow(rows,0,2);
assert.equal(rows[1].text,'v3+v1');
assert.equal(rows[3].text,'mat(1,0,0,1,g3)');
assert.ok(freePoint('A=(-2, 0.25)'));
assert.ok(!freePoint('P=(1,k)'));
assert.ok(!validScale([0,1,0]));
assert.deepEqual(rowOptions({scale:[1,0,1],stroke:['dash',9]}),{});
assert.deepEqual(sliderScale({text:'k=21.125'},{kind:'scalar',name:'k',value:21.125}),[-22,22,.001]);
for (const k of [2,2.5,-4]) {
    const items=['Q=reflect(P,L)','H=foot(P,L)','T=parallel(P,L)','P=(1,k)','L=line(A,B)','A=(-3,-1)','B=(3,1)',`k=${k}`];
    const [q,h,t]=resolveRows(items.map(text=>({kind:'function',text})));
    const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
    near(h.trace.x[0],3*h.trace.y[0]);
    near(q.trace.x[0],2*h.trace.x[0]-1);
    near(q.trace.y[0],2*h.trace.y[0]-k);
    near(t.trace.y[0],k+(t.trace.x[0]-1)/3);
}
console.log('PASS row references, slider limits, free points and dynamic constructions');
