import assert from 'node:assert/strict';
import {fitTime} from '../src/scripts/track-analysis.js';
import {interval,measurementError} from '../src/lib/experiment-analysis.js';
for(const origin of [0,119]){
 const rows=Array.from({length:61},(_,i)=>{const t=origin+i/60;return [t,4+5*t-4.9*t*t]});
 const fit=fitTime(rows,2);
 for(const [actual,expected] of [[fit.a,-4.9],[fit.b,5],[fit.c,4],[fit.rmse,0]])assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
 assert.equal(fitTime(rows.slice(0,2),2),null);
}
const line=[[0,2],[1,5],[2,8]];
assert.equal(fitTime(line,1).b,3);
assert.deepEqual(interval(line,0,1,2,0),{slope:3,area:-10});
assert.equal(measurementError(5,0).percent,null);
console.log('PASS linear and late quadratic fits, reversed integration and zero reference');
