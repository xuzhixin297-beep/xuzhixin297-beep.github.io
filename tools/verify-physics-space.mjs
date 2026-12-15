import assert from 'node:assert/strict';
import {camera, dt, maxBalls, orbit, readSpace, step} from '../src/lib/physics-space.js';
import {space} from '../src/scripts/physics-space.js';

assert.equal(typeof space,'function');
const close = (a,b,tol=1e-9) => assert.ok(Math.abs(a-b)<tol,`${a} ≠ ${b}`);
const cfg = orbit();
const copy = readSpace(JSON.parse(JSON.stringify(cfg)));
assert.deepEqual(copy,cfg);
copy.balls[0].x = 12;
assert.equal(cfg.balls[0].x,-2);
for (const value of [undefined,null,42,{},[],{...cfg,gravity:'1'}, {...cfg,G:NaN}, {...cfg,yaw:Infinity}, {...cfg,speed:0}, {...cfg,balls:[]}, {...cfg,balls:Array(1)}, {...cfg,balls:Array(maxBalls+1).fill(cfg.balls[0])}, ...[{mass:0},{x:101},{vy:undefined},{z:null}].map(p => ({...cfg,balls:[{...cfg.balls[0],...p}]}))]) {
    assert.equal(readSpace(value),null);
}
const free = {x:1,y:2,z:3,vx:4,vy:-5,vz:6,mass:1};
for (let i=0;i<2/dt;i++) step([free],{G:0,gravity:9.81});
close(free.x,9); close(free.y,-8); close(free.z,3+12-19.62); close(free.vz,6-19.62);
const pair = orbit().balls;
let deviation = 0;
for (let i=0;i<60/dt;i++) {
    step(pair,cfg);
    const {x,y,z} = pair[0];
    deviation = Math.max(deviation,Math.abs(Math.hypot(x,y,z)-2));
}
assert.ok(deviation<0.02);
const unequal = orbit().balls;
unequal[1].mass = 3;
for (let i=0;i<1/dt;i++) step(unequal,cfg);
for (const k of ['vx','vy','vz']) close(8*unequal[0][k]+3*unequal[1][k],5*cfg.balls[0][k]);
const overlap = [{...free},{...free}];
step(overlap,cfg);
assert.ok(Number.isFinite(overlap[0].vx));
const project = camera(cfg);
close(Math.hypot(...project(free)),Math.hypot(free.x,free.y,free.z));
assert.notDeepEqual(project(free),camera({...cfg,yaw:90})(free));
console.log(`3D config, ballistic motion, momentum, overlap, camera and 60 s orbit passed; max radial drift ${deviation.toFixed(6)} m`);
