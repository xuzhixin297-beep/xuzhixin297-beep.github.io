import assert from 'node:assert/strict';
import {preset,simulation,dt,forcesOn} from '../src/lib/physics-scene.js';
import {columns,sample,csv,parseRecord} from '../src/lib/physics-record.js';
const near=(v,w)=>assert.ok(Math.abs(v-w)<1e-9,`${v} != ${w}`);
const spring=preset('spring'),world=simulation(spring);
const rows=[];
for(let i=0;i<4800;i++){
    const row=sample(i*dt,world.bodies,spring.g);
    near(row[8],24+3*spring.g);near(row[6]+row[11],24);
    const {Σ:[x,y]}=forcesOn(world.bodies[0],spring.g);
    near(x,-spring.k*(row[1]-5));near(y,0);
    rows.push(row);world.step();
}
const record={labels:columns(1,true),rows};
const decoded=parseRecord(csv(record));
assert.deepEqual(decoded.labels,record.labels);
assert.equal(decoded.rows.length,rows.length);
rows.forEach((row,i)=>row.forEach((v,j)=>assert.ok(v===decoded.rows[i][j])));
for(const mu of [0,.2,Math.tan(Math.PI/6),1]){
    const incline={...preset('incline'),mu},w=simulation(incline),b=w.bodies[0];
    const a=Math.max(0,incline.g*(.5-mu*Math.cos(Math.PI/6)));
    near(Math.hypot(...forcesOn(b,incline.g).Σ),a);
    for(let i=0;i<480;i++)w.step();near(Math.hypot(b.vx,b.vy),a);
    for(let i=0;i<1000;i++)w.step();near(b.vx,0);near(Math.hypot(...forcesOn(b,incline.g).Σ),0);
}
console.log('PASS: spring forces, 10 s energy and CSV, static threshold, sliding acceleration and stop');
