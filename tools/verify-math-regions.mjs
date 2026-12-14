import assert from 'node:assert/strict';
import { contour, defaults, validateExperiments } from '../src/lib/math-experiments.js';
import { regionExamples, regionHints, regionTrace } from '../src/lib/math-regions.js';

const color='#177abc';
const trace=(kind,text)=>regionTrace(kind,text,2,1,4,color);
const close=(x,y,eps=1e-10)=>assert.ok(Math.abs(x-y)<eps,`${x} ≠ ${y}`);
assert.deepEqual(Object.keys(regionHints),Object.keys(regionExamples));
for (const kind of ['implicit','inequality','parametric']) {
    const t=trace(kind,regionExamples[kind]);
    assert.equal(typeof regionHints[kind],'string');
    assert.equal(t.type,'scatter');
    assert.equal(t.mode,'lines');
    assert.equal(t.line.color,color);
    assert.equal(t.x.length,t.y.length);
    assert.ok(t.x.length>100 && t.x.every((x,i)=>x===null ? t.y[i]===null : Number.isFinite(x) && Number.isFinite(t.y[i])));
}
const circle=trace('implicit','(x-b)^2+y^2=a^2');
circle.x.forEach((x,i)=>{ if (x!==null) close(Math.hypot(x-1,circle.y[i]),2,.00002); });
assert.equal(contour({...defaults,equation:'1/(x-0.012)'}).length,0);
assert.throws(()=>validateExperiments({...defaults,equation:'x=a'}));
assert.ok(trace('inequality','x<y<2').x.length);
const disk=trace('inequality','(x-b)^2+y^2≤a^2');
assert.equal(disk.fill,'toself');
assert.equal(disk.fillcolor,color);
let area=0;
for (let i=0;i<disk.x.length;i+=6) {
    const {x,y}=disk;
    assert.equal(x[i+5],null);
    assert.equal(x[i],x[i+4]);
    assert.equal(y[i],y[i+4]);
    close(x[i]+x[i+1],2);
    area+=(x[i+1]-x[i])*(y[i+2]-y[i]);
}
close(area,4*Math.PI,.1);
assert.equal(trace('inequality','x>x').x.length,0);
assert.ok(trace('inequality','x>=x').x.length>0);
assert.ok(trace('inequality','x^2>1').x.length===2*trace('inequality','x<1').x.length);
const p=trace('parametric','cos(t),sin(t)');
assert.deepEqual(p,trace('parametric','cos(t),sin(t);0;2*pi'));
close(p.x[0],1); close(p.y[250],1); close(p.y.at(-1),0);
const arc=trace('parametric','a*cos(t),b*sin(t);-π/2;π/2');
close(arc.x[500],2); close(arc.y[0],-1); close(arc.y.at(-1),1);
assert.equal(trace('parametric','t,1/t;-1;1').x[500],null);
for (const [kind,inputs] of Object.entries({
    implicit:['x==y','z=eval(x)'], inequality:['x=y','x<y<','x<=random()','x>=z=1'],
    parametric:['t','t,t;0','t,t;2;1','t,t;0;1/0','t,t;0;t','t,x','t,import(t)','t,t;0;random()']
})) for (const text of inputs) assert.throws(()=>trace(kind,text),text);
console.log(`Math regions OK: ${circle.x.length/3} contour segments, disk area ${area.toFixed(4)}, ${p.x.length} parameter samples.`);
