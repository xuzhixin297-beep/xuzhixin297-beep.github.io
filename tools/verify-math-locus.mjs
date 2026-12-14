import assert from 'node:assert/strict';
import { recordPoint, validTrail, trailSeries, trailLimit } from '../src/scripts/math-locus.js';
import { resolveRows } from '../src/lib/math-symbols.js';
import { editHistory } from '../src/scripts/math-editing.js';
const rows=['k=0','A=(0,0)','B=(3*cos(k),2*sin(k))','M=midpoint(A,B)'].map(text=>({text,kind:'function',visible:true}));
const history=editHistory();
history.record(rows);
for (const k of [0,1,2,3]) {
    rows[0].text=`k=${k}`;
    const {point}=resolveRows(rows,1,0,5)[3];
    assert.ok(recordPoint(rows[3],point,k===2));
    assert.ok(recordPoint(rows[3],point));
    history.record(rows,'slider',100*k);
}
const [trace]=trailSeries(rows);
assert.equal(trace.x.length,5);
assert.equal(trace.x[2],null);
assert.ok(Math.abs(trace.y[4]-Math.sin(3))<1e-8);
assert.equal(trailSeries(history.step(false)).length,0);
assert.deepEqual(trailSeries(history.step(true)),[trace]);
assert.equal(recordPoint(rows[3],{x:NaN,y:0}),false);
for(let i=0;i<600;i++) recordPoint(rows[3],{x:i,y:-i});
assert.equal(rows[3].trail.length,trailLimit);
assert.ok(validTrail(rows[3].trail));
for (const value of [[],[[1,2,3]],[[1,'2']],[[Infinity,1]],Array(513).fill([0,0])]) assert.ok(!validTrail(value));
rows[3].visible=false;
assert.deepEqual(trailSeries(rows),[]);
console.log('PASS: derived ellipse, pause gaps, bounded sampling, history and trail validation');
