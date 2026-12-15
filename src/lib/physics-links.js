// Positive force pulls a towards b. Fixed disks have zero mobility.
export const inv=b=>b.fixed?0:1/b.m;
const clamp=(v,r)=>Math.max(-r,Math.min(r,v));
function axis(x,y){
    const d=Math.hypot(x,y);
    return {d,nx:d?x/d:1,ny:d?y/d:0};
}
function add(v,x,y){v[0]+=x;v[1]+=y}
function pair(a,b,nx,ny,f){
    add(a.forces.L,nx*f,ny*f);add(b.forces.L,-nx*f,-ny*f);
}
function acceleration(b){
    const v=[0,0];
    for(const [x,y] of Object.values(b.forces))add(v,x*inv(b),y*inv(b));
    return v;
}
export function constraints(bodies,{links=[],ramp,g,e},radius,dt){
    const rows=links.map(l=>({...l,force:0}));
    const rigid=rows.filter(l=>l.type!=='spring');
    const elastic=bodies.some(b=>b.anchor)||rows.some(l=>l.type==='spring');
    const angle=(ramp?.angle??0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const passes=rigid.length>1||rigid.length&&ramp?24:1;
    // Closest segment point gives a radial normal beyond either end.
    function surface(b){
        const x=b.x-ramp.x,y=b.y-ramp.y,t=x*c+y*s,h=ramp.length/2;
        const u=clamp(t,h),n=axis(x-c*u,y-s*u);
        if(n.d>radius+1e-9)return;
        if(n.d<1e-12){n.nx=-s;n.ny=c}
        n.end=Math.abs(t)>h;
        return n;
    }
    function collide(b){
        if(!ramp||b.fixed)return;
        const n=surface(b);if(!n)return;
        const {d,nx,ny}=n,shift=Math.max(0,radius-d);
        b.x+=nx*shift;b.y+=ny*shift;
        const vn=b.vx*nx+b.vy*ny,vt=-b.vx*ny+b.vy*nx;
        if(vn>=0)return;
        const dv=-(Math.abs(vn)<g*dt*1.1?1:1+e)*vn;
        const drag=clamp(vt,ramp.mu*dv);
        b.vx+=nx*dv+ny*drag;b.vy+=ny*dv-nx*drag;
    }
    // Remove positional drift separately from velocity impulses (no energy from error correction).
    function project(position){
        for(const l of rigid){
            const a=bodies[l.a],b=bodies[l.b],w=inv(a)+inv(b);
            if(!w)continue;
            const {d,nx,ny}=axis(b.x-a.x,b.y-a.y);
            const error=position?d-l.rest:(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
            if(l.type==='rope'&&(d<l.rest-1e-9||error<=0))continue;
            const v=error/w,x=position?'x':'vx',y=position?'y':'vy';
            a[x]+=nx*v*inv(a);a[y]+=ny*v*inv(a);
            b[x]-=nx*v*inv(b);b[y]-=ny*v*inv(b);
        }
    }
    function update(){
        const contacts=[];
        for(const b of bodies){
            b.forces={G:[0,-b.m*g]};
            if(b.fx||b.fy)b.forces.F=[b.fx??0,b.fy??0];
            if(elastic)b.elastic=0;
            if(b.anchor){
                const {ax,ay,rest,stiffness:k}=b.anchor;
                const {d,nx,ny}=axis(ax-b.x,ay-b.y),f=d?k*(d-rest):0;
                b.forces.Fs=[nx*f,ny*f];b.elastic=k*(d-rest)**2/2;
            }
            if(b.fixed)continue;
            const n=ramp&&surface(b);
            if(n&&Math.abs(b.vx*n.nx+b.vy*n.ny)<1e-8){
                b.forces.N=[0,0];b.forces.f=[0,0];contacts.push({b,...n});
            }else if(b.y===radius&&b.vy===0){
                b.forces.N=[0,0];contacts.push({b,nx:0,ny:1});
            }
        }
        for(const l of rows){
            const a=bodies[l.a],b=bodies[l.b];
            a.forces.L??=[0,0];b.forces.L??=[0,0];l.force=0;
            if(l.type!=='spring')continue;
            const {d,nx,ny}=axis(b.x-a.x,b.y-a.y),x=d-l.rest;
            l.force=l.stiffness*x;pair(a,b,nx,ny,l.force);
            a.elastic+=l.stiffness*x*x/4;b.elastic+=l.stiffness*x*x/4;
        }
        // Solve relative radial acceleration + v_t²/d = 0, coupled to contact reactions.
        for(let pass=0;pass<passes;pass++){
            for(const l of rigid){
                const a=bodies[l.a],b=bodies[l.b],w=inv(a)+inv(b);
                if(!w)continue;
                const {d,nx,ny}=axis(b.x-a.x,b.y-a.y),vx=b.vx-a.vx,vy=b.vy-a.vy;
                if(l.type==='rope'&&(d<l.rest-1e-9||vx*nx+vy*ny< -1e-8))continue;
                const [ax,ay]=acceleration(a),[bx,by]=acceleration(b);
                const delta=((bx-ax)*nx+(by-ay)*ny+(vx*ny-vy*nx)**2/Math.max(d,1e-9))/w;
                const next=l.type==='rope'?Math.max(0,l.force+delta):l.force+delta;
                pair(a,b,nx,ny,next-l.force);l.force=next;
            }
            for(const {b,nx,ny,end} of contacts){
                const f=b.forces;f.N=[0,0];if(f.f)f.f=[0,0];
                const [ax,ay]=acceleration(b),vt=-b.vx*ny+b.vy*nx;
                const normal=b.m*Math.max(0,-ax*nx-ay*ny-(end?vt*vt/radius:0));
                f.N=[nx*normal,ny*normal];
                if(f.f){
                    const drag=clamp(b.m*(vt/dt-ax*ny+ay*nx),ramp.mu*normal);
                    f.f=[ny*drag,-nx*drag];
                }
            }
        }
        for(const b of bodies)if(b.fixed){
            const p=[0,0];for(const [x,y] of Object.values(b.forces))add(p,-x,-y);
            b.forces.P=p;
        }
    }
    function kick(){
        for(const b of bodies)if(!b.fixed){
            const [ax,ay]=acceleration(b);b.vx+=ax*dt/2;b.vy+=ay*dt/2;
        }
    }
    return {links:rows,passes,update,kick,project,collide};
}
