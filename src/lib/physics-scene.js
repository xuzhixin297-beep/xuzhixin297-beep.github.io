import {dt,pendulum} from './pendulum.js';
export {dt};
export const radius=.3;
export const ball=(x,y,vx=0,m=1)=>({x,y,vx,vy:0,m});
export function preset(key){
    const scene={g:9.81,e:.75,balls:[]};
    if(key==='fall') Object.assign(scene,{e:0,balls:[ball(3,6.3),ball(7,6.3,0,5)]});
    if(key==='collision') Object.assign(scene,{g:0,e:1,balls:[ball(2,3,3),ball(8,3,-1)]});
    if(key==='swing') Object.assign(scene,{length:3,angle:50,balls:[ball(5,4)]});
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
    const impulse=-(1+e)*approach/(1/a.m+1/b.m);
    const shift=(2*radius-d)/(1/a.m+1/b.m);
    a.vx-=nx*impulse/a.m;a.vy-=ny*impulse/a.m;
    b.vx+=nx*impulse/b.m;b.vy+=ny*impulse/b.m;
    a.x-=nx*shift/a.m;a.y-=ny*shift/a.m;
    b.x+=nx*shift/b.m;b.y+=ny*shift/b.m;
}
function wall(b,k,v,size,e){
    if(b[k]<radius){b[k]=radius;b[v]=Math.max(0,-e*b[v])}
    if(b[k]>size-radius){b[k]=size-radius;b[v]=Math.min(0,-e*b[v])}
}
export function simulation({balls,g,e,length,angle}){
    const bodies=balls.map(b=>({...b}));
    const swing=length?pendulum(1,angle,length,g):null;
    function sync(){
        const [q,w]=swing.state,dx=length*Math.sin(q),dy=length*Math.cos(q);
        Object.assign(bodies[0],{x:5+dx,y:4-dy,vx:w*dy,vy:w*dx});
    }
    if(swing) sync();
    function step(){
        if(swing){swing.step();sync();return}
        for(const b of bodies){
            b.x+=b.vx*dt;b.y+=b.vy*dt-g*dt*dt/2;b.vy-=g*dt;
        }
        for(let pass=0;pass<3;pass++){
            for(let i=0;i<bodies.length;i++) for(let j=0;j<i;j++) contact(bodies[i],bodies[j],e);
            for(const b of bodies){wall(b,'x','vx',10,e);wall(b,'y','vy',8,e)}
        }
    }
    return {bodies,step};
}
