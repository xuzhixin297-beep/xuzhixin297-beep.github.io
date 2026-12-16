import assert from 'node:assert/strict';
import {makeTrack} from '../src/lib/physics-tracks.js';

const base = {balls:[], x:'5*sin(u)',y:'5*(1-cos(u))',lo:0,hi:2*Math.PI,closed:true,
    points:[],mode:'contact',side:1,g:9.8,mass:1,mu:0,start:0.5,speeds:[6,7,8],law:'7*t'};
const track = patch => makeTrack({...base,...patch});
const near = (a,b,eps=1e-7) => assert.ok(Math.abs(a-b) < eps, `${a} != ${b}`);
function run(engine,v,n) {
    const p = engine.spawn(v);
    for (let i=0; i<n; i++) {
        engine.step(p,1/240);
        for (const k of ['x','y','vx','vy','N','at','an','k','tx','ty','t']) assert.ok(Number.isFinite(p[k]),k);
        assert.equal(typeof p.free,'boolean');
        near(Math.hypot(p.tx,p.ty),1);
    }
    return p;
}
const ring = track();
near(ring.at(0.5).k,0.2);
assert.equal(ring.spawn(6).free,true);
const fall = run(ring,6,240);
near(fall.x,-6); near(fall.y,5.1); near(fall.vy,-9.8); near(fall.N,0);
near(ring.spawn(7).N,0); near(ring.spawn(8).N,3);
for (const v of [7,8]) assert.equal(run(ring,v,1200).free,false);
const bottom = track({start:0});
const critical = Math.sqrt(5*base.g*5);
assert.equal(run(bottom,critical,1200).free,false);
assert.equal(run(bottom,critical-0.01,1200).free,true);
near(track({mode:'rail',mass:2}).spawn(6).N,-5.2);
near(track({side:-1}).spawn(6).N,2.6);
const curve = track({closed:false,x:'u',y:'u^2/2',lo:-2,hi:2,mode:'rail'});
near(curve.at(0.5).k,1); near(curve.at(0).k,1/5**1.5);
const climb = run(curve,3,120);
near(climb.vx**2+climb.vy**2+19.6*climb.y,9);
const line = {closed:false,points:[[0,0],[20,0]],x:'ignored',start:0};
const friction = track({...line,mu:0.5});
const slide = run(friction,4.9,480);
near(slide.x,2.45); near(slide.vx,0); near(slide.at,0);
const exit = run(track(line),-1,120);
assert.ok(exit.free); near(exit.y,-1.225);
assert.deepEqual(exit.release,{x:0,y:0,t:0});
near(fall.release.x,0); near(fall.release.y,10); near(fall.release.t,0);
const fast = track({...line,points:[[-6,0],[6,0]]});
for (const dt of [1/120,1/240]) {
    const p = fast.spawn(2000);
    for (let i=0; i<Math.round(1/120/dt); i++) fast.step(p,dt);
    near(p.release.x,6); near(p.release.y,0); near(p.release.t,0.006,1e-11);
    near(p.x,2000/120-6); near(p.y,-4.9*(1/120-0.006)**2);
    const saved = p.release;
    fast.step(p,dt);
    assert.equal(p.release,saved);
}
// Slide up a 3:4 incline, reverse under friction, then leave the lower end.
const ramp = track({...line,points:[[0,0],[4,3]],g:10,mu:0.25});
const reversed = ramp.spawn(0.008);
ramp.step(reversed,1/240);
near(reversed.release.t,0.001+Math.sqrt(2*0.000004/4),1e-10);
near(reversed.release.x,0); near(reversed.release.y,0);
const midExit = run(track({...line,start:0.91}),5,240);
near(midExit.x,23.2); near(midExit.y,-4.9*0.64**2);
const loop = track({points:[[0,0],[2,0],[2,1],[0,2],[0,0]]});
near(loop.at(0.25).x,2); near(loop.at(0.75).y,2);
assert.deepEqual(loop.at(0),loop.at(1));
const motor = track({...line,mode:'drive',start:0.5,law:'-sqrt(4)*t^2+sin(pi*t)'});
const driven = run(motor,6,240);
near(driven.x,8); near(driven.vx,-4-Math.PI); near(driven.at,-4);
const stop = run(motor,6,720);
near(stop.x,0); near(stop.vx,0); assert.equal(stop.free,false);
const lap = run(track({mode:'drive'}),0,1200);
near(lap.x,5*Math.sin(Math.PI+7)); near(lap.an,9.8);
for (const patch of [{x:'globalThis.alert(1)'},{x:'constructor'},{x:'u;1'}, {x:'sqrt(-1)'},
    {x:'u'.repeat(257)},{x:'sin('},{y:'1/0'},{x:'0',y:'0'},{lo:7},{hi:NaN}, {x:'u'},
    {points:[[0,0]]},{points:[[0,0],[1,0]]},{points:[[0,0],[1,1],[NaN,2]]},
    {mode:'drive',law:'1+t'},{mode:'drive',law:'u'},{mode:'bad'},{side:0},{start:1.1},
    {mu:-1},{mass:0},{g:Infinity},{speeds:[]},{speeds:[NaN]},{closed:1}]) assert.throws(() => track(patch));
assert.throws(() => ring.at(-1)); assert.throws(() => ring.spawn(Infinity));
assert.throws(() => ring.step(ring.spawn(7),0));
console.log('Tracks OK: top 6/7/8, bottom sqrt(5gR), rail/side, parabola, spline, friction, flight, drive, invalid inputs');
