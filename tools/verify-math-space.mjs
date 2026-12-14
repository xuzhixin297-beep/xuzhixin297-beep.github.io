import assert from 'node:assert/strict';
import { spaceExamples, spaceHints, spaceTrace } from '../src/lib/math-space.js';

const kinds = ['vector3','line3','plane3','parametric3','spherical','cylindrical'];
const color = '#145abc';
const trace = (kind,text) => spaceTrace(kind,text,2,3,4,color);
const near = (actual,expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<1e-10, `${actual} ≠ ${expected}`);
assert.deepEqual(Object.keys(spaceExamples),kinds);
assert.deepEqual(Object.keys(spaceHints),kinds);
for (const kind of kinds) {
    assert.ok(spaceHints[kind].length);
    const data = trace(kind,spaceExamples[kind]);
    const line = kind==='vector3' || kind==='line3';
    assert.equal(data.type,line ? 'scatter3d' : 'surface');
    assert.equal(line ? data.line.color : data.colorscale[0][1],color);
    for (const axis of [data.x,data.y,data.z]) {
        assert.equal(axis.length,data.x.length);
        assert.ok(axis.length>=2 && axis.flat().every(Number.isFinite));
    }
}
const arrow = trace('vector3','(a-b)，exp(0)，(sqrt(9))');
assert.deepEqual([arrow.x[1],arrow.y[1],arrow.z[1]],[-1,1,3]);
const vertical = trace('vector3','(0,0,2)');
assert.ok(vertical.y[2]*vertical.y[4]<0 && vertical.z[2]<2);
const line = trace('line3','(a,0,b);(1,-1,2)');
assert.deepEqual([line.x,line.y,line.z],[[-2,6],[4,-4],[-5,11]]);
const plane = trace('plane3','2,1,0,5');
for (let j=0;j<plane.x.length;j++) plane.x[j].forEach((x,i)=>near(2*x+plane.y[j][i],5));
const param = trace('parametric3','(u,v,a*u+b*v)');
near(param.z[0].at(-1),-4);
const hole = trace('parametric3','u,v,sqrt(u)');
assert.equal(hole.z[0][0],null);
near(hole.z[0].at(-1),2);
const sphere = trace('spherical','a+sin(theta)*sin(phi)');
const n=sphere.z.length-1;
near(sphere.z[0][0],2);
near(sphere.z[n][0],-2);
near(sphere.y[n/2][n/4],3);
const cylinder = trace('cylindrical','b+cos(θ)+z/4');
near(cylinder.x[0][0],3);
near(cylinder.y[n][n/4],4);
near(cylinder.z[n][0],4);
for (const [kind,text] of [
    ['unknown','1'],['vector3','0,0,0'],['vector3','1,2'],['vector3','1,,3'],
    ['vector3','x^0,2,3'],['vector3','1/0,2,3'],['line3','1,2,3;0,0,0'],
    ['line3','1,2,3'],['plane3','0,0,0,1'],['plane3','a,2,b'],
    ['parametric3','u,v,sqrt(-1)'],['parametric3','u,v,x'],['parametric3','u,v,random()'],
    ['spherical','z'],['spherical','θ=2'],['cylindrical','phi'],['cylindrical','1#comment'],
    ['spherical','1'.repeat(161)],['cylindrical','1/0']
]) assert.throws(()=>trace(kind,text),`${kind}: ${text}`);
for (const r of [0,-1,Infinity,NaN]) assert.throws(()=>spaceTrace('line3',spaceExamples.line3,1,2,r,color));
console.log('Math space: six default traces, numeric geometry and invalid inputs passed.');
