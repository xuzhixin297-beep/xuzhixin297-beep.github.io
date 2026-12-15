import {dt,pendulum} from './pendulum.js';
import {constraints,inv} from './physics-links.js';
export {dt};
export const radius=.3;
export const ball=(x,y,vx=0,m=1)=>({x,y,vx,vy:0,m});
export function preset(key){
    const scene={g:9.81,e:.75,balls:[]};
    if(key==='fall') Object.assign(scene,{e:0,balls:[ball(3,6.3),ball(7,6.3,0,5)]});
    if(key==='collision') Object.assign(scene,{g:0,e:1,balls:[ball(2,3,3),ball(8,3,-1)]});
    if(key==='swing') Object.assign(scene,{length:3,angle:50,balls:[ball(5,4)]});
    if(key==='spring') Object.assign(scene,{k:12,offset:2,balls:[ball(5,3)]});
    if(key==='incline') Object.assign(scene,{slope:30,mu:.2,balls:[ball(2,5)]});
    return scene;
}
export function fits(balls){
    return balls.every((a,i)=>balls.slice(0,i).every(b=>Math.hypot(a.x-b.x,a.y-b.y)>=2*radius-1e-9));
}
// Frictionless disks; split penetration correction by inverse mass.
function contact(a,b,e){
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d>2*radius) return;
    const nx=d?dx/d:1,ny=d?dy/d:0;
    const approach=Math.min(0,(b.vx-a.vx)*nx+(b.vy-a.vy)*ny);
    const wa=inv(a),wb=inv(b);if(!wa&&!wb)return;
    const impulse=-(1+e)*approach/(wa+wb),shift=(2*radius-d)/(wa+wb);
    a.vx-=nx*impulse*wa;a.vy-=ny*impulse*wa;
    b.vx+=nx*impulse*wb;b.vy+=ny*impulse*wb;
    a.x-=nx*shift*wa;a.y-=ny*shift*wa;
    b.x+=nx*shift*wb;b.y+=ny*shift*wb;
}
function wall(b,k,v,size,e){
    if(b[k]<radius){b[k]=radius;b[v]=Math.max(0,-e*b[v])}
    if(b[k]>size-radius){b[k]=size-radius;b[v]=Math.min(0,-e*b[v])}
}
// Constrained motion from rest. The ramp ends at a perfectly inelastic stop.
function track({g,k,offset,slope,mu},bodies){
    const b=bodies[0],m=b.m;
    let ticks=0;
    const omega=Math.sqrt((k||0)/m),theta=(slope||0)*Math.PI/180;
    const c=Math.cos(theta),s=Math.sin(theta),normal=m*g*c;
    const friction=k?0:Math.min(m*g*s,mu*normal);
    const accel=k||s<=mu*c+1e-12?0:g*s-friction/m;
    function update(){
        const time=ticks*dt;
        const forces={G:[0,-m*g],N:[normal*s,normal*c]};
        if(k){
            const dx=offset*Math.cos(omega*time);
            Object.assign(b,{x:5+dx,vx:-omega*offset*Math.sin(omega*time),elastic:k*dx**2/2});
            forces.Fs=[-k*dx,0];
        }else{
            const dist=Math.min(6,accel*time**2/2),v=dist===6?0:accel*time;
            Object.assign(b,{x:5+(dist-3)*c,y:4+(3-dist)*s,vx:v*c,vy:-v*s});
            forces.f=[-friction*c,friction*s];
            if(dist===6)forces.R=[-m*accel*c,m*accel*s];
        }
        b.forces=forces;
    }
    update();return {bodies,step(){ticks++;update()}};
}
export function forcesOn(b,g){
    const parts=b.forces?{...b.forces}:{G:[0,-b.m*g]};
    if(!b.forces&&b.y===radius&&b.vy===0)parts.N=[0,b.m*g];
    const net=[0,0];
    for(const [x,y] of Object.values(parts)){net[0]+=x;net[1]+=y}
    return {...parts,Σ:net};
}
export function simulation(config){
    const {balls,g,e,length,angle}=config;
    const bodies=balls.map(b=>({...b}));
    if(config.k||config.slope!==undefined)return {...track(config,bodies),links:[]};
    const solver=constraints(bodies,config,radius,dt);
    for(const b of bodies)if(b.fixed)b.vx=b.vy=0;
    const swing=length?pendulum(1,angle,length,g):null;
    function sync(){
        const [q,w]=swing.state,dx=length*Math.sin(q),dy=length*Math.cos(q);
        const m=bodies[0].m,radial=m*(w*w+g*dy/length**2);
        bodies[0].forces={G:[0,-m*g],T:[-radial*dx,radial*dy]};
        Object.assign(bodies[0],{x:5+dx,y:4-dy,vx:w*dy,vy:w*dx});
    }
    if(swing)sync();else solver.update();
    function step(){
        if(swing){swing.step();sync();return}
        solver.kick();
        for(const b of bodies)if(!b.fixed){b.x+=b.vx*dt;b.y+=b.vy*dt}
        for(let pass=0;pass<Math.max(3,solver.passes);pass++){
            solver.project(true);
            for(let i=0;i<bodies.length;i++)for(let j=0;j<i;j++)contact(bodies[i],bodies[j],e);
            for(const b of bodies)if(!b.fixed){
                solver.collide(b);wall(b,'x','vx',10,e);wall(b,'y','vy',8,e);
            }
        }
        solver.update();solver.kick();
        for(let pass=0;pass<solver.passes;pass++)solver.project(false);
        if(solver.links.length||config.ramp)solver.update();
    }
    return {bodies,links:solver.links,step};
}
