import assert from 'node:assert/strict';
import { rigidWorld, validRigid } from '../src/lib/rigid-engine.js';

const body = (patch={}) => ({
    shape:'disk', x:4, y:4, vx:0, vy:0, angle:0, omega:0, mass:2, r:.5, h:1.5,
    friction:0, bounce:0, fixed:false, fx:0, fy:0, px:0, py:0, ...patch,
});
const joint = (kind,patch={}) => ({kind,a:0,b:kind==='pin'?0:1,x:5,y:4,...patch});
const scene = (items=[{}],joints=[],patch={}) => ({
    balls:[], gravity:0, drag:0, walls:false, bodies:items.map(body), joints, ...patch,
});
const near = (actual,expected,tolerance=1e-8) => assert.ok(Math.abs(actual-expected)<=tolerance,
    `${actual} differs from ${expected} by more than ${tolerance}`);
function run(c,count) {
    const world = rigidWorld(c);
    for (let i=0;i<count;i++) world.step();
    const state = world.read();
    assert.ok(state.every(s=>Object.values(s).every(Number.isFinite)));
    return state;
}

assert.equal(validRigid(scene(Array(20).fill({}),Array(24).fill(joint('pin')))),true);
for (const invalid of [null,{},scene([]),scene(Array(21).fill({})),scene([{}],Array(25).fill(joint('pin'))),
    ...[{balls:[1]},{walls:1},{drag:-1},{gravity:31},{bodies:Array(1)},{joints:Array(1)},{extra:0}].map(p=>scene([],[],{bodies:[body()],...p})),
    ...[{shape:'ring'},{fixed:1},{x:13},{y:-1},{vx:NaN},{vy:21},{angle:7},{omega:31},{mass:0},
        {r:.14},{h:4.1},{friction:-1},{bounce:1.1},{fx:Infinity},{fy:-101},{px:3},{py:'0'},{extra:1}].map(p=>scene([p])),
    ...[joint('rod'),joint('hinge',{b:0}),joint('pin',{b:1}),joint('pulley'),joint('hinge',{b:2}),
        joint('pin',{x:13}),joint('rod',{a:.5}),joint('bad')].map(j=>scene([{},{}],[j])),
    scene([{},{x:4.01}],[joint('rod')]),scene([{},{x:6,y:6}],[joint('pulley',{y:5})]),
    scene([{},{x:6}],[joint('pulley',{y:4.05})]),
]) {
    assert.equal(validRigid(invalid),false);
    assert.throws(()=>rigidWorld(invalid),TypeError);
}

const shapes = ['disk','box','triangle','hexagon'];
const props = run(scene(shapes.map((shape,i)=>({shape,x:2+i*2}))),0);
[.25,2*(1+1.5**2)/12,.125,5/24].forEach((I,i)=>{
    near(props[i].inertia,I);
    near(props[i].mass,2);
});
const flight = rigidWorld(scene([{vx:3,omega:2}],[],{gravity:9.8}));
flight.read()[0].x = 900;
flight.step();
near(flight.read()[0].x,4+3/120);
near(flight.read()[0].vy,-9.8/120);
near(flight.read()[0].angle,2/120);
const [damped] = run(scene([{vx:2,omega:-4}],[],{drag:2}),120);
near(damped.vx,2/(1+2/120)**120);
near(damped.omega,-2*damped.vx);

// World +x force at a local +x lever rotated into world +y: clockwise torque.
const [spin] = run(scene([{fx:6,px:.5,angle:Math.PI/2}]),1);
near(spin.vx,3/120);
near(spin.vy,0);
near(spin.omega,-3/.25/120);
const [turn] = run(scene([{fx:6,px:.5,angle:Math.PI/2}]),60);
near(turn.vx,1.5);
near(turn.vy,0);
assert.ok(turn.omega<0 && turn.omega>-6);

const [left,right] = run(scene([{vx:3,bounce:1},{x:6,vx:-1,bounce:1}]),60);
near(left.vx,-1);
near(right.vx,3);
const [moving,block] = run(scene([{vx:4,bounce:1},{shape:'box',x:6,fixed:true,vx:2,omega:3}]),60);
near(moving.vx,-4);
near(block.x,6);
near(block.vx,0);
near(block.omega,0);
near(block.inertia,props[1].inertia);
for (const [vx,vy] of [[10,0],[-10,0],[0,10],[0,-10]]) {
    const [reflected] = run(scene([{x:6,vx,vy,bounce:1}],[],{walls:true}),72);
    near(reflected.vx,-vx);
    near(reflected.vy,-vy);
}
const [rolling] = run(scene([{vx:3,friction:.8,y:.5}],[],{walls:true,gravity:9.8}),120);
near(rolling.vx,2,.02);
near(rolling.vx+.5*rolling.omega,0,.025);

const [pinned] = run(scene([{}],[joint('pin')],{gravity:9.8}),120);
near(Math.hypot(pinned.x-5,pinned.y-4),1,1e-4);
assert.ok(pinned.x>5);
const [a,b] = run(scene([{vy:-1},{x:6,vy:1}],[joint('hinge')]),120);
near(a.x+Math.cos(a.angle),b.x-Math.cos(b.angle),1e-4);
near(a.y+Math.sin(a.angle),b.y-Math.sin(b.angle),1e-4);
assert.ok(a.y<3.5);
const [u,v] = run(scene([{vy:-2},{x:6,vy:2}],[joint('rod')]),240);
near(Math.hypot(u.x-v.x,u.y-v.y),2,1e-5);
near(u.omega,0);
const [light,heavy] = run(scene([{mass:1},{mass:3,x:7}],[joint('pulley',{y:7})],{gravity:9.8}),60);
near(light.vy,2.45);
near(heavy.vy,-2.45);
near(light.y+heavy.y,8);
const anchored=[{fixed:true},{x:7}];
const spring=damping=>scene(anchored,[joint('spring',{length:2,hz:1,damping})]);
near(run(spring(0),60)[1].x,5.08,.03);
assert.ok(Math.abs(run(spring(.4),60)[1].x-6)<.4);
assert(!validRigid(spring(-.1)));
const tether=scene([{fixed:true},{x:6,vx:2}],[joint('rope',{length:3})]);
near(run(tether,30)[1].vx,2);
near(run(tether,120)[1].x,7,.01);
assert(!validRigid(scene(anchored,[joint('rope',{length:0})])));
console.log('PASS spring response, damping, slack and taut rope');
console.log('Rigid engine OK: validation, mass/inertia, flight, damping, torque, impacts, walls, rolling, pin, hinge, rod, pulley');
