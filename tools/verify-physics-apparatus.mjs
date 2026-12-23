import assert from 'node:assert/strict';
import {insertKit,components} from '../src/lib/physics-apparatus.js';
import {preset,simulation,ball} from '../src/lib/physics-scene.js';
import {validDesign} from '../src/lib/physics-design.js';
for(const key of ['pin','pendulum','bridge','triangle','oscillator','launch']){
    const config=preset('free');config.balls.push(ball(5,4));
    const index=insertKit(config,key);
    assert(index>0,key);
    assert.deepEqual(config.balls[0],ball(5,4));
    assert(validDesign(JSON.parse(JSON.stringify({version:1,scene:'free',config}))));
    for(const link of config.links??[])assert(link.a>0&&link.b>0);
    const world=simulation(config);
    for(let i=0;i<960;i++)world.step();
    for(const b of world.bodies)assert([b.x,b.y,b.vx,b.vy].every(Number.isFinite));
}
const config=preset('free');insertKit(config,'bridge');insertKit(config,'triangle');
const before=structuredClone(config);assert.equal(insertKit(config,'pin'),'capacity');assert.deepEqual(config,before);
assert.deepEqual(components(10,90),[0,10]);assert.deepEqual(components(5,-30),[4.33012702,-2.5]);
console.log('PASS assemblies, link offsets, snapshot, simulation, capacity and angles');
