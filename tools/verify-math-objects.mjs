import assert from 'node:assert/strict';
import { geometry, lessonRows, samples } from '../src/lib/math-objects.js';
import { initial } from '../src/lib/math-studio.js';
import { removeVectorRow } from '../src/lib/math-vectors.js';

const rows = [{kind:'function',text:'x^2'}];
for (const mode of ['polar','parametric','matrix','complex','implicit']) {
    const next = lessonRows({...initial,mode},rows.length);
    const list = rows.concat(next);
    next.forEach((_,i)=>geometry(list,i+1,1,0,5));
    if (mode==='complex') assert.deepEqual(geometry(list,3,1,0,5).points,{x:[0,-1],y:[0,2]});
}
rows.push({kind:'matrix',text:samples.matrix});
const mapped = ()=>geometry(rows,1,1,0,5).trace;
assert.equal(mapped().x[0],-25);
assert.equal(mapped().y[0],-5);
rows[0] = {kind:'inequality',text:'x<1',visible:false};
assert.equal(mapped().fill,'toself');
rows[0] = {kind:'point',text:'(1,3)'};
assert.deepEqual(mapped().x,[-3]);
rows.unshift({kind:'function',text:'x'});
rows[2].text='mat(0,-1,1,0,g2)';
removeVectorRow(rows,0);
assert.deepEqual(mapped().y,[1]);
removeVectorRow(rows,0);
assert.match(rows[0].text,/g0/);
assert.throws(()=>geometry(rows,0,1,0,5),/graph/);
console.log('Five lesson imports, matrix mapping and reference repair passed');
