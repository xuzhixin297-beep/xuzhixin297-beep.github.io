import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createSimulation } from '../src/lib/math-simulation.js';

for (const [kind,slots,hits] of [['coin',2,1],['die',6,1],['sample',10,3]]) {
    let index=0;
    const run=createSimulation(kind,()=>((index++%slots)+.5)/slots);
    assert.equal(run(0).frequency,null);
    const first=run(1);
    assert.deepEqual(first.points,[[1,1]]);
    const cycle=run(slots-1);
    assert.equal(cycle.count,hits);
    assert.equal(cycle.probability,hits/slots);
    assert.equal(cycle.frequency,cycle.probability);
    for (let i=0;i<30;i++) run(1000);
    const {points,total,count,frequency}=run(1);
    assert.equal(total,30001+slots);
    assert.equal(count,(30000/slots+1)*hits+1);
    assert.ok(points.length<=513);
    assert.deepEqual(points[0],[1,1]);
    assert.deepEqual(points.at(-1),[total,frequency]);
    assert.ok(points.every(([n,p],i)=>p>=0 && p<=1 && (!i || n>points[i-1][0])));
    assert.deepEqual(first.points,[[1,1]]);
    for (const invalid of [-1,1.5,1001,NaN]) assert.throws(()=>run(invalid),RangeError);
}
assert.throws(()=>createSimulation('unknown'),RangeError);
const source=await readFile(new URL('../src/components/MathStudio.astro',import.meta.url),'utf8');
for (const zh of [false,true]) {
    const {window}=new JSDOM(source,{url:`https://example.org/${zh?'zh-cn/':''}`});
    globalThis.document=window.document;
    globalThis.location=window.location;
    document.body.id='lab';
    document.body.dataset.tool='experiments';
    await import(`../src/scripts/math-studio.js?simulation=${zh}`);
    const root=document.querySelector('#studio');
    const $=id=>root.querySelector(`#studio-${id}`);
    function set(id,value) {
        $(id).value=value;
        $(id).dispatchEvent(new window.Event($(id).tagName==='SELECT'?'change':'input',{bubbles:true}));
    }
    const add=n=>root.querySelector(`[data-batch="${n}"]`).click();
    set('mode','probability');
    set('chance',.7);
    const saved=root.snapshot(), thumbnail=$('plot').outerHTML;
    set('chance',-1);
    assert.ok($('error').textContent);
    for (const [kind,probability] of [['coin','50%'],['die','16.67%'],['sample','30%']]) {
        set('simulation',kind);
        assert.equal($('error').textContent,'');
        assert.equal($('runner').hidden,false);
        assert.equal($('binomial').hidden,true);
        assert.equal(window.getComputedStyle($('plot')).display,'none');
        assert.match($('temporary').textContent,zh?/不进入存档/:/not saved/);
        assert.ok($('frequency').textContent.endsWith(probability));
        assert.equal($('observed').getAttribute('d'),'');
        add(1);
        assert.equal($('latest').getAttribute('r'),'4');
        add(100); add(1000);
        assert.match($('frequency').textContent,/\/ 1101 /);
        assert.match($('observed').getAttribute('d'),/^M56\.00 .*L390\.00 /);
        assert.equal($('plot').outerHTML,thumbnail);
        assert.deepEqual(root.snapshot(),saved);
        $('reset-simulation').click();
        assert.equal($('latest').getAttribute('r'),'0');
        add(100);
        assert.equal($('total').textContent,'100');
    }
    assert.equal(root.restore(saved),true);
    assert.equal($('simulation').value,'binomial');
    assert.equal($('runner').hidden,true);
    assert.equal($('frequency').textContent,'');
    assert.equal($('chance').value,'0.7');
    assert.equal($('plot').outerHTML,thumbnail);
    set('simulation','coin'); add(100);
    set('mode','complex');
    assert.equal($('runner').hidden,true);
    set('mode','probability'); set('simulation','coin'); add(1);
    assert.match($('frequency').textContent,/\/ 1 /);
    set('simulation','binomial');
    assert.equal(window.getComputedStyle($('plot')).display,'block');
    assert.equal($('binomial').hidden,false);
    set('simulation','die'); add(100);
    document.body.dataset.tool='2d';
    await Promise.resolve();
    assert.equal($('runner').hidden,true);
    assert.equal($('frequency').textContent,'');
    window.close();
}
console.log('Simulation OK: 3 models, bounded chart, bilingual controls, reset, switching, snapshot and thumbnail isolation.');
