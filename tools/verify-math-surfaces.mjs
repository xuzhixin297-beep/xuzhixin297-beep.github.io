import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';
import { sample, implicitSurface } from '../src/lib/math-lab.js';
import { models, parametricSurface, sectionAt, sectionTraces, surfaceState } from '../src/lib/math-surfaces.js';

const defaults = {model:'rows',height:0,slice:false};
for (const value of [null,undefined,[],true,'torus',{model:'__proto__',slice:'true',height:Infinity},
    {model:['torus'],height:-2e6},{model:'constructor',height:'1'}]) assert.deepEqual(surfaceState(value),defaults);

for (const key of Object.keys(models)) {
    const grid = parametricSurface(key);
    assert.equal(grid.type,'surface');
    for (const axis of [grid.x,grid.y,grid.z]) assert.ok(axis.flat().every(Number.isFinite));
    const {segments} = sectionAt([grid],0);
    assert.ok(segments.length>10,key);
    const radii = segments.flat().map(([x,y])=>Math.hypot(x,y));
    if (key==='torus') {
        assert.ok(radii.every(r=>Math.abs(r-1)<1e-8 || Math.abs(r-3)<1e-8));
        assert.ok(Math.min(...radii)<1.01 && Math.max(...radii)>2.99);
    }
    if (key==='sphere') assert.ok(radii.every(r=>Math.abs(r-2)<1e-8));
    assert.equal(sectionAt([grid],10).segments.length,0);
}
const bowl = sample('x^2+y^2',true,0,3);
const sphere = implicitSurface('x^2+y^2+z^2=4',0,0,3,'red');
for (const [grid,height,radius] of [[bowl,1,1],[sphere,.5,Math.sqrt(3.75)]]) {
    const cut = sectionAt([grid],height);
    assert.ok(cut.segments.length>20);
    assert.ok(cut.segments.flat().every(([x,y])=>Math.abs(Math.hypot(x,y)-radius)<.02));
    const [plane,line] = sectionTraces(cut);
    assert.ok(plane.z.flat().every(v=>v===height));
    assert.ok(line.z.every(v=>v===height || v===null));
    assert.equal(line.x.length,cut.segments.length*3);
}
assert.equal(sectionAt([bowl],0).points.length,1);
assert.equal(sectionAt([sample('1',true,0,2)],1).coincident,true);
assert.equal(sectionAt([parametricSurface('mobius')],0).coincident,false);
assert.equal(sectionAt([{x:[0,1],y:[0,1],z:[[null,-1],[1,null]]}],0).segments.length,0);

// Node has no CSS loader. Exercise the actual UI module without bundling it.
const hooks = registerHooks({load(url,context,next){
    return url.endsWith('/math-surfaces.css') ? {format:'module',source:'',shortCircuit:true} : next(url,context);
}});
const {setupSurfaces} = await import('../src/scripts/math-surfaces.js');
hooks.deregister();
for (const zh of [true,false]) {
    const {window} = new JSDOM('<details id="surface-lab"><summary>3D</summary></details>');
    const lab = window.document;
    let updates=0, surface=true;
    const ui = setupSurfaces({lab,t:(en,cn)=>zh?cn:en,current:()=>({surface}),update:()=>updates++});
    const el = name=>lab.querySelector('#surface-'+name);
    assert.equal(lab.querySelector('summary').textContent,'3D');
    assert.equal(el('model').options[1].textContent,zh?'环面':'Torus');
    const fn = {kind:'function',points:bowl}, point = {kind:'point3',trace:{z:[1]}};
    const series = [fn,point];
    assert.deepEqual(ui.traces(series),[]);
    el('slice').click();
    el('z').value='1'; el('z').dispatchEvent(new window.Event('input'));
    assert.equal(ui.traces(series)[1].type,'scatter3d');
    assert.deepEqual(series,[fn,point]);
    assert.ok(el('path').getAttribute('d').startsWith('M'));
    el('model').value='sphere'; el('model').dispatchEvent(new window.Event('change'));
    assert.equal(ui.traces(series).length,3);
    assert.deepEqual(series,[point]);
    const path = el('path').getAttribute('d');
    el('height').value='.75'; el('height').dispatchEvent(new window.Event('input'));
    assert.equal(ui.traces([])[1].z[0][0],.75);
    assert.notEqual(el('path').getAttribute('d'),path);
    assert.equal(el('z').valueAsNumber,.75);
    assert.equal(updates,4);
    const saved = ui.snapshot();
    surface=false;
    assert.deepEqual(ui.traces([fn]),[]);
    ui.restore(undefined); assert.deepEqual(ui.snapshot(),defaults);
    ui.restore(saved); assert.deepEqual(ui.snapshot(),{model:'sphere',slice:true,height:.75});
    ui.restore({model:'<script>',slice:1,height:NaN}); assert.deepEqual(ui.snapshot(),defaults);
    assert.equal(updates,4);
    window.close();
}
console.log('Math surfaces: presets, sections, bilingual DOM controls and restore passed.');
