import { Box, Circle, DistanceJoint, Polygon, PulleyJoint, RevoluteJoint, RopeJoint, Vec2, World } from 'planck';

const tau = 2 * Math.PI;
const bodyBounds = {
    x:[0,12], y:[0,8], vx:[-20,20], vy:[-20,20], angle:[-tau,tau], omega:[-30,30],
    mass:[.1,50], r:[.15,2], h:[.1,4], friction:[0,2], bounce:[0,1],
    fx:[-100,100], fy:[-100,100], px:[-2,2], py:[-2,2],
};
const bodyKeys = ['shape','fixed',...Object.keys(bodyBounds)];
const within = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const exact = (value,keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));

export function validRigid(c) {
    if (!exact(c,['balls','gravity','drag','walls','bodies','joints']) ||
        !Array.isArray(c.balls) || c.balls.length !== 0 || typeof c.walls !== 'boolean' ||
        !within(c.gravity,0,30) || !within(c.drag,0,5) ||
        !Array.isArray(c.bodies) || !within(c.bodies.length,1,20) ||
        !Array.isArray(c.joints) || c.joints.length > 24) return false;
    for (const body of c.bodies) {
        if (!exact(body,bodyKeys) || typeof body.fixed !== 'boolean' ||
            !['disk','box','triangle','hexagon'].includes(body.shape) ||
            !Object.entries(bodyBounds).every(([key,range]) => within(body[key],...range))) return false;
    }
    for (const joint of c.joints) {
        const extra = joint?.kind === 'spring' ? ['length','hz','damping'] : joint?.kind === 'rope' ? ['length'] : [];
        if (!exact(joint,['kind','a','b','x','y',...extra])) return false;
        if (extra.length && !within(joint.length,.05,15)) return false;
        if (joint.kind === 'spring' && (!within(joint.hz,.1,5) || !within(joint.damping,0,1))) return false;
        const {kind,a,b,x,y} = joint;
        if (!['pin','hinge','rod','pulley','spring','rope'].includes(kind) || !within(x,0,12) || !within(y,0,8) ||
            ![a,b].every(i => Number.isInteger(i) && within(i,0,c.bodies.length-1)) ||
            (kind === 'pin') !== (a === b)) return false;
        const A = c.bodies[a], B = c.bodies[b];
        // Keep the initial distance and both rope directions away from zero.
        if ((kind === 'rod' || extra.length) && Math.hypot(A.x-B.x,A.y-B.y) < .05-1e-12) return false;
        // Planck discards a pulley direction at or below 10 × linearSlop (0.05 m).
        if (kind === 'pulley' && y <= Math.max(A.y,B.y)+.05) return false;
    }
    return true;
}

function geometry({shape,r,h}) {
    if (shape === 'disk') return new Circle(r);
    if (shape === 'box') return new Box(r,h/2);
    const n = shape === 'triangle' ? 3 : 6;
    return new Polygon(Array.from({length:n}, (_,i) => {
        const angle = tau*i/n;
        return new Vec2(r*Math.cos(angle),r*Math.sin(angle));
    }));
}

export function rigidWorld(c) {
    if (!validRigid(c)) throw new TypeError('Invalid rigid world configuration');
    const world = new World(new Vec2(0,-c.gravity));
    const ground = world.createBody();
    if (c.walls) {
        for (const [x,y,w,h] of [[6,-1,8,1],[6,9,8,1],[-1,4,1,4],[13,4,1,4]]) {
            ground.createFixture(new Box(w,h,new Vec2(x,y),0), {friction:1,restitution:0});
        }
    }
    const forces = [];
    const entries = c.bodies.map(spec => {
        const {x,y,angle,fixed,vx,vy,omega,mass,friction,bounce,fx,fy,px,py} = spec;
        const body = world.createBody({
            type:fixed ? 'static' : 'dynamic', position:new Vec2(x,y), angle,
            linearVelocity:fixed ? new Vec2() : new Vec2(vx,vy), angularVelocity:fixed ? 0 : omega,
            linearDamping:c.drag, angularDamping:c.drag, bullet:!fixed, allowSleep:false,
        });
        const shape = geometry(spec);
        // Static bodies have zero solver mass; report material properties for both types.
        const unit = {mass:0,center:new Vec2(),I:0};
        shape.computeMass(unit,1);
        const density = mass/unit.mass;
        body.createFixture(shape,{density,friction,restitution:bounce});
        if (!fixed && (fx || fy)) forces.push({body,force:new Vec2(fx,fy),point:new Vec2(px,py)});
        return {body,mass,inertia:unit.I*density};
    });
    for (const {kind,a,b,x,y,length,hz,damping} of c.joints) {
        const A = entries[a].body, B = entries[b].body;
        if (kind === 'pin') {
            // The ground also carries the walls: a pinned body must still hit them.
            world.createJoint(new RevoluteJoint({collideConnected:true},ground,A,new Vec2(x,y)));
        } else if (kind === 'hinge') {
            world.createJoint(new RevoluteJoint({},A,B,new Vec2(x,y)));
        } else if (kind === 'spring') {
            world.createJoint(new DistanceJoint({length,frequencyHz:hz,dampingRatio:damping,collideConnected:true},A,B));
        } else if (kind === 'rope') {
            world.createJoint(new RopeJoint({maxLength:length,localAnchorA:new Vec2(),localAnchorB:new Vec2(),collideConnected:true},A,B));
        } else if (kind === 'rod') {
            world.createJoint(new DistanceJoint({},A,B,A.getPosition(),B.getPosition()));
        } else {
            const p = A.getPosition(), q = B.getPosition();
            world.createJoint(new PulleyJoint({collideConnected:true},A,B,
                new Vec2(p.x,y),new Vec2(q.x,y),p,q,1));
        }
    }
    return {
        step() {
            for (const {body,force,point} of forces) body.applyForce(force,body.getWorldPoint(point),true);
            world.step(1/120,12,6);
        },
        read() {
            return entries.map(({body,mass,inertia}) => {
                const {x,y} = body.getPosition(), {x:vx,y:vy} = body.getLinearVelocity();
                return {x,y,vx,vy,angle:body.getAngle(),omega:body.getAngularVelocity(),mass,inertia};
            });
        },
    };
}
