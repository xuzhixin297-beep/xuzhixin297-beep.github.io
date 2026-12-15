import assert from 'node:assert/strict';
import {ball,simulation,forcesOn,radius,dt} from '../src/lib/physics-scene.js';
const near=(v,t,tol=1e-8)=>assert.ok(Math.abs(v-t)<tol,`${v} vs ${t}`);
const run=(w,n=480)=>{for(let i=0;i<n;i++)w.step();return w.bodies};
const fixed=(x,y)=>({...ball(x,y,3),fixed:true});
const link=(type,rest=2,a=0,b=1)=>({a,b,type,rest,stiffness:8});
const scene=(balls,links=[],g=0,ramp=null,e=0)=>simulation({balls,links,g,ramp,e});
const w=scene([ball(3,4),ball(6,4),ball(8,6)],[link('spring')]);
near(w.links[0].force,8);near(forcesOn(w.bodies[1],0).L[0],-8);
assert.deepEqual(w.bodies.map(b=>b.elastic),[2,2,0]);
let drift=0;
for(let i=0;i<4800;i++){
    w.step();const [a,b]=w.bodies;near(a.vx+b.vx,0);
    drift=Math.max(drift,Math.abs((a.vx**2+b.vx**2)/2+a.elastic+b.elastic-4));
}
assert(drift<.0001);
const chain=scene([fixed(4,6),ball(4,4),ball(4,2)],[link('rope'),link('rod',2,1,2)],10);
const [pin,,bob]=run(chain);near(pin.x,4);near(pin.vx,0);near(bob.y,2,1e-6);
near(chain.links[0].force,20,1e-5);near(chain.links[1].force,10,1e-5);
near(forcesOn(pin,10).P[1],30,1e-5);near(forcesOn(pin,10).Σ[1],0);
const rod=scene([fixed(4,3),ball(4,5)],[link('rod')],10);run(rod);near(rod.links[0].force,-10);
const slack=scene([fixed(4,6),ball(4,5)],[link('rope')],10);near(slack.links[0].force,0);run(slack);near(slack.bodies[1].y,4);near(slack.links[0].force,10);
const orbit=scene([fixed(5,4),ball(5,2,2)],[link('rope')]);run(orbit,4800);near(orbit.links[0].force,2,.001);
const bounce=scene([fixed(5,4),ball(3,4,2)],[],0,null,1);run(bounce);near(bounce.bodies[1].vx,-2);
const s=.5,c=Math.sqrt(.75),g=10;
for(const mu of [0,.2,.8]){
    const ramp={x:5,y:4,length:7,angle:30,mu};
    const slide=scene([ball(5-radius*s,4+radius*c)],[],g,ramp);
    const [b]=run(slide),a=Math.max(0,g*(s-mu*c));
    near(b.vx,-a*c);near(b.vy,-a*s);near(b.x,5-radius*s-a*c/2);
    near(Math.hypot(...forcesOn(b,g).N),g*c);
}
const ramp={x:5,y:4,length:2,angle:90,mu:0};
const [hit,miss]=run(scene([ball(4,4,2),ball(4,6,2)],[],0,ramp,1));near(hit.vx,-2);near(miss.vx,2);
console.log(`PASS: springs (10s max energy error ${drift} J), chain ${chain.links.map(l=>l.force)} N, compression, slack, orbit, fixed collision, 30° friction and finite 90° ramp, dt=${dt}`);
