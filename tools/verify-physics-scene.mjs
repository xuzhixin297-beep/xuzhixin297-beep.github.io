import assert from 'node:assert/strict';
import {preset,simulation,ball,fits,dt} from '../src/lib/physics-scene.js';
const near=(x,y,tol=1e-8)=>assert.ok(Math.abs(x-y)<tol,`${x} vs ${y}`);
function advance(scene,seconds){
    const world=simulation(scene);
    for(let k=0;k<Math.round(seconds/dt);k++)world.step();
    return world.bodies;
}
assert.equal(fits([ball(1,1),ball(1.4,1)]),false);
const fall=preset('fall');
for(const b of advance(fall,1)){near(b.y,6.3-9.81/2);near(b.vy,-9.81)}
for(const b of advance(fall,2)){near(b.y,.3);near(b.vy,0)}
near(fall.balls[0].y,6.3);
const collision=preset('collision');
const [a,b]=advance(collision,1.5);near(a.vx,-1);near(b.vx,3);
collision.e=.5;collision.balls[1].m=3;
const [u,v]=advance(collision,1.5);near(u.vx+3*v.vx,0);near(v.vx-u.vx,2);
const swing=preset('swing');swing.angle=1;swing.length=1;swing.g=3;
const [bob]=advance(swing,Math.PI/2*Math.sqrt(swing.length/swing.g));near(bob.x,5,.0001);near(Math.hypot(bob.x-5,bob.y-4),1);
console.log('PASS: non-overlap, free fall, floor, initial state, momentum, restitution, pendulum');
