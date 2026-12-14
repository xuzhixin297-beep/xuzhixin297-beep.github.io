import assert from 'node:assert/strict';
import { roots, intersections } from '../src/lib/math-solver.js';

let checks=0, max1=0, max2=0;
function check(f,r,expected) {
    let calls=0;
    const actual=roots((x,y)=>{ calls++; assert.equal(y,0); return f(x,y); },r);
    assert.equal(actual.length,expected.length,`${f}: ${JSON.stringify(actual)}`);
    actual.forEach((x,i)=>assert.ok(Math.abs(x)<=r && Math.abs(x-expected[i])<1e-6,`${x} vs ${expected[i]}`));
    assert.ok(calls<13000);
    max1=Math.max(max1,calls);
    checks++;
}
function pair(f,g,r,expected,maxCalls=34999) {
    let calls=0;
    const count=h=>(x,y)=>{ calls++; assert.ok(Math.max(Math.abs(x),Math.abs(y))<=r); return h(x,y); };
    const actual=intersections(count(f),count(g),r);
    const message=`${f}, ${g}: ${JSON.stringify(actual)}`;
    assert.equal(actual.length,expected.length,message);
    for (const [u,v] of expected) assert.ok(actual.some(({x,y})=>Math.hypot(x-u,y-v)<1e-5),message);
    assert.ok(calls<=maxCalls,`${message}: ${calls} calls, expected at most ${maxCalls}`);
    max2=Math.max(max2,calls);
    checks++;
}
check((x,y)=>x*x-y-4,2,[-2,2]);
check(x=>(x-0.123)**2*(x+1),5,[-1,0.123]);
check(x=>Math.abs(x+0.119),4,[-0.119]);
check(x=>Math.sqrt(x)-1,4,[1]);
check(x=>Math.tan(x),4,[-Math.PI,0,Math.PI]);
check(x=>1e-14/(x-0.177),3,[]);
check(x=>x<0.35 ? -1 : 1,2,[]);
check(x=>x*x+1e-9,5,[]);
check(()=>0,5,[]);
check(()=>NaN,5,[]);
check(x=>1e-15*(x-0.2),4,[0.2]);
const circle=(x,y)=>x*x+y*y-1;
const axis=(x,y)=>y;
const h=Math.sqrt(0.5);
pair(circle,axis,5,[[-1,0],[1,0]]);
pair(circle,x=>x-1,4,[[1,0]]);
pair(circle,(x,y)=>x+y-Math.SQRT2,5,[[h,h]]);
pair(circle,(x,y)=>(x-1)**2+y*y-1,4,[[0.5,Math.sqrt(0.75)],[0.5,-Math.sqrt(0.75)]]);
pair(circle,(x,y)=>(x-2)**2+y*y-1,4,[[1,0]]);
pair((x,y)=>y-(x-0.123)**2,axis,5,[[0.123,0]]);
pair((x,y)=>x*y-1,(x,y)=>x*x+y*y-4,4,[[h*(Math.sqrt(3)+1),h*(Math.sqrt(3)-1)],[h*(Math.sqrt(3)-1),h*(Math.sqrt(3)+1)],[-h*(Math.sqrt(3)+1),-h*(Math.sqrt(3)-1)],[-h*(Math.sqrt(3)-1),-h*(Math.sqrt(3)+1)]]);
pair(x=>x-2,(x,y)=>y+2,2,[[2,-2]]);
pair(x=>x-2.01,axis,2,[]);
pair((x,y)=>y-Math.sqrt(x),x=>x-1,3,[[1,1]]);
pair((x,y)=>y-1/(x-0.131),axis,5,[]);
pair((x,y)=>y-x-0.2,(x,y)=>3*x+0.6-3*y,5,[]);
pair(axis,axis,5,[]);
pair(circle,circle,5,[]);
pair(()=>NaN,axis,5,[]);
pair((x,y)=>y-Math.sqrt(x),axis,4,[[0,0]]);
pair(()=>0,()=>0,5,[]);
pair((x,y)=>y-x,(x,y)=>2*y-2*x,5,[]);
check(Math.sin,Math.PI,[-Math.PI,0,Math.PI]);
pair(x=>x*x,x=>x*x,4,[]);
pair((x,y)=>y*y,(x,y)=>2*y*y,4,[]);
pair(x=>x*x,axis,4,[[0,0]]);
check(x=>Math.sqrt(x-1),5,[1]);
check(x=>Math.sqrt(1-x),5,[1]);
pair((x,y)=>y-Math.sqrt(x-1),axis,5,[[1,0]]);
pair((x,y)=>x-Math.sqrt(1-y),x=>x,5,[[0,1]]);
const gridCalls=2*33*33;
for (const f of [(x,y)=>(y-2*x)**2,(x,y)=>y-Math.sqrt(x),(x,y)=>Math.abs(x)+Math.abs(y)-1]) {
    pair(f,(x,y)=>f(x,y),4,[],gridCalls);
    pair(f,(x,y)=>-3.7*f(x,y),4,[],gridCalls);
}
pair((x,y)=>y-2*x,(x,y)=>y-2.01*x,4,[[0,0]]);
console.log(`Math solver: ${checks} checks passed; peak residual calls: roots ${max1}, intersections ${max2}`);
