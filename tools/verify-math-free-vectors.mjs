import assert from 'node:assert/strict';
import {resolveSpaceRows} from '../src/lib/math-space-input.js';
import {resolveRows} from '../src/lib/math-symbols.js';
import {geometry} from '../src/lib/math-objects.js';
import {spaceTrace} from '../src/lib/math-space.js';
const input=(text,kind='function')=>({kind,text,visible:true,color:'#abc'});
const space=(...texts)=>resolveSpaceRows(texts.map(t=>input(t)),1,2,5);
const [v,w]=space('vec((a,b,c),(d,e,f))','vector(P,Q)','P=(1,2,3)','Q=(4,1,-2)','c=3','d=4','e=1','f=-2');
assert.equal(v.kind,'vector3');
assert.deepEqual(v.direct,w.direct);
const trace=v.direct.trace;
const origin=spaceTrace('vector3','(3,-1,-5)',1,2,5,'#abc');
for(const [k,start] of [['x',1],['y',2],['z',3]]) {
    assert.equal(trace[k][0],start);
    origin[k].forEach((n,i)=>assert.ok(Math.abs(n+start-trace[k][i])<1e-12));
}
assert.deepEqual(spaceTrace('vector3','vec((1,2,3),(4,1,-2))',1,2,5,'#abc'),trace);
for(const text of ['vec(A,B)','vec((1,2),(3,4))','vec((1,2,3),(1,2,3))','(t,t,t){2<=t<=1}']) assert.ok(space(text)[0].error,text);
for(const text of ['(1+t,2-t,3t)','r(t)=(1,2,0)+t(1,-1,3)','x(t)=1+t,y(t)=2-t,z(t)=3t']) {
    const t=space(text+'{0≤t≤1}')[0].direct.trace;
    assert.deepEqual([t.x[0],t.y[0],t.z[0],t.x.at(-1),t.y.at(-1),t.z.at(-1)],[1,2,0,2,1,3]);
}
const rows=resolveRows([input('vec(A,B)'),input('A=(1,2)'),input('B=(4,1)'),input('dot(v1,v1)','vector'),input('vec((1,2),(4,1))','vector'),input('(1+t,2-t){0<=t<=1}')]);
assert.equal(resolveRows([input('x(t)=1+t,y(t)=2-t{0<=t<=1}')])[0].text,rows[5].text);
const graph=i=>geometry(rows,i,0,0,5);
assert.deepEqual(graph(0).points,{x:[1,4],y:[2,1]});
assert.deepEqual(graph(0),graph(4));
assert.equal(graph(3).points.info,'点积 = 10');
assert.equal(graph(5).trace.x.at(-1),2);
console.log('PASS two-point vectors, translated wings, named points, displacement arithmetic and t ranges');
