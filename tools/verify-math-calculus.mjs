import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';
import { calculusState, riemann, secant, taylor, evaluateTaylor } from '../src/lib/math-calculus.js';

const close=(v,w,eps=1e-7)=>assert.ok(Number.isFinite(v) && Math.abs(v-w)<eps,`${v} ≠ ${w}`);
const square=x=>x*x;
const data=riemann(square,0,2,2,'trapezoid');
assert.deepEqual(data.sums,{left:1,right:5,midpoint:2.5,trapezoid:3});
assert.deepEqual(data.y.slice(6),[0,1,4,0,0,null]);
close(data.reference,8/3);
close(riemann(square,2,0,2,'left').sums.left,-5);
assert.equal(riemann(x=>1/x,-1,1,5,'left'),null);
assert.equal(riemann(square,0,1,Infinity,'right'),null);
close(secant(square,2,-.25).quotient,3.75);
close(secant(square,2,0).tangent,4);
assert.equal(secant(square,2,0).quotient,null);
assert.equal(secant(Math.abs,0,1).tangent,null);
assert.equal(taylor(Math.abs,0,2),null);
assert.equal(taylor(Math.log,-1,3),null);
assert.deepEqual(taylor(square,2,0),[4]);
close(evaluateTaylor(taylor(square,2,2),-3),1);
close(evaluateTaylor(taylor(Math.sin,0,5),1),1-1/6+1/120);
close(taylor(Math.exp,1,6)[6],Math.E/720);
assert.deepEqual(calculusState({mode:'constructor',method:'bad',row:-1,n:128.1,from:'1',to:null,center:Infinity,h:99,order:999}),calculusState());

// The host bundler owns CSS; exercise the actual DOM module without a build.
const hooks=registerHooks({load(url,ctx,next){
    return url.endsWith('/math-calculus.css')?{format:'module',shortCircuit:true,source:''}:next(url,ctx);
}});
const {setupCalculus}=await import('../src/scripts/math-calculus.js');
hooks.deregister();
for (const zh of [false,true]) {
    const dom=new JSDOM('<main><details id="calculus-lab"><summary>Lab</summary></details></main>');
    globalThis.document=dom.window.document;
    const lab=document.querySelector('main');
    const rows=[{text:'x^2'},{text:'<b>sin(x)</b>'}];
    const resolved=[square,Math.sin].map(explicit=>({visible:true,relation:{explicit}}));
    const view={rows,resolved,r:5,surface:false};
    let updates=0, traces;
    const calc=setupCalculus({lab,t:(en,cn)=>zh?cn:en,current:()=>view,update(){updates++;traces=calc.traces();}});
    const el=key=>lab.querySelector('#calc-'+key);
    function set(key,value) {
        const field=el(key); field.value=value;
        field.dispatchEvent(new dom.window.Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}));
    }
    assert.deepEqual(calc.traces(),[]);
    set('mode','riemann'); set('n',2); set('method','trapezoid');
    assert.equal(traces[0].x.length,12);
    assert.ok(el('result').textContent.includes(zh?'参考积分':'Reference'));
    assert.equal(el('row').querySelector('b'),null);
    set('from',''); assert.deepEqual(traces,[]); set('from',0);
    set('mode','secant'); set('center',2); set('h',-.25);
    assert.equal(traces.length,3); assert.ok(el('result').textContent.includes('3.75'));
    set('h',0); assert.equal(traces.length,2);
    set('mode','taylor'); set('row',2); set('order',5);
    close(traces[0].y[100],Math.sin(2));
    set('center',0); set('order',3);
    assert.ok(el('result').textContent.endsWith('≈ u − 0.1666667u^3'));
    resolved[1].relation.explicit=x=>1e-20*Math.sin(x);
    calc.traces(); assert.ok(el('result').textContent.includes('1e-20u'));
    const saved=calc.snapshot(), count=updates;
    calc.restore(); assert.deepEqual(calc.snapshot(),calculusState());
    calc.restore(saved); calc.traces(); assert.deepEqual(calc.snapshot(),saved);
    resolved.forEach(row=>row.visible=false); assert.deepEqual(calc.traces(),[]);
    resolved[0].visible=true; assert.equal(calc.traces().length,2);
    view.surface=true; assert.deepEqual(calc.traces(),[]);
    calc.restore({mode:[],row:NaN,order:1e99}); assert.deepEqual(calc.snapshot(),calculusState());
    assert.equal(updates,count);
    dom.window.close(); delete globalThis.document;
}
console.log('Math calculus: numerical checks and EN/ZH DOM interactions passed.');
