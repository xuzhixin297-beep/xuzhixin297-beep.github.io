import assert from 'node:assert/strict';
import { resolveRows } from '../src/lib/math-symbols.js';
import { solutions } from '../src/lib/math-solutions.js';
import { geometry } from '../src/lib/math-objects.js';
import { sample } from '../src/lib/math-lab.js';
const parse=(...texts)=>resolveRows(texts.map(text=>({kind:'function',text,visible:true,color:'#159c91'})),1,0,5);
function graph(...texts) {
    const rows=parse(...texts);
    return rows.map((row,i)=>{
        assert.equal(row.error,undefined,row.text);
        const data=row.kind==='function'?{points:sample(row.text,false,1,5)}:row.kind==='scalar'?{}:geometry(rows,i,1,0,5);
        return {...row,...data,id:i+1};
    });
}
const solve=(...texts)=>solutions(graph(...texts),5);
for (const s of ['xy=1','y=x+y²','sin(x)=y','2x+3y=6','sin(x)=cos(y)','x²+xy+y²=3','(x²+y²-1)³=x²y³','x=y²','y=sin(x){0≤x≤2π}']) assert.ok(graph(s)[0].trace.x.length,s);
const arc=graph('x²+y²=9{y≥0}')[0].trace;
assert.ok(arc.y.length && arc.y.every(y=>y===null || y>=0));
const cond=graph('x²<y<4{x>0}')[0].relation.accepts;
assert.ok(cond(1,2) && !cond(-1,2) && !cond(1,1) && !cond(1,4));
const [f,g]=graph('f(x)={x<0:-x,x≥0:x²}','g(x)=f(x-1)');
assert.equal(f.relation.explicit(-3),3);assert.equal(g.relation.explicit(3),4);
assert.deepEqual(solve('x²=4').map(p=>p.x),[-2,2]);
assert.equal(solve('y²=4').length,2);
assert.equal(solve('(x-0.123)²=0').length,1);
assert.equal(solve('1/(x-.11)=0').length,0);
assert.equal(solve('y=x{x>0}').length,0);
assert.equal(solve('y=x{x≥0}').length,1);
assert.equal(solve('y=x{x>0}','y=0').filter(p=>p.kind==='cross').length,0);
const pair=solve('k=5','x²+y²=k','y=a*x+1').filter(p=>p.kind==='cross');
assert.equal(pair.length,2);
assert.ok(pair.some(p=>Math.hypot(p.x-1,p.y-2)<1e-6));
assert.equal(solve('x²+y²=5','y=x+1','x=1').filter(p=>p.kind==='system').length,1);
assert.equal(solve('x²+y²=5{y>0}','y=x+1').filter(p=>p.kind==='cross').length,1);
for (const s of ['x==y','y=x{bad}','x<y<','f(x)={x<0:foo(x),x≥0:1}','y=x=2']) assert.ok(parse(s)[0].error,s);
console.log('Equations: free input, ranges, pieces, named parameters, roots and joint solutions OK');
