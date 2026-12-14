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
console.log('Math Studio OK: four curves, eigenpairs, Chinese UI, live edits, independent ranges, guide, JSON round-trip and invalid data rejection.');
