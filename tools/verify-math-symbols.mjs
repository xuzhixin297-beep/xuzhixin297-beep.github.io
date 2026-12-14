import assert from 'node:assert/strict';
import { resolveRows } from '../src/lib/math-symbols.js';
import { geometry } from '../src/lib/math-objects.js';
import { sample } from '../src/lib/math-lab.js';

const row = text=>({kind:'function',text,color:'#1288aa',visible:true});
const solve = (...list)=>resolveRows(list.map(row),1,3,5);
const rows = ['k=2','f(x)=k*x','g(x)=f(x+1)','y=g(f(x))','x²+y²=4','y≤f(x)','(1,2)','x=2','y=x⁻²'].map(row);
rows[0].visible=false;
const copy=structuredClone(rows);
const out=resolveRows(rows,1,3,5);
assert.deepEqual(rows,copy);
assert.deepEqual(out.map(x=>x.kind),['scalar','function','function','function','implicit','inequality','point','implicit','function']);
assert.equal(out[0].value,2);
assert.equal(out[0].visible,false);
assert.equal(out[2].name,'g');
assert.equal(out[4].text,'x^2+y^2=4');
out.forEach(({error,kind,text},i)=>{
    assert.equal(error,undefined,text);
    if (kind==='function') assert.equal(sample(text,false,1,5,3,2).y[500],({1:4,2:6,3:10,8:.25})[i]);
    else if (kind!=='scalar') assert.ok(geometry(out,i,1,3,5).trace.x.length);
});

const objects=solve('A=(1,2)','B=(2,k)','L=line(A,B)','M=midpoint(A,B)','d=distance(A,B)','circle(A,B)','C=circle(A,B)','intersect(L,C)','P=intersect(L,C,2)','perp(M,L)','segment(P,M)','k=a+b-2','q=d+1');
objects.forEach(item=>assert.equal(item.error,undefined,item.text));
assert.equal(objects[0].text,'(1,2)');
assert.equal(objects[0].kind,'point');
assert.equal(objects[1].name,'B');
assert.equal(objects[2].trace.line.color,'#1288aa');
assert.deepEqual(objects[3].trace.x,[1.5]);
assert.equal(objects[4].value,1);
assert.equal(objects[12].value,2);
for (const i of [2,3,5,6,7,8,9,10]) {
    assert.equal(objects[i].kind,'construction');
    assert.ok(objects[i].trace.x.length);
}
assert.deepEqual(objects[10].trace.x,[2,1.5]);
assert.deepEqual(objects[7].trace.x,[0]);

const bad=solve('k=1','k=3','k*x','p=q','q=p','f(x)=f(x)','A=midpoint(A,B)','distance(A,U)','sqrt(=3','z=sqrt(-1)','x=','1<2<3','foo(x)','u=globalThis.process','h(x)=2','h(missing)','x²');
for (const [i,item] of bad.entries()) {
    if (i===14 || i===16) assert.ok(!item.error);
    else assert.ok(item.error,item.text);
}
const scopes=solve('t=2','P=(t,0)','cos(t),sin(t)','q=x^0','f(x)=2x','g(x)=f(x+1)');
assert.equal(scopes[1].kind,'point');
assert.equal(scopes[2].text,'cos(t),sin(t)');
assert.ok(scopes[3].error);
assert.equal(sample(scopes[5].text,false,1,5,0,2).y[500],6);
const deep=Array.from({length:20},(_,i)=>`p${i}=${i?'p'+(i-1):1}`);
assert.equal(solve(...deep).at(-1).error,'depth');
assert.equal(solve(...deep.reverse())[0].error,'depth');
assert.equal(solve('f(x)=x+x+x+x','f(f(f(f(x))))')[1].error,'length');
assert.equal(solve('x'.repeat(161))[0].error,'length');
console.log('Math symbols: detection, sampling, named dependencies, constructions, isolation and limits passed');
