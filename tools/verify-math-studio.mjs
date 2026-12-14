import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { initial, curves, matrices, transform, curvePoints, validate } from '../src/lib/math-studio.js';

for (const example of Object.values(curves)) {
    const points = curvePoints({...initial,...example});
    assert.equal(points.filter(Boolean).length,1001);
}
assert.deepEqual(curvePoints(initial)[0],[3,0]);
assert.deepEqual(curvePoints({...initial,...curves.heart})[0],[0,5]);
assert.equal(curvePoints({...initial,r:'sqrt(t)+tan(theta)'})[0][0],0);
assert.equal(curvePoints({...initial,r:'1/(θ-pi)'})[500],null);
for (const r of ['constructor(t)','a=1','t[1]','sqrt(-1)','x'.repeat(161)]) assert.throws(()=>validate({...initial,r}));
for (const m of [...Object.values(matrices), {a:2,b:5,c:4,d:-1}, {a:0,b:0,c:1,d:0}]) {
    const {apply,eigen} = transform({...initial,...m});
    for (const {lambda,vector} of eigen) apply(...vector).forEach((n,i)=>assert.ok(Math.abs(n-lambda*vector[i])<1e-10));
}
assert.equal(transform({...initial,...matrices.turn}).eigen.length,0);
assert.equal(transform({...initial,...matrices.shear}).eigen.length,1);
assert.equal(transform({...initial,a:1}).scalar,true);
const source = await readFile(new URL('../src/components/MathStudio.astro',import.meta.url),'utf8');
const {window} = new JSDOM(source,{url:'https://example.org/zh-cn/mathematics/math-lab/'});
globalThis.document = window.document;
globalThis.location = window.location;
await import('../src/scripts/math-studio.js');
const root = document.querySelector('#studio');
const $ = id => root.querySelector(`#studio-${id}`);
function set(id,value) {
    $(id).value = value;
    $(id).dispatchEvent(new window.Event($(id).tagName==='SELECT'?'change':'input',{bubbles:true}));
}
assert.match($('title').textContent,/曲线/);
assert.ok($('plot').querySelector('path').getAttribute('d').length>1000);
set('example','cycloid');
assert.equal($('mode').value,'parametric');
set('x','sin(t)'); set('trace',125);
assert.match($('result').textContent,/\(1, 1\)/);
$('next').click();
assert.match($('guide').textContent,/2\/3/);
const saved = JSON.parse(JSON.stringify(root.snapshot()));
set('x','evil()');
assert.ok($('error').textContent);
assert.deepEqual(root.snapshot(),saved);
set('mode','matrix');
set('a',3); set('vy',4);
assert.match($('result').textContent,/Av = \(3, 4\)/);
set('transform','turn');
assert.match($('result').textContent,/无实特征向量/);
assert.equal(root.restore(saved),true);
assert.deepEqual(root.snapshot(),saved);
for (const bad of [null,{},[],{...saved,trace:-1},{...saved,mode:'other'},{...saved,a:Infinity},{...saved,x:'<svg>'},{...saved,step:3}]) {
    assert.equal(root.restore(bad),false);
    assert.deepEqual(root.snapshot(),saved);
}
set('x','sqrt(t-9)'); set('from',3);
set('mode','polar');
assert.equal($('from').value,'0');
assert.equal(root.restore(root.snapshot()),true);
set('mode','parametric');
assert.equal($('from').value,'3');
assert.equal($('error').textContent,'');
import { defaults, contour, multiply, binomial, solve } from '../src/lib/math-experiments.js';
const old = {...saved};
for (const key of Object.keys(defaults)) delete old[key];
assert.ok(root.restore(old));
assert.deepEqual(root.snapshot(),saved);
const circle=contour(initial);
assert.ok(circle.length>200 && circle.flat().every(([x,y])=>Math.abs(Math.hypot(x,y)-2)<.00002));
assert.equal(contour({...initial,equation:'1/(x-0.012)'}).length,0);
assert.deepEqual(multiply(initial),[-1,2]);
assert.equal(binomial(initial).probability,672/1024);
for (const chance of [0,.1,.99,1]) assert.ok(Math.abs(binomial({...initial,trials:100,chance,low:0,high:100}).probability-1)<1e-12);
const {points}=solve({...initial,slope:'y',span:1});
for (const [x,y] of points) assert.ok(Math.abs(y-Math.exp(x))<1e-11);
for (const [mode,id,bad,good] of [['implicit','equation','x==','x*y=1'],['complex','wi',21,2],['probability','chance',-1,.7],['ode','slope','1/x','cos(x)']]) {
    set('mode',mode);
    assert.equal($(mode).hidden,false);
    set(id,bad);
    assert.ok($('error').textContent);
    set(id,good);
    assert.equal($('error').textContent,'');
    assert.ok($('result').textContent && $('plot').childElementCount);
    assert.equal(root.restore({...root.snapshot(),[id]:bad}),false);
    assert.ok(root.restore(JSON.parse(JSON.stringify(root.snapshot()))));
}
console.log('Math Studio OK: seven topics, numeric references, input recovery and legacy snapshots.');
