import assert from 'node:assert/strict';
import { planePoints } from '../src/lib/math-plane.js';

const endpoint = (kind,text) => {
    const {x,y} = planePoints(kind,text,3,4);
    return [x[1],y[1]];
};
assert.deepEqual(endpoint('vector','(a,b)'),[3,4]);
assert.deepEqual(endpoint('vector','(a+1),(b-1)'),[4,3]);
assert.deepEqual(endpoint('complex','(2+i)i'),[-1,2]);
assert.deepEqual(endpoint('complex','(a+b*i)/(1+i)'),[3.5,0.5]);
assert.deepEqual(endpoint('complex','cos(0)+sqrt(4)i'),[1,2]);
for (const [kind,text] of [['vector','(1,)'],['complex','1/0'],['complex','x+i'],['polar','bad(θ)']]) assert.throws(()=>endpoint(kind,text));
const spiral = planePoints('polar','a*θ+b',3,4);
assert.equal(spiral.x[0],4);
assert.ok(Math.abs(spiral.y[250]-(3*Math.PI/2+4))<1e-10);
assert.ok(Math.abs(spiral.x.at(-1)-(6*Math.PI+4))<1e-10);
assert.ok(planePoints('polar','1/(theta-pi)',1,0).x.includes(null));
console.log('Plane: vector pairs, complex arithmetic, polar interval, gaps and invalid input passed');
