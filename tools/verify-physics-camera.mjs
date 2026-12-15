import assert from 'node:assert/strict';
import {initialCamera,validCamera,viewport,cameraInk} from '../src/lib/physics-camera.js';
import {validDesign} from '../src/lib/physics-design.js';
import {preset} from '../src/lib/physics-scene.js';
const doc={version:1,scene:'fall',config:preset('fall')};
assert.ok(validDesign(doc));
doc.config.balls[0].name='月球';
for(const width of [2,5.3,10,20])for(const x of [0,5,10])for(const y of [0,4,8]){
    const c={x,y,width,axes:true,background:'#111111'};
    doc.config.camera=c;
    assert.ok(validDesign(doc));
    const {scale,tx,ty,point}=viewport(c);
    for(const [a,b] of [[0,0],[7.2,3.1],[10,8]]){
        const [u,v]=point((a*100*scale+tx)/1000,1-((800-100*b)*scale+ty)/800);
        assert.ok(Math.hypot(a-u,b-v)<1e-10);
    }
}
for(const bad of [{width:0},{x:Infinity},{y:-1},{axes:1},{background:'red'},{other:4}])assert.ok(!validCamera({...initialCamera,...bad}));
assert.equal(cameraInk('#000000'),'#fff');
assert.equal(cameraInk('auto','green'),'green');
doc.config.balls[0].name='a'.repeat(21);assert.ok(!validDesign(doc));
console.log('PASS camera projection, zoom and pointer inverse, names and v1 validation');
