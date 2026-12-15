import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {JSDOM} from 'jsdom';
import {validLayer,translation,vertices,extendStroke,maxSamples,maxVertices,splitEdge} from '../src/lib/physics-layers.js';
import {validDesign,controls} from '../src/lib/physics-design.js';

const base={x:1,y:2,u:3,v:4,text:'label',color:'#AbC123',arrow:false};
for(const kind of ['segment','circle','box','triangle','arc'])assert.ok(validLayer({...base,kind,follow:0,locked:false,hidden:true,dash:true}));
assert.ok(validLayer({...base,formula:true,text:'a'.repeat(160)}));
for(const extra of [{follow:-1},{follow:1.2},{color:'red'},{formula:'yes'},{text:'x'.repeat(41)},
    {formula:true,text:'x'.repeat(161)},{group:' '},{group:'x'.repeat(25)},{x:Infinity},{u:-.1},{v:8.1},
    {kind:'arc',sweep:361},{kind:'arc',sweep:0},{sweep:12},{kind:'polygon',points:[]},{points:[]},
    {kind:'polygon',points:[[1,9]]},{kind:'freehand',points:[[1,2,3]]},{kind:'freehand',points:Array(255).fill([1,1])},
    {kind:'circle',arrow:true},{kind:'unknown'},{locked:0},{unknown:true}])assert.equal(validLayer({...base,...extra}),false,JSON.stringify(extra));
const poly={...base,kind:'polygon',points:[[10,5]],group:'one'},arrow={...base,arrow:true,group:'one'};
const drag=translation([poly,arrow],arrow,1,2);
drag(7,8);assert.deepEqual(vertices(poly),[[1,5],[3,7],[10,8]]);assert.deepEqual(vertices(arrow),[[1,5],[3,7]]);
drag(-2,-3);assert.deepEqual(vertices(poly),[[0,0],[2,2],[9,3]]);
arrow.locked=true;assert.equal(translation([poly,arrow],poly,1,2),null);
for(let i=0;i<50;i++)splitEdge(poly);
assert.equal(vertices(poly).length,maxVertices);assert.ok(validLayer(poly));
const long={...base,kind:'freehand',points:[]};
for(let i=0;i<1000;i++)extendStroke(long,i%10,i%8);
assert.ok(validLayer(long)&&vertices(long).length<=maxSamples);assert.deepEqual(long.points.at(-1),[9,7]);

// Use the real DOM handlers, KaTeX and design validator, skipping only the CSS loader.
const dom=new JSDOM(`<!doctype html><div class="view"><canvas></canvas></div>
<details id="illustrate" open><button id="new-label"></button><button id="new-arrow"></button>
<div id="shapes"><button data-kind="arc"></button></div><div id="annotations"></div></details>
<select id="reader-key"></select><button id="leave-preview" hidden></button>
${'fields scene reader-slider more-keys grid-lines forces vectors trails prompt-text reader-prompt preview-figure add-key'.split(' ').map(id=>`<div id="${id}"></div>`).join('')}`);
const {document,Option}=dom.window;Object.assign(globalThis,{document,Option});
const hook=registerHooks({load(url,context,next){return url.endsWith('.css')?{format:'module',source:'',shortCircuit:true}:next(url,context)}});
const {figureTools}=await import('../src/scripts/physics-figure.js');hook.deregister();
const get=id=>document.getElementById(id),q=selector=>document.querySelector(selector);
const c={g:9,e:.5,balls:[]},calls=[];
const ctx=new Proxy({getTransform:()=>({a:2,b:0,c:0,d:2,e:15,f:30}),measureText:()=>({width:20})},
    {get:(obj,key)=>obj[key]??((...args)=>calls.push([key,...args]))});
const draw=()=>tools.paint(ctx,[]);
const tools=figureTools({get,root:document.body,t:en=>en,state:()=>c,draw,remember(){},reset(){},preview(){}});
for(const id of ['grid-lines','forces','vectors','trails'])get(id).checked=true;
tools.panel();get('new-formula').click();
assert.ok(q('.formula-overlay .katex'));assert.equal(q('.formula-overlay>span').style.left,'21.5%');
const text=q('#annotations input');text.value=String.raw`\frac{1}{2}mv^2`;text.oninput();assert.ok(q('.formula-overlay .mfrac'));
text.value=String.raw`\href{https://example.org}{X}`;text.oninput();assert.equal(q('.formula-overlay a'),null);
text.value='<img src=x>';text.oninput();assert.equal(q('.formula-overlay img'),null);
get('new-arrow').click();get('reader-key').value='arrow:1';get('reader-key').onchange();
q('[data-kind=polygon]').click();const f=c.figure;
const order=q('.layer-order');order.value='2';order.onchange();assert.deepEqual(controls(f),['arrow:0']);
assert.ok(tools.start(6.5,3.5));tools.move(4,2);tools.end();assert.deepEqual(f.notes[1].points[0],[4,2]);
q('[data-kind=arc]').click();const sweep=q('.arc-sweep');sweep.value='-75.5';sweep.onchange();
assert.ok(calls.some(([key,,,r,a,b,ccw])=>key==='arc'&&ccw&&r>12&&Math.abs((b-a)*180/Math.PI+75.5)<1e-8));
q('[data-kind=freehand]').click();assert.ok(tools.start(1,1));tools.move(2,3);tools.move(3,2);tools.end();
assert.deepEqual(vertices(f.notes.at(-1)),[[1,1],[2,3],[3,2]]);assert.equal(tools.move(1,2),false);
const doc={version:1,scene:'free',config:c};assert.ok(validDesign(JSON.parse(JSON.stringify(doc))));
f.notes[0].follow=0;assert.equal(validDesign(doc),false);delete f.notes[0].follow;
f.notes[2].hidden=true;draw();assert.equal(q('.formula-overlay>span'),null);
dom.window.close();console.log('Physics layers: validation, legacy notes, grouped clipping, geometry, KaTeX, projection, drag, sliders and round trip passed.');
