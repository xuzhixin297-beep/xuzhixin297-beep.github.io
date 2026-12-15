import assert from 'node:assert/strict';
import {ball,simulation,forcesOn,dt} from '../src/lib/physics-scene.js';
import {columns,sample,parseRecord,csv} from '../src/lib/physics-record.js';
import {crossingTime} from '../src/scripts/physics-instruments.js';
const a=ball(6,4),b=ball(8,7);
a.anchor={ax:3,ay:4,rest:2,stiffness:9};
const world=simulation({balls:[a,b],g:0,e:1});
assert.equal(forcesOn(world.bodies[0],0).Σ[0],-9);
const rows=[];
for(let i=0;i<4800;i++){
    const row=sample(i*dt,world.bodies,0);
    assert(Math.abs(row[8]-4.5)<.00005);
    assert(Math.abs(row[1]-5-Math.cos(3*i*dt))<.00006);
    if(i%24===0)rows.push(row);
    world.step();
}
const labels=columns(2,true);assert.equal(labels.length,23);
assert.equal(parseRecord(csv({labels,rows})).rows.length,200);
assert.equal(crossingTime(3,1,2,12),11.5*dt);
assert.equal(crossingTime(1,2,2,12),12*dt);
assert.equal(crossingTime(2,3,2,13),undefined);
console.log('PASS: anchored spring force, phase and energy over 10 s, mixed CSV, gate crossings');
