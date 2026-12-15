import assert from 'node:assert/strict';
import {pendulum,dt} from '../src/lib/pendulum.js';
for(let n=1;n<=6;n++){
    const {state,step,points}=pendulum(n,130);
    function energy(){
        let vx=0,vy=0,total=0,x=0,y=0;
        points().forEach(([a,b],i)=>{
            assert.ok(Math.abs(Math.hypot(a-x,b-y)-2/n)<1e-12);
            vx+=(b-y)*state[n+i];vy-=(a-x)*state[n+i];
            total+=.5*(vx**2+vy**2)+9.81*(2-b);
            x=a;y=b;
        });
        return total;
    }
    const start=energy();let drift=0;
    for(let k=0;k<12/dt;k++){
        step();drift=Math.max(drift,Math.abs(energy()/start-1));
    }
    console.log(n,'max relative energy drift',drift);
    assert.ok(drift<.001);
    if(n>1) assert.notEqual(state[0],state[1]);
}
const simple=pendulum(1,1);
for(let k=0;k<Math.round(Math.PI/2*Math.sqrt(2/9.81)/dt);k++) simple.step();
assert.ok(Math.abs(simple.state[0])<.00005);
