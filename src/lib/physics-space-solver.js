const inverse = p => p.fixed ? 0 : 1/p.mass;
const axes = ['x','y','z'];
function normal(a,b) {
    const x=b.x-a.x, y=b.y-a.y, z=b.z-a.z;
    const d=Math.hypot(x,y,z);
    return d ? [x/d,y/d,z/d,d] : [1,0,0,0];
}
// Equal and opposite impulses, or inverse-mass weighted position corrections.
function apply(a,b,x,y,z,amount,position=false) {
    const p=amount*inverse(a), q=amount*inverse(b);
    if (position) {
        a.x+=p*x; a.y+=p*y; a.z+=p*z;
        b.x-=q*x; b.y-=q*y; b.z-=q*z;
    } else {
        a.vx+=p*x; a.vy+=p*y; a.vz+=p*z;
        b.vx-=q*x; b.vy-=q*y; b.vz-=q*z;
    }
}
function kick(balls,{gravity=0,G=0,links=[],Ex=0,Ey=0,Ez=0},h) {
    for (let i=0;i<balls.length;i++) {
        const a=balls[i];
        if (!a.fixed) {
            const q=(a.charge||0)/a.mass;
            a.vx+=h*q*Ex; a.vy+=h*q*Ey; a.vz+=h*(q*Ez-gravity);
        }
        if (!G) continue;
        for (let j=i+1;j<balls.length;j++) {
            const b=balls[j], x=b.x-a.x, y=b.y-a.y, z=b.z-a.z;
            apply(a,b,x,y,z,h*G*a.mass*b.mass/(x*x+y*y+z*z+0.04)**1.5);
        }
    }
    for (const l of links) if (l.type==='spring') {
        const a=balls[l.a], b=balls[l.b], [x,y,z,d]=normal(a,b);
        apply(a,b,x,y,z,h*l.k*(d-l.length));
    }
}
// Boris rotation: the magnetic field changes direction but does no work.
function rotate(p,{Bx=0,By=0,Bz=0},h) {
    const f=p.charge*h/(2*p.mass), x=f*Bx, y=f*By, z=f*Bz;
    const u=p.vx+p.vy*z-p.vz*y, v=p.vy+p.vz*x-p.vx*z, w=p.vz+p.vx*y-p.vy*x;
    const s=2/(1+x*x+y*y+z*z);
    p.vx+=s*(v*z-w*y); p.vy+=s*(w*x-u*z); p.vz+=s*(u*y-v*x);
}
function project(a,b,length,kind,e=1) {
    const weight=inverse(a)+inverse(b);
    if (!weight) return;
    const [x,y,z,d]=normal(a,b), error=d-length;
    if (kind==='rope' && error < -1e-10 || kind==='contact' && error>1e-10) return;
    const v=(b.vx-a.vx)*x+(b.vy-a.vy)*y+(b.vz-a.vz)*z;
    apply(a,b,x,y,z,error/weight,true);
    if (kind==='rod' || (kind==='rope' ? v>0 : v<0)) {
        apply(a,b,x,y,z,v*(kind==='contact'?1+e:1)/weight);
    }
}
function constrain(balls,{links=[],collisions,restitution}) {
    for (let pass=0;pass<5;pass++) {
        if (collisions) for (let i=0;i<balls.length;i++) for (let j=i+1;j<balls.length;j++) {
            const a=balls[i], b=balls[j];
            const radius=a.radius+b.radius;
            if ((a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2 <= radius*radius+1e-10) {
                project(a,b,radius,'contact',restitution);
            }
        }
        for (const l of links) if (l.type!=='spring') project(balls[l.a],balls[l.b],l.length,l.type);
    }
}
// Split Verlet with adaptive substeps for light springs and fast contacts.
export function advanceSpace(balls,c,dt) {
    let rate=1;
    const stiffness=balls.map(()=>0);
    for (const l of c.links||[]) if (l.type==='spring') {
        stiffness[l.a]+=l.k; stiffness[l.b]+=l.k;
    }
    const B=Math.hypot(c.Bx||0,c.By||0,c.Bz||0);
    balls.forEach((p,i)=>{
        if (p.fixed) { p.vx=p.vy=p.vz=0; return; }
        rate=Math.max(rate,dt*4*Math.sqrt(stiffness[i]/p.mass),dt*4*B*Math.abs(p.charge||0)/p.mass);
        if (c.collisions) rate=Math.max(rate,dt*2*Math.hypot(p.vx,p.vy,p.vz)/p.radius);
    });
    const n=Math.min(48,Math.ceil(rate)), h=dt/n;
    const rigid=c.collisions || c.links?.some(l=>l.type!=='spring');
    for (let i=0;i<n;i++) {
        kick(balls,c,h/2);
        if (rigid) constrain(balls,c);
        for (const p of balls) if (!p.fixed) {
            if (B && p.charge) {
                const {vx,vy,vz}=p;
                rotate(p,c,h);
                p.x+=h*(vx+p.vx)/2; p.y+=h*(vy+p.vy)/2; p.z+=h*(vz+p.vz)/2;
            } else { p.x+=h*p.vx; p.y+=h*p.vy; p.z+=h*p.vz; }
        }
        kick(balls,c,h/2);
        if (rigid) constrain(balls,c);
    }
}
// One-step mean net force, including constraint reactions and contact impulses.
export function forces(balls,c,dt) {
    const next=balls.map(p=>({...p}));
    advanceSpace(next,c,dt);
    return balls.map((p,i)=>Object.fromEntries(axes.map(k=>[k,p.fixed?0:p.mass*(next[i]['v'+k]-p['v'+k])/dt])));
}
