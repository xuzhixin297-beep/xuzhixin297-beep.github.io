import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {validDesign,removeBall,example,revisions} from '../src/lib/physics-design.js';
import {preset} from '../src/lib/physics-scene.js';
import {embedLabLinks} from '../src/lib/lab-embeds.js';
for(const scene of ['free','fall','swing','collision','spring','incline'])assert.ok(validDesign({version:1,scene,config:preset(scene)}));
const doc={version:1,scene:'free',config:example(false)};
assert.ok(validDesign(doc));
for(const change of [c=>c.links.push(c.links[0]),c=>c.links[0].b=10,c=>c.links[0].b=0,c=>c.links[0].rest=NaN,c=>c.balls[1].m=0,c=>c.balls[0].anchor=null,c=>c.ramp={}]){
    const copy=structuredClone(doc);change(copy.config);assert.equal(validDesign(copy),false);
}
const h=revisions(),c=example(true);h.remember(c);removeBall(c,0);h.remember(c);
assert.deepEqual(c.links.map(l=>[l.a,l.b]),[[0,1]]);assert.equal(h.move(-1).links.length,2);assert.equal(h.move(1).links.length,1);
h.move(-1);h.remember(example(false));assert.equal(h.can(1),false);
const hash='#physics='+encodeURIComponent(JSON.stringify(doc));
const url='/zh-cn/physics/experiments/studio/';
const root=new JSDOM(`<div><p>${url}${hash}</p><p>https://other.test${url}${hash}</p><p>${url}#physics=bad</p></div>`,{url:'https://anteimudane.com/zh-cn/'}).window.document.querySelector('div');
embedLabLinks(root);assert.equal(root.querySelectorAll('iframe').length,1);assert.equal(root.querySelector('iframe').getAttribute('src'),url+'?embed=1'+hash);
console.log('PASS presets, invalid links, deletion, history branch, physics embeds');
