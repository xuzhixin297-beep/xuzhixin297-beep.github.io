import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';
import { probeAt, features } from '../src/lib/math-probe.js';
import { resolveRows } from '../src/lib/math-symbols.js';
import { drawingRows } from '../src/scripts/math-drawing.js';

const near=(a,b,epsilon=1e-6)=>assert.ok(Number.isFinite(a) && Math.abs(a-b)<epsilon,`${a} ≉ ${b}`);
const has=(points,kind,x)=>assert.ok(points.some(p=>p.kind===kind && Math.abs(p.x-x)<1e-6),`${kind} @ ${x}`);
const row=text=>({text,visible:true,kind:'function'});

test('resolved functions use a, b, dependencies; pin creates a distinct static point',()=>{
    const rows=resolveRows(['A=(0,0)','f(x)=a*x^2+b','g(x)=f(x)+2'].map(row),2,3);
    const p=probeAt(rows[2].relation.explicit,1);
    near(p.y,7); near(p.d1,4); near(p.d2,4);
    assert.deepEqual(drawingRows('point',[p],rows),['B=(1, 7)']);
});
test('curvature, center and signed integral',()=>{
    const p=probeAt(x=>x*x,0,1);
    near(p.d1,0); near(p.d2,2); near(p.curvature,2); near(p.circle.cx,0); near(p.circle.cy,.5); near(p.circle.radius,.5);
    near(p.area.value,-1/3);
    near(probeAt(x=>-x*x,0).circle.cy,-.5);
    assert.equal(probeAt(x=>3*x+1,2).circle,null);
});
test('non-smooth values and divergent integrals are unavailable',()=>{
    assert.equal(probeAt(Math.abs,0).d1,null);
    assert.equal(probeAt(x=>x*Math.abs(x),0).d2,null);
    assert.equal(probeAt(x=>1/x,1,-1).area,null);
    assert.equal(probeAt(Math.sqrt,-1).circle,null);
});
test('cubic has three zeros, two extrema and an inflection; viewport is bounded',()=>{
    const f=x=>x**3-3*x, points=features(f,-5,5);
    for (const x of [-Math.sqrt(3),0,Math.sqrt(3)]) has(points,'zero',x);
    has(points,'min',1); has(points,'max',-1); has(points,'inflection',0);
    const subset=features(f,0.5,1.3);
    has(subset,'min',1); assert.ok(!subset.some(p=>p.kind==='zero'));
    assert.deepEqual(features(f,1,1),[]);
});
test('tangent intersections, no isolated hits on coincident curves',()=>{
    const f=x=>(x-.235)**2;
    const points=features(f,-1,2,[{id:2,fn:()=>0},{id:3,fn:f}]);
    has(points,'zero',.235); has(points,'cross',.235);
    assert.deepEqual(points.filter(p=>p.kind==='cross').map(p=>p.id),[2]);
});
test('jump, domain edge, simple and double poles are not spurious extrema',()=>{
    const points=features(x=>x<.13?-1:1,-5,5);
    has(points,'gap',.13); assert.ok(!points.some(p=>p.kind==='zero'));
    has(features(Math.sqrt,-5,5),'gap',0);
    for (const f of [x=>1/(x-.3),x=>1/(x-.3)**2]) {
        const poles=features(f,-5,5);
        has(poles,'pole',.3); assert.ok(!poles.some(p=>['min','max','zero'].includes(p.kind)));
    }
});
test('horizontal and oblique tail candidates, no exact line or constant flood',()=>{
    for (const m of [0,1]) {
        const tails=features(x=>m*x+1/x,-5,5).filter(p=>p.kind==='tail');
        assert.equal(tails.length,2);
        for (const p of tails) { near(p.m,m); near(p.b,0,.002); }
    }
    assert.deepEqual(features(()=>0,-5,5),[]);
    assert.deepEqual(features(x=>x+1,1,5),[]);
    has(features(x=>x+1,-2,2),'intercept',0);
    assert.ok(features(x=>Math.sin(200*x),-5,5).length<=160);
});

test('probe controls: row visibility, slide, overlays, pin, no data, reset and 3D',async t=>{
    const hooks=registerHooks({load(url,ctx,next){
        return url.endsWith('/math-probe.css') ? {format:'module',source:'',shortCircuit:true} : next(url,ctx);
    }});
    t.after(()=>hooks.deregister());
    const {setupProbe}=await import('../src/scripts/math-probe.js');
    const {window}=new JSDOM('<main><div id="chart"></div><div id="explore-tools"></div></main>');
    globalThis.document=window.document; globalThis.Option=window.Option;
    t.after(()=>{window.close(); delete globalThis.document; delete globalThis.Option;});
    const $=s=>document.querySelector(s), lab=$('main'), chart=$('#chart');
    const axis={range:[-5,5],_offset:10,_length:500,d2p:v=>250+50*v,p2d:v=>(v-250)/50};
    chart._fullLayout={xaxis:axis,yaxis:axis};
    const rows=[row('x'),{...row('sin(x)'),visible:false},row('x^2')];
    const state={rows,resolved:resolveRows(rows),r:5};
    let batch;
    const refresh=setupProbe({lab,chart,t:(_,zh)=>zh,current:()=>state,append:texts=>batch=texts});
    refresh(); $('#function-probe').click();
    const panel=$('#probe-panel'), layer=$('#probe-layer'), picker=$('select');
    assert.equal(panel.hidden,false); assert.equal(picker.options.length,2);
    picker.value='3'; picker.onchange();
    const slider=$('input[type=range]'); slider.value=2; slider.oninput();
    assert.match($('.probe-result').textContent,/y ≈ 4/);
    for(const box of panel.querySelectorAll('input[type=checkbox]:not(:checked)')) box.click();
    for(const tag of ['ellipse','polygon','.normal','.tangent']) assert.ok(layer.querySelector(tag));
    const click=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label).click();
    click('固定为点'); assert.deepEqual(batch,['A=(2, 4)']);
    click('特征点'); assert.match($('.probe-list').textContent,/交点 #1/);
    layer.setPointerCapture=()=>{}; layer.getBoundingClientRect=()=>({left:10,width:500});
    layer.onpointerdown({isPrimary:true,button:0,pointerId:1,clientX:410});
    assert.match($('.probe-result').textContent,/y ≈ 9/);
    state.resolved=[]; refresh(); assert.equal(layer.hidden,true); assert.match(panel.textContent,/请先显示/);
    refresh.reset(); assert.equal(panel.hidden,true);
    state.surface=true; refresh(); assert.equal($('#function-probe').hidden,true);
});
