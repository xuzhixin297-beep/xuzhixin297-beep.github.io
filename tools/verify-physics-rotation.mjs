import assert from 'node:assert/strict';
import {flightAt,rotationAt,validRotation,initial,shapes,inertia} from '../src/lib/physics-rotation.js';
const close=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);
assert(validRotation(initial));
for(const patch of [{mass:0},{a:'square'},{arm:101},{force:NaN},{height:0},{balls:[{}]},{other:0}])assert(!validRotation({...initial,...patch}));
for(const impulse of [-1,21,null,'1',Infinity])assert(!validRotation({...initial,impulse}));
for(const shape of shapes){
 const c={...initial,a:shape,b:shape,impulse:2,angle:90,direction:-90,omega:1};
 assert(validRotation(c));
 const a=flightAt('a',c,3),b=flightAt('b',c,3);
 close(a.x,3);close(a.y,0);close(a.x,b.x);close(a.y,b.y);close(a.omega,1);
 close(b.L-a.L,-2);close(b.total,flightAt('b',c,0).total);close(b.translation,1);
 close(flightAt('b',{...c,direction:0},3).omega,1);
 close(flightAt('b',{...c,impulse:0},3).distance,0);
}
console.log('PASS free flight: direction, central and offset kicks, momentum and energy');
const expected=[1,2,2/3,5/6,.5,5/6];
for(const [i,shape] of shapes.entries()){
 close(inertia(shape,initial),expected[i]);
 const c={...initial,omega:2,direction:-30,arm:50,force:8};
 const a=rotationAt(shape,c,0),b=rotationAt(shape,c,3);
 close(b.torque,-2);close(b.L-a.L,-6);close(b.energy-a.energy,b.torque*(b.theta-a.theta));
 for(const direction of [0,180,-180])close(rotationAt(shape,{...c,direction},60).omega,2);
 close(rotationAt(shape,{...c,arm:0},10).alpha,0);
}
close(rotationAt('disk',initial,2).omega,2);close(rotationAt('ring',initial,2).omega,1);
console.log('PASS rotation: six inertias, work, angular impulse, zero and signed torque, validation');
