import assert from 'node:assert/strict';
import { setupDrawing, drawingRows } from '../src/scripts/math-drawing.js';
import { resolveRows } from '../src/lib/math-symbols.js';

// Exercise the controller through its generated controls, using linear Plotly axes.
function element(namespaceURI) {
    return {
        namespaceURI, children:[], dataset:{}, style:{},
        append(...children) { this.children.push(...children); },
        replaceChildren() { this.children=[]; },
        setAttribute(key,value) { this[key]=value; },
        addEventListener(key,fn) { this[key]=fn; },
        focus() {}, getBoundingClientRect:()=>({left:50,top:20})
    };
}
globalThis.document = {createElement:element,createElementNS:element};
const graph = element(), lab = element();
const chart = {parentElement:graph, style:{},_fullLayout:{
    xaxis:{_offset:50,_length:400,d2p:x=>200+x*40,p2d:p=>(p-200)/40},
    yaxis:{_offset:20,_length:200,d2p:y=>100-y*40,p2d:p=>(100-p)/40}
}};
const row = text=>({kind:'function',text,visible:true});
const rows = ['A=(a,0)','B=(3,0)','M=midpoint(A,B)','C=3'].map(row);
rows[1].visible=false;
const state = {rows,resolved:resolveRows(rows,1),limit:32,surface:false};
const batches = [];
const refresh = setupDrawing({lab,chart,t:(en,zh)=>zh,current:()=>state,append(texts){
    batches.push(texts);
    rows.push(...texts.map(row));
    state.resolved=resolveRows(rows,1);
    assert.ok(state.resolved.every(row=>!row.error));
    refresh();
}});
const [layer,controls,hint] = graph.children;
const select = key=>controls.children.find(el=>el.dataset.draw===key || el.id===`drawing-${key}`).onclick();
const event = (x,y)=>({clientX:x+50,clientY:y+20,pointerType:'touch',isPrimary:true});
const tap = (x,y)=>layer.onclick(event(x,y));
assert.ok(layer.hidden);
select('segment');
assert.equal(layer.style.left,'50px');
tap(248,100); tap(293,100);
assert.deepEqual(batches,[['segment(A,M)']]);
assert.ok(layer.hidden);
select('circle'); tap(240,100); tap(240,100);
assert.match(hint.textContent,/已选/);
layer.onpointermove(event(320,100));
assert.equal(batches.length,1);
tap(320,100); // hidden B must not snap
assert.deepEqual(batches.at(-1),['D=(3, 0)','circle(A,D)']);
select('line'); tap(80,60); tap(120,140);
assert.deepEqual(batches.at(-1),['E=(-3, 1)','F=(-2, -1)','line(E,F)']);
select('polygon'); tap(80,60); tap(120,140); tap(200,60); tap(80,60);
assert.deepEqual(batches.at(-1),['G=(0, 1)','segment(E,F)','segment(F,G)','segment(G,E)']);
select('polygon'); tap(80,60); tap(120,140); tap(200,60); select('finish');
assert.deepEqual(batches.at(-1),['segment(E,F)','segment(F,G)','segment(G,E)']);
select('point'); layer.onkeydown({key:'Enter',preventDefault(){}});
assert.deepEqual(batches.at(-1),['H=(0, 0)']);
select('line'); tap(240,100); select('cancel');
assert.ok(layer.hidden);
select('circle'); tap(80,60); lab.keydown({key:'Escape',preventDefault(){},stopPropagation(){}});
assert.ok(layer.hidden);
state.limit=rows.length+2;
select('segment'); tap(40,40); tap(40,160);
assert.match(hint.textContent,/3/);
assert.equal(batches.length,6);
state.surface=true; refresh();
assert.ok(controls.hidden && layer.hidden);
state.surface=false; refresh();
assert.ok(!controls.hidden && layer.hidden);
assert.deepEqual(drawingRows('point',[{x:1,y:1}],Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZP',name=>({name}))),['P1=(1, 1)']);
console.log('Math drawing: batches, snapping, previews, cancellation, keyboard, row limit and 3D switch passed');
