import assert from 'node:assert/strict';
import { resolveSpaceRows } from '../src/lib/math-space-input.js';
import { implicitSurface, sample } from '../src/lib/math-lab.js';
import { sectionAt } from '../src/lib/math-surfaces.js';

const color='#145abc';
const input=text=>({kind:'function',text,color,visible:true});
const resolve=text=>resolveSpaceRows([input(text)],2,3,4)[0];
const trace=text=>{
    const row=resolve(text);
    assert.equal(row.error,undefined,text);
    assert.ok(row.direct,text);
    return row.direct.trace;
};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
for (const [text,residual] of [
    ['3x+2y+16z=1',(x,y,z)=>3*x+2*y+16*z-1],
    ['3x+2y=1',(x,y)=>3*x+2*y-1],
    ['x＝A',x=>x-2],['y=-b',(_,y)=>y+3],
    ['(a+b)*x/2+1=2z-y',(x,y,z)=>2.5*x+1-2*z+y],
    ['Ax+by=sin(a)',(x,y)=>2*x+3*y-Math.sin(2)]
]) {
    const t=trace(text);
    assert.equal(t.type,'surface');
    assert.equal(t.colorscale[0][1],color);
    assert.equal(t.x.flat().length,4);
    for (const j of [0,1]) for (const i of [0,1]) near(residual(t.x[j][i],t.y[j][i],t.z[j][i]),0);
    const section=sectionAt([t],0);
    assert.ok(section.segments.length,text);
    for (const [x,y] of section.segments.flat()) near(residual(x,y,0),0);
}
const sphere=resolve('x²+y²+z²=A²');
assert.equal(sphere.kind,'implicit3');
assert.ok(sectionAt([implicitSurface(sphere.text,2,3,4,color)],0).segments.length);
for (const text of ['x^3-x=0','xy=z','z=sin(z)+x','x/(y+1)=z']) assert.equal(resolve(text).kind,'implicit3',text);
for (const text of ['z=sin(x)+A*y','xy','z={x<=0:1,2}','{x>=0:y,-y}']) {
    const row=resolve(text);
    assert.equal(row.kind,'function');
    assert.ok(sample(row.text,true,2,4,3).z.length);
}
const template={kind:'vector3',text:'(a,b,1)',visible:false};
const rows=[input('Segment(A,B)'),input('A=(a,b,-1)'),input('B=(0,1,2)'),template];
const copy=structuredClone(rows);
const [segment,p,,original]=resolveSpaceRows(rows,2,3,4);
assert.deepEqual(rows,copy);
assert.equal(original,template);
assert.equal(p.name,'A');
assert.equal(p.direct.trace.marker.color,color);
assert.deepEqual(segment.direct.trace.x,[2,0]);
assert.deepEqual(segment.direct.trace.y,[3,1]);
assert.deepEqual(segment.direct.trace.z,[-1,2]);
assert.deepEqual(trace('（A，b，sqrt(9)）').z,[3]);
assert.deepEqual(trace('segment((a,b,1),(b,a,2))').x,[2,3]);
for (const text of ['(x,y,z)=(a,b,1)+t(1,2,-1)','(A+t,b+2t,1-t)','x=a+t; y=b+2t; z=1-t','r(t)=(a,b,1)+t*(1,2,-1)']) {
    const t=trace(text);
    assert.equal(t.type,'scatter3d');
    assert.deepEqual([t.x[0],t.y[0],t.z[0]],[-2,-5,5]);
    assert.deepEqual([t.x.at(-1),t.y.at(-1),t.z.at(-1)],[6,11,-3]);
}
for (const s of ['x=x','x=1=2','(a,b)','(1,2,sqrt(-1))','segment(P,Q)','(1,2,3)+t(0,0,0)','x=random()','x=1#comment','1'.repeat(161)]) assert.ok(resolve(s).error,s);
assert.ok(resolveSpaceRows([input('P=(1,2,3)'),input('P=(0,0,0)')]).every(row=>row.error==='duplicate'));
console.log('Math space input: affine planes, sections, implicit and explicit surfaces, points, lines, segments and row errors passed.');
