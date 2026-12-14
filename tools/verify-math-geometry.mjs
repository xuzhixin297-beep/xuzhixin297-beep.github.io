import assert from 'node:assert/strict';
import { construct } from '../src/lib/math-geometry.js';

const p = (x,y) => Object.freeze({type:'point',x,y});
const objects = {
    A:p(0,0), B:p(4,0), D:p(0,3), E:p(4,3), F:p(8,0), G:p(9,0), H:p(1,0),
    I:p(0,4), J:p(0,5), K:p(3,0), Bad:p(NaN,1)
};
const run = text => construct(text, name => objects[name], 6, '#123456');
function check(result,x,y) {
    assert.equal(result.type,'point');
    assert.ok(Math.hypot(result.x-x,result.y-y) < 1e-10, JSON.stringify(result));
    assert.deepEqual(result.trace.x,[result.x]);
    assert.deepEqual(result.trace.y,[result.y]);
    assert.equal(result.trace.marker.color,'#123456');
}

objects.M = run(' midpoint ( A， B ) ');
check(objects.M,2,0);
check(run('midpoint(A,A)'),0,0);
assert.deepEqual(run('distance(D,B)'), {type:'scalar',value:5});
assert.equal(run('distance(A,A)').value,0);
objects.S = run('segment(D,B)');
assert.equal(objects.S.type,'segment');
assert.deepEqual(objects.S.trace.x,[0,4]);
assert.deepEqual(objects.S.trace.y,[3,0]);
objects.L = run('line(A,B)');
objects.V = run('perp(M,L)');
objects.T = run('line(A,E)');
objects.U = run('perp(B,T)');
assert.deepEqual(objects.V.trace.x,[2,2]);
assert.deepEqual(objects.V.trace.y,[-6,6]);
check(run('intersect(L,V)'),2,0);
check(run('intersect(T,U)'),2.56,1.92);
objects.C = run('circle(A,B)');
assert.equal(objects.C.radius,4);
assert.equal(objects.C.trace.x[0],objects.C.trace.x.at(-1));
assert.equal(objects.C.trace.y[0],objects.C.trace.y.at(-1));
for (const obj of [objects.C,objects.S,objects.L,objects.V]) {
    assert.equal(obj.trace.type,'scatter');
    assert.equal(obj.trace.mode,'lines');
    assert.equal(obj.trace.line.color,'#123456');
    assert.ok([...obj.trace.x,...obj.trace.y].every(Number.isFinite));
}
check(run('intersect(L,C)'),-4,0);
check(run('intersect(C,L,2)'),4,0);
check(run('intersect(V,C,1)'),2,-Math.sqrt(12));
check(run('intersect(V,C,2)'),2,Math.sqrt(12));
objects.W = run('line(B,E)');
check(run('intersect(W,C)'),4,0);
objects.Q = run('circle(B,E)');
check(run('intersect(C,Q)'),23/8,Math.sqrt(16-(23/8)**2));
check(run('intersect(Q,C,2)'),23/8,Math.sqrt(16-(23/8)**2));
objects.R = run('circle(F,B)');
objects.N = run('circle(K,B)');
check(run('intersect(C,R)'),4,0);
check(run('intersect(C,N)'),4,0);
objects.Outer = run('circle(G,F)');
objects.Inner = run('circle(H,A)');
objects.Concentric = run('circle(A,D)');
objects.Parallel = run('line(D,E)');
objects.Far = run('perp(G,L)');
for (const text of ['line(A,A)','segment(A,A)','circle(A,A)','perp(A,C)','distance(L,A)',
    'line(A,Missing)','line(Bad,B)','intersect(L,A)','intersect(L,L)','intersect(L,Parallel)',
    'intersect(L,V,2)','intersect(W,C,2)','intersect(C,R,2)','intersect(C,C)','intersect(C,Concentric)',
    'intersect(C,Inner)','intersect(C,Outer)','intersect(Far,C)','intersect(C,L,0)','intersect(C,L,3)',
    'line(A,B,1)','line(A)','unknown(A,B)','circle(A,B);','distance(A,midpoint(A,B))']) {
    assert.throws(() => run(text), /^(Error: )(domain|reference|syntax)$/, text);
}
// Rotate and translate a 3-4-5 triangle; neither intersection depends on the trace range.
for (let i = 0; i < 32; i++) {
    const c = Math.cos(i), s = Math.sin(i);
    const at = (x,y) => p(20+x*c-y*s, -30+x*s+y*c);
    const scene = {A:at(0,0), B:at(5,0), P:at(3.2,2.4), D:at(3.2,-2.4)};
    const make = text => construct(text, name => scene[name], 6, '#123456');
    scene.C = make('circle(A,P)');
    scene.Q = make('circle(B,P)');
    scene.L = make('line(D,P)');
    check(make('intersect(C,Q)'),scene.P.x,scene.P.y);
    check(make('intersect(C,Q,2)'),scene.D.x,scene.D.y);
    check(make('intersect(L,C)'),scene.D.x,scene.D.y);
    check(make('intersect(L,Q,2)'),scene.P.x,scene.P.y);
}
objects.B = p(0,8);
check(run('midpoint(A,B)'),0,4);
check(objects.M,2,0);
assert.throws(() => construct('line(A,B)', () => { throw Error('cycle'); }), /cycle/);
console.log('math-geometry: OK');
