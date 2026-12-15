import assert from 'node:assert/strict';
import {graphAxes,planeWindow,samplingWindow,spaceGuides,spaceRadius} from '../src/lib/math-viewport.js';
import {resolveSpaceRows} from '../src/lib/math-space-input.js';
for(const [w,h] of [[900,620],[335,400]]){
    const view=planeWindow(5,w,h);
    assert.ok(Math.abs(view.x[1]/w-view.y[1]/h)<1e-12);
    const {xaxis,yaxis}=graphAxes({view,axes:true});
    assert.equal(xaxis.autorange,false);assert.equal(yaxis.scaleanchor,'x');
}
assert.deepEqual(samplingWindow({x:[8,12],y:[1,5]}),{center:10,half:2,extent:12});
const segment=a=>resolveSpaceRows([{kind:'function',text:'segment((0,0,0),(a,0,0))'}],a)[0].direct.trace;
assert.equal(segment(5).x[1],5*segment(1).x[1]);
for(const r of [.01,5,6.25,1000]){
    const {scene}=graphAxes({surface:true,r});
    for(const k of ['x','y','z'])assert.deepEqual(scene[k+'axis'].range,[-r,r]);
    assert.equal(scene.camera.projection.type,'orthographic');
    assert.equal(spaceGuides(r,true,true,true,false).length,4);
    assert.equal(spaceGuides(r,false,false,false,true).length,0);
    assert.equal(spaceRadius(r),r);
}
console.log('Viewport: fixed axes, fivefold segment, responsive units and sampling passed');
