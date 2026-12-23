// Uniform bodies, frictionless central axle perpendicular to the plane.
// The force rotates with the body, so its moment is constant.
export const shapes=['disk','ring','rod','plate','triangle','hexagon'];
export const initial={balls:[],a:'disk',b:'ring',mass:2,radius:1,height:1,arm:100,force:1,direction:90,omega:0,angle:0};
export const bounds={mass:[.1,20],radius:[.2,3],height:[.1,6],arm:[0,100],force:[0,20],direction:[-180,180],omega:[-20,20],angle:[-180,180]};
export function validRotation(c){
    return !!c&&Array.isArray(c.balls)&&!c.balls.length&&shapes.includes(c.a)&&shapes.includes(c.b)&&
        Object.keys(c).every(k=>Object.hasOwn(initial,k)||k==='impulse')&&
        (!Object.hasOwn(c,'impulse')||(Number.isFinite(c.impulse)&&c.impulse>=0&&c.impulse<=20))&&
        Object.entries(bounds).every(([k,[min,max]])=>Number.isFinite(c[k])&&c[k]>=min&&c[k]<=max);
}

// Instantaneous kick from translational rest, followed by force-free flight.
// Both bodies receive the same world impulse. A is the central control.
export function flightAt(key,c,time){
    const I=inertia(c[key],c),r=key==='a'?0:c.radius*c.arm/100;
    const phi=c.direction*Math.PI/180,heading=c.angle*Math.PI/180+phi;
    const angularImpulse=Math.abs(c.direction)===180?0:r*c.impulse*Math.sin(phi);
    const omega=c.omega+angularImpulse/I,speed=c.impulse/c.mass;
    const x=time*speed*Math.cos(heading),y=time*speed*Math.sin(heading);
    const energy=I*omega**2/2,translation=c.mass*speed**2/2;
    return {I,r,angularImpulse,omega,theta:c.angle*Math.PI/180+omega*time,L:I*omega,
        energy,translation,total:energy+translation,speed,x,y,distance:speed*time};
}
export function inertia(shape,{mass:m,radius:r,height:h}){
    const mr2=m*r*r;
    switch(shape){
        case 'disk':return mr2/2;
        case 'ring':return mr2;
        case 'rod':return mr2/3;
        case 'plate':return m*(4*r*r+h*h)/12;
        case 'triangle':return mr2/4;
        case 'hexagon':return 5*mr2/12;
        default:throw Error('Unknown rigid body');
    }
}
export function rotationAt(shape,c,time){
    const I=inertia(shape,c),r=c.radius*c.arm/100;
    const torque=Math.abs(c.direction)===180?0:r*c.force*Math.sin(c.direction*Math.PI/180);
    const alpha=torque/I,omega=c.omega+alpha*time;
    const theta=c.angle*Math.PI/180+time*(c.omega+alpha*time/2);
    return {I,r,torque,alpha,omega,theta,L:I*omega,energy:I*omega**2/2};
}
