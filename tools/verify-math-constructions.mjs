import assert from 'node:assert/strict';
import { resolveRows } from '../src/lib/math-symbols.js';
import { setupDrawing } from '../src/scripts/math-drawing.js';

const row = text=>({text,kind:'function',visible:true,color:'#123456'});
const near = (x,y)=>assert.ok(Math.abs(x-y)<1e-9,`${x} != ${y}`);
const base = ['A=(0,0)','B=(4,0)','C=(0,3)','D=(4,3)','L=line(A,B)','V=line(A,C)','K=circle(A,B)'];
const run = (...texts)=>resolveRows([...base,...texts].map(row)).slice(base.length);
for (const [expr,expected] of Object.entries({
    'angle(B,A,C)':90,'angle(L,V)':90,'angle(L,L)':0,'angle(B,C,A)':53.13010235415598,
    'distance(C,L)':3,'distance(C,B)':5,'slope(L)':0,'slope(B,C)':-.75,
    'area(A,B,C)':6,'area(A,C,D,B)':12,'perimeter(A,B,C)':12,'perimeter(A,B,D,C)':14,
    'radius(K)':4,'circumference(K)':8*Math.PI,'area(K)':16*Math.PI
})) {
    const [m] = run(expr);
    assert.equal(m.error,undefined,expr);
    assert.equal(m.kind,'scalar');
    assert.equal(m.measurement.op,expr.split('(')[0]);
    near(m.value,expected);
}
const scene=run('N=perpbisector(A,B)','P=intersect(L,N)','J=bisector(B,A,C)','slope(J)',
    'I=incircle(A,B,C)','O=circumcircle(A,B,C)','R=reflect(B,C)','F=foot(D,V)',
    'S=reflect(D,V)','T=tangent(B,K)','angle(T,L)','U=tangent(D,K,1)','W=tangent(D,K,2)',
    'distance(A,U)','distance(A,W)','X=intersect(U,K)','distance(D,X)','Q=parallel(D,L)','distance(A,Q)');
for (const r of scene) assert.equal(r.error,undefined,r.text);
assert.deepEqual(scene[1].point,{x:2,y:0});
near(scene[3].value,1);
for (const [i,x,y,r] of [[4,1,1,1],[5,2,1.5,2.5]]) {
    near(scene[i].shape.x,x); near(scene[i].shape.y,y); near(scene[i].shape.radius,r);
}
assert.deepEqual(scene[6].point,{x:-4,y:6});
assert.deepEqual(scene[7].point,{x:0,y:3});
assert.deepEqual(scene[8].point,{x:-4,y:3});
for (const [i,value] of [[10,90],[13,4],[14,4],[16,3],[18,3]]) near(scene[i].value,value);
assert.notDeepEqual(scene[11].trace.x,scene[12].trace.x);
for (const expr of ['slope(V)','angle(A,A,C)','angle(A,L)','angle(L,K)','area(A,B)','area(A,D,B,C)',
    'area(A,A,C)','perimeter(A,B,B)','incircle(A,B,A)','circumcircle(A,B,A)','tangent(A,K)',
    'tangent(C,K)','tangent(B,K,2)','tangent(D,K,3)','tangent(K,B)','distance(K,L)','radius(L)',
    'angle(A,midpoint(A,B),B)','bisector(A,B,C,1)','radius(K);','slope(missing)']) {
    assert.ok(run(expr)[0].error,expr);
}
for (const a of [1,2,4,-2]) {
    const rows=resolveRows(['q=d*2','d=area(A,B,C)','C=(0,a)','B=(4,0)','A=(0,0)','I=incircle(A,B,C)','r=radius(I)'].map(row),a);
    near(rows[0].value,4*Math.abs(a));
    near(rows[6].value,(4+Math.abs(a)-Math.hypot(4,a))/2);
}
assert.ok(run('I=incircle(A,B,P)','P=(0,h)','h=radius(I)').every(r=>r.error==='cycle'));

// Exercise pointer picking and annotation reprojection through setupDrawing.
function element(namespaceURI) {
    return {namespaceURI,children:[],dataset:{},style:{},focus(){},
        append(...nodes){this.children.push(...nodes);},replaceChildren(){this.children=[];},
        setAttribute(k,v){this[k]=v;},addEventListener(k,v){this[k]=v;},getBoundingClientRect:()=>({left:0,top:0})};
}
globalThis.document={createElement:element,createElementNS:element};
const graph=element(),lab=element(),events={};
const chart={parentElement:graph,style:{},on(k,v){events[k]=v;},_fullLayout:{
    xaxis:{_offset:0,_length:400,d2p:x=>200+x*40,p2d:p=>(p-200)/40},
    yaxis:{_offset:0,_length:400,d2p:y=>200-y*40,p2d:p=>(200-p)/40}
}};
const rows=[...base.slice(0,4),'line(A,B)','circle(A,B)'].map(row);
const state={rows,resolved:resolveRows(rows),limit:32};
const refresh=setupDrawing({lab,chart,t:en=>en,current:()=>state,append(texts,names){
    for (const {index,name} of names) rows[index].text=name+'='+rows[index].text;
    rows.push(...texts.map(row)); state.resolved=resolveRows(rows);
    for (const r of state.resolved) assert.equal(r.error,undefined,r.text);
}});
const [layer,controls,hint,labels]=graph.children;
const menu=controls.children.find(c=>c.id==='drawing-advanced');
const choose=key=>{menu.value=key;menu.onchange();};
const tap=(x,y)=>layer.onclick({clientX:200+x*40,clientY:200-y*40,pointerType:'touch'});
choose('pointline');tap(0,3);tap(-2,3);
assert.match(hint.textContent,/line/);assert.equal(rows.length,6);
tap(2,0);assert.equal(rows[4].text,'E=line(A,B)');assert.equal(rows.at(-1).text,'distance(C,E)');
assert.equal(labels.children.at(-1).textContent,'Distance = 3');
choose('radius');tap(-4,0);assert.equal(rows.at(-1).text,'radius(F)');
choose('angle');tap(4,0);tap(0,0);tap(0,3);assert.equal(labels.children.at(-1).textContent,'∠ = 90°');
choose('area');tap(0,0);tap(4,0);tap(0,3);tap(0,0);assert.equal(rows.at(-1).text,'area(A,B,C)');
const old=labels.children.at(-1).style.left;
chart._fullLayout.xaxis.d2p=x=>220+x*40;events.plotly_relayout();
assert.notEqual(labels.children.at(-1).style.left,old);
choose('intersect');lab.keydown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.ok(layer.hidden);
state.surface=true;refresh();assert.equal(labels.children.length,0);
console.log('Math constructions: measures, branches, degeneracies, dependencies, picking and live labels passed');
