import assert from 'node:assert/strict';
import {initial,modes,valid,sample,refract} from '../src/lib/physics-waves.js';
const near=(x,y)=>assert(Math.abs(x-y)<1e-9,`${x} != ${y}`);
for(const mode of modes)assert(valid(JSON.parse(JSON.stringify(initial(mode)))));
const c=initial('travel');
for(const changes of [{time:-1},{phase:361},{frequency:0},{speed:1.05},{balls:[{}]},{n1:{toString:null}},{mode:'other'}])assert(!valid({...c,...changes}));
near(sample(c,.75),.7);
near(sample({...c,time:.25},1.5),.7);
for(const time of [0,.1,.25,127.6]){
    const standing={...c,mode:'standing',time};
    for(let j=0;j<=6;j++)near(sample(standing,j*1.5),0);
    const sources={...c,mode:'interference',time,phase:180};
    near(sample(sources,5,-1.5),0);
}
near(sample(initial('standing'),.75),1.4);
near(sample(initial('interference'),5),-1.4);
near(refract(c).transmitted,28.1255057020557);
const glass={...c,n1:1.5,n2:1};
const {critical,transmitted}=refract(glass);
assert.equal(transmitted,null);near(critical,41.81031489578);
near(refract({...glass,angle:critical}).transmitted,90);
near(refract({...glass,angle:0}).transmitted,0);
console.log('PASS waves, nodes, superposition, Snell law, critical angle, snapshot limits');
