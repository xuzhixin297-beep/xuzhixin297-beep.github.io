import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { makeTrack } from '../src/lib/physics-tracks.js';
import { trackGates } from '../src/scripts/track-gates.js';

const {window} = new JSDOM('<div id="root"></div>');
const root = window.document.querySelector('#root');
let paints = 0;
const {sample,reset,render} = trackGates(root,(_,zh)=>zh,()=>paints++);
const $ = key => root.querySelector(`[data-gate="${key}"]`);
const rows = () => Array.from($('records').rows,tr=>Array.from(tr.cells,c=>c.textContent));
function edit(key,value) {
    $(key).value = value;
    $(key).dispatchEvent(new window.Event('input',{bubbles:true}));
}
assert.equal(root.querySelector('[data-track-gates]').open,false);
assert.equal(root.querySelector('summary').textContent,'双光电门');
assert.equal(root.querySelector('[name],[data-do]'),null);
assert.ok($('csv').disabled && $('clear').disabled);
const paths = [];
const ctx = {canvas:{width:960,height:610},save(){paths.push('save')},restore(){paths.push('restore')},
    setLineDash(){},beginPath(){},stroke(){},fillText(){},moveTo(x,y){paths.push([x,y])},lineTo(x,y){paths.push([x,y])}};
const draw = ()=>render(ctx,[480,305,40]);
draw();
assert.deepEqual(paths,[]);
const p = {x:-4,t:0,vx:0,vy:0};
const step = (x,t,vx,vy=0)=>{Object.assign(p,{x,t,vx,vy});sample([{p}]);};
sample([{p}]); step(0,1,0);
assert.equal(rows().length,0);
$('enable').click();
assert.equal(paints,1);
assert.equal($('enable').getAttribute('aria-pressed'),'true');
draw();
assert.deepEqual(paths,['save',[440,0],[440,610],[360,0],[360,610],'restore']);
// Both gates in one step, reusing the same mutable object. The signed ax uses vx, not speed.
step(-4,3,-12,16);
assert.deepEqual(rows(),[
    ['A','G2','←','2.5','15','-9','1','-6'],
    ['A','G1','←','1.5','5','-3','—','—']
]);
let url;
window.HTMLAnchorElement.prototype.click = function(){url=this.href;assert.equal(this.download,'photogates.csv')};
$('csv').click();
const csv = await (await fetch(url)).text();
assert.deepEqual(csv.split('\r\n').slice(1),['A,G1,-1,-1,1.5,5,-3,4,,','A,G2,-3,-1,2.5,15,-9,12,1,-6']);
$('clear').click();
assert.ok($('csv').disabled);
step(-3,4,1); step(-3,5,0); step(-1,6,3); step(0,7,1);
assert.deepEqual(rows().map(r=>[r[1],r[2],...r.slice(-2)]),[['G1','→','2','1'],['G2','→','—','—']]);
edit('x1',1); edit('x2',3);
assert.equal(rows().length,0);
reset();
assert.equal($('x1').value,'1');
assert.equal($('enable').getAttribute('aria-pressed'),'true');
const pair = (x,y,t)=>sample([x,y].map(x=>({p:{x,t,vx:1,vy:0}})));
pair(0,4,0);pair(2,2,1);pair(4,0,2);
assert.deepEqual(rows().map(r=>[r[0],r[1],r[6]]),[['B','G1','1'],['A','G2','1'],['B','G2','—'],['A','G1','—']]);
reset();
assert.equal(rows().length,0);
step(0,3,1);
assert.equal(rows().length,0);
edit('x1','');assert.ok($('error').textContent);
edit('x1',3);assert.ok($('error').textContent);
step(4,4,1);assert.equal(rows().length,0);
edit('x1',1);assert.equal($('error').textContent,'');
for(let i=0;i<101;i++)step(i%2 ? 4 : 0,5+i,i%2 ? 1 : -1);
assert.equal(rows().length,200);
assert.equal(rows()[0][3],'104.75');
assert.equal(rows().at(-1)[3],'5.25');
$('enable').click();step(4,106,1);$('enable').click();step(2,107,-1);
assert.equal(rows()[0][6],'—');
const fresh = trackGates(root,en=>en,()=>{});
assert.equal(root.querySelector('summary').textContent,'Dual photogates');
assert.equal($('enable').getAttribute('aria-pressed'),'false');
assert.equal($('x1').value,'-1');
// Default loop: A releases at the top and retains vx = -6 m/s through both gates.
const speeds = [6,7,8];
const model = makeTrack({x:'5*sin(u)',y:'5*(1-cos(u))',lo:0,hi:2*Math.PI,closed:true,start:.5,
    points:[],mode:'contact',side:1,g:9.8,mass:1,mu:0,speeds,law:'7*t'});
const runs = speeds.map(v=>({p:model.spawn(v)}));
fresh.sample(runs);
$('enable').click();
for(let i=0;i<240;i++) {
    runs.forEach(r=>model.step(r.p,1/240));
    fresh.sample(runs);
}
assert.equal(rows().length,6);
assert.deepEqual(rows().find(r=>r[0]==='A' && r[1]==='G2').slice(5),['-6','0.333333','0']);
window.close();
console.log('Dual photogates: DOM, overlay, crossings, pairing, CSV, validation, reset and retention passed.');
