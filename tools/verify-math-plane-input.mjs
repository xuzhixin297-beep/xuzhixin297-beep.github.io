import assert from 'node:assert/strict';
import { resolveRows, missingParameters } from '../src/lib/math-symbols.js';
import { geometry } from '../src/lib/math-objects.js';

const input=text=>({kind:'function',text,visible:true,color:'#123abc'});
const parse=(...texts)=>resolveRows(texts.map(input),2,3,4);
function graph(text) {
    const rows=parse(text);
    assert.equal(rows[0].error,undefined,text);
    return geometry(rows,0,2,3,4).trace;
}
for (const text of ['3x+2y=1','ax+by=1','x²+y²=4','(x-1)²+(y+2)²-9','y=ay+x','x=y²','x＝a']) {
    assert.equal(parse(text)[0].kind,'implicit',text);
    assert.ok(graph(text).x.length,text);
}
assert.equal(parse('kx=6','k=2')[0].relation.residual(3,10),0);
assert.equal(parse('y=ay+x')[0].relation.residual(2,-2),0);
assert.equal(parse('x=a')[0].relation.axis,'x');
assert.deepEqual(graph('（2，sqrt(9)）').y,[3]);
const rows=['Segment(A,B)','A(a,b)','B=(4,0)','C=Circle(A,k)','radius(C)','k=2','f(x)=kx','y=f(x)+1','t=3','P=(t,0)'].map(input);
const copy=structuredClone(rows);
const result=resolveRows(rows,2,3,4);
assert.deepEqual(rows,copy);
for (const row of result) assert.equal(row.error,undefined,row.text);
assert.deepEqual(result[0].trace.x,[2,4]);
assert.deepEqual(result[1].point,{x:2,y:3});
assert.equal(result[4].value,2);
assert.equal(result[7].relation.explicit(3),7);
assert.equal(result[9].point.x,3);
assert.deepEqual(graph('segment((a,b),(sqrt(9),-1))').x,[2,3]);
assert.deepEqual(graph('segment(0,1,2,3)').y,[1,3]);
assert.deepEqual(graph('line((1,0),(1,3))').x,[1,1]);
assert.equal(graph('circle((1,2),3)').x[0],4);
for (const text of ['(x,y)=(a,b)+t(1,2)','r(t)=(a,b)+t*(1,2)','(a+t,b+2t)','x=a+t; y=b+2t','x(t)=a+t,y(t)=b+2t']) {
    const {x,y}=graph(text);
    assert.deepEqual([x[0],y[0],x.at(-1),y.at(-1)],[-2,-5,6,11],text);
}
assert.equal(graph('(1,2)+t(2,3);0≤t≤1').y.at(-1),5);
assert.deepEqual(graph('(cos(t),sin(t))').x,graph('cos(t),sin(t)').x);
assert.deepEqual(missingParameters(parse('kx=2','y=mx+c','x=a+t,y=qt','(u,v)')),['k','m','c','q','u','v']);
const templates=['parametric','point','implicit','inequality','vector'].map((kind,i)=>({kind,text:['t,t;-1;1','(1,2)','x²-1','x>0','(1,2)'][i]}));
assert.deepEqual(resolveRows(templates).map(row=>row.kind),templates.map(row=>row.kind));
for (const text of ['circle((0,0),-1)','segment((0,0),(0,0))','line((1,2),Z)','circle((0,1),random())','x=1=2','x=1#comment']) assert.ok(parse(text)[0].error,text);
console.log('Plane input: relations, points, inline constructions, parametric lines, templates and sliders passed.');
