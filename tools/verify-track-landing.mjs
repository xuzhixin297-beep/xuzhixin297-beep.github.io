import assert from 'node:assert/strict';
import {makeTrack} from '../src/lib/physics-tracks.js';

const base = {points:[[-1,1.25],[0,1.25]],mode:'contact',side:1,closed:false,
    g:10,mass:2,mu:0,start:1,speeds:[4]};
const flat = [[-10,0],[20,0]];
const near = (a,b,eps=1e-8) => assert.ok(Math.abs(a-b) < eps, `${a} != ${b}`);
function run(points,bounce,seconds,patch={},dt=0.1) {
    const track = makeTrack({...base,landing:{points,bounce},...patch});
    const p = track.spawn(), release = p.release;
    for (let i=0; i<Math.round(seconds/dt); i++) {
        track.step(p,dt);
        assert.ok(p.free && typeof p.grounded === 'boolean');
        assert.equal(p.release,release);
        for (const key of ['x','y','vx','vy','tx','ty','N','an','at','k']) assert.ok(Number.isFinite(p[key]),key);
        near(Math.hypot(p.tx,p.ty),1);
    }
    return p;
}
// Free flight and the legacy state are unchanged when terrain is omitted.
const old = makeTrack(base), original = old.spawn();
for (let i=0; i<10; i++) old.step(original,0.1);
near(original.y,-3.75); assert.ok(!('hits' in original));
const below = run([[-1,2],[5,2]],1,1);
near(below.y,original.y); assert.equal(below.hits,0); assert.equal(below.impact,null);
const attached = makeTrack({...base,start:0,landing:{points:flat,bounce:0}}).spawn();
assert.ok(!attached.free && !attached.grounded && !attached.hits);

for (const dt of [0.1,1/240,1/1000]) {
    const p = run(flat,0.5,0.6,{},dt);
    assert.equal(p.hits,1); assert.equal(p.grounded,false);
    near(p.impact.x,2); near(p.impact.y,0); near(p.impact.t,0.5);
    near(p.x,2.4); near(p.y,0.2); near(p.vx,4); near(p.vy,1.5); near(p.N,0);
    const slide = run(flat,0,2,{mu:0.5},dt);
    assert.ok(slide.grounded); assert.equal(slide.hits,1);
    near(slide.x,3.6); near(slide.vx,0); near(slide.N,20); near(slide.at,0);
}
const rest = run(flat,0.5,3);
assert.equal(rest.hits,8); near(rest.impact.t,1.4921875); assert.ok(rest.grounded);
const lip = run([[0,0],[2.5,0],[3,0],[6,-6]],0,1);
assert.ok(!lip.grounded); assert.equal(lip.hits,1);
near(lip.x,4); near(lip.y,-0.3125); near(lip.vy,-2.5); near(lip.N,0);
const left = run([[-3,0],[0,0]],0,1,{points:[[0,1.25],[1,1.25]],start:0,speeds:[-4]});
near(left.x,-4); near(left.y,-0.3125); assert.equal(left.hits,1);

// A narrow platform is entirely crossed inside one substep, at non-grid time.
const fast = run([[12.344,0],[12.346,0]],1,0.1,{points:[[-1,5*0.0012345**2],[0,5*0.0012345**2]],speeds:[10000]});
near(fast.impact.x,12.345); near(fast.impact.t,0.0012345); assert.equal(fast.hits,1);
// Below at both ends of a substep: ignore upward crossing, catch downward one.
const arc = run([[0,0],[1,0]],1,0.1,{points:[[-1,-1.0015],[0,-0.0015]],g:1000,speeds:[Math.sqrt(8)]});
near(arc.impact.t,0.099); near(arc.impact.x,0.198); assert.equal(arc.hits,49);
// Friction during sliding, not an impulse: the tangential velocity survives impact.
const elastic = run(flat,1,1.6,{mu:1});
near(elastic.vx,4); near(elastic.vy,4); near(elastic.impact.t,1.5); assert.equal(elastic.hits,2);
const ramp = [[-2,-3],[6,3]]; // y=0.75(x-2), impact velocity (4,-5)
const incline = run(ramp,0,0.6,{side:-1});
near(incline.tx,0.8); near(incline.ty,0.6); near(incline.N,16);
near(incline.at,-6); near(incline.vx,-0.32); near(incline.vy,-0.24);
near(incline.x,1.992); near(incline.y,-0.006);
const stuck = run(ramp,0,1,{mu:1});
near(stuck.at,0); near(stuck.vx,0); near(stuck.N,16);
const mirror = run([[0,0.25],[2,2.25]],1,0.5,{g:0});
near(mirror.impact.x,1); near(mirror.vx,0); near(mirror.vy,4); near(mirror.N,0);
const valley = run([[0,0],[3,-1],[10,4]],0,10);
near(valley.x,3); near(valley.y,-1); near(valley.N,20); near(valley.vx,0); assert.ok(valley.hits < 30);

for (const landing of [null,false,{},[],{points:flat}, ...[-1,1.1,NaN,Infinity,'0'].map(bounce=>({points:flat,bounce})),
    ...[null,[],[[0,0]],Array(33).fill([0,0]),[[2,0],[2,1]],[[1,0],[0,0]],[[0,0],[10001,0]],
        [[0,-10001],[1,0]],[[0,0],[1,Infinity]],[[0,NaN],[1,1]],[[0,0],[1]],[[0,0],null],[[0,0],[1,2,3]]]
        .map(points=>({points,bounce:0}))]) assert.throws(()=>makeTrack({...base,landing}),RangeError);
makeTrack({...base,landing:{points:Array.from({length:32},(_,i)=>[i-10000,10000]),bounce:1}});
console.log('Landing OK: continuous collisions, rebound, sliding, friction, lips, valley, zero gravity, validation');
