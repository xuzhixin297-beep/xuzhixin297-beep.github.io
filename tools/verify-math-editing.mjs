import assert from 'node:assert/strict';
import {editHistory,rowLimit} from '../src/scripts/math-editing.js';
import {rowOptions} from '../src/lib/math-row-options.js';
const history=editHistory();
const rows=Array.from({length:rowLimit},(_,i)=>({text:`x+${i}`,note:'test',folder:'A'}));
history.record(rows);
assert.equal(history.undo,false);
for(let i=1;i<=100;i++) {
    rows[9].text=`k=${i}`;
    history.record(rows,'animation',i*80);
}
assert.equal(history.step(false)[9].text,'x+9');
assert.equal(history.undo,false);
assert.deepEqual(history.step(true),rows);
const fewer=history.step(false).slice(0,10);
history.record(fewer);
assert.equal(history.redo,false);
assert.equal(history.step(false).length,rowLimit);
history.clear();
assert.equal(history.step(true),undefined);
assert.deepEqual(rowOptions({folder:'分组',note:'观察',html:'unsafe'}),{folder:'分组',note:'观察'});
console.log('PASS dynamic rows, grouped playback history, redo invalidation, project isolation and metadata');
