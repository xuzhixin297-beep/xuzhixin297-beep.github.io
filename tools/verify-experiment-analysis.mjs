import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { interval, measurementError, previousCurve } from '../src/lib/experiment-analysis.js';
import { columns, csv, parseRecord } from '../src/lib/physics-record.js';
import { plot } from '../src/scripts/experiment-plot.js';

const rows = [[0, 1], [1, 3], [3, 7]];
assert.deepEqual(interval(rows, 0, 1, 0, 2), { slope: 2, area: 12 });
assert.deepEqual(interval(rows, 0, 1, 2, 0), { slope: 2, area: -12 });
assert.deepEqual(interval(rows, 0, 1, 1, 1), { slope: null, area: 0 });
assert.deepEqual(interval([[0,1],[2,2],[0,3]], 0, 1, 0, 2), { slope: null, area: -2 });
assert.deepEqual(measurementError(-3, -2), { absolute: 1, percent: 50 });
assert.deepEqual(measurementError(3, 0), { absolute: 3, percent: null });
const spring = { labels: columns(2, true), rows: [Array(23).fill(0)] };
assert.equal(previousCurve(spring, 't (s)', 'B x (m)').iy, 12);
assert.equal(previousCurve(spring, 't (s)', 'C x (m)'), null);

const { window } = new JSDOM();
Object.assign(globalThis, { document: window.document, Option: window.Option });
const strokes = [];
window.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect(){ strokes.length = 0; }, beginPath(){}, setLineDash(){}, fill(){}, fillText(){},
    stroke(){ strokes.push(this.strokeStyle); }, moveTo(){},
    lineTo(x,y){ assert.ok(Number.isFinite(x) && Number.isFinite(y)); },
    arc(x,y){ this.lineTo(x,y); }
});
for (const zh of [false,true]) {
    const host = document.createElement('div');
    const draw = plot(host, (en,cn)=>zh ? cn : en);
    const $ = s=>host.querySelector(s);
    const sample = (t,v)=>[t,0,0,0,0,v,0,0,0,0,0];
    const live = { labels: columns(1), rows: [sample(0,1)] };
    draw(live);
    const [x,y,y2,y3] = host.querySelectorAll('select');
    const [a,b,theory] = host.querySelectorAll('input');
    const panel = $('details'), compare = $('[data-compare]'), canvas = $('canvas');
    assert.equal(host.querySelectorAll('select').length,4);
    assert.equal(host.querySelectorAll('small').length,1);
    assert.equal(panel.open,false);
    assert.equal(y.selectedIndex,5);
    panel.open=true; panel.ontoggle();
    assert.ok(compare.disabled);
    assert.match($('[data-result]').textContent,zh ? /无定义/ : /undefined/);
    live.rows.push(sample(1,3),sample(3,7)); draw(live);
    assert.equal(b.value,'3');
    assert.match($('[data-result]').textContent, /: 12 /);
    canvas.getBoundingClientRect=()=>({left:10,top:20,width:450,height:290});
    canvas.onclick({clientX:204,clientY:193});
    canvas.onclick({clientX:98,clientY:266});
    assert.equal(a.value,'2'); assert.equal(b.value,'1');
    live.rows.push(sample(4,9)); draw(live);
    assert.equal(b.value,'1');
    theory.value='0'; theory.oninput();
    assert.ok(strokes.includes('#be185d'));
    assert.match($('[data-error]').textContent, zh ? /无定义/ : /undefined/);
    theory.value='1e16'; theory.oninput();
    assert.ok(!strokes.includes('#be185d'));
    $('[data-reset]').click(); assert.equal(b.value,'4');
    theory.value='6'; theory.oninput();
    assert.match($('[data-error]').textContent,/50%/);
    draw(parseRecord(csv(spring)));
    assert.equal(theory.value,'');
    assert.deepEqual([x.selectedIndex,y.selectedIndex,y2.value,y3.value],[0,6,'11','8']);
    const title = $('small').textContent;
    assert.ok(title.includes('A Es (J)') && title.includes('A E (J)'));
    live.rows.length=0;
    compare.click();
    assert.ok(strokes.includes('#64748b'));
    assert.equal($('small').textContent,title);
    assert.match($('[data-status]').textContent,/4 /);
    y.selectedIndex=11; y.onchange();
    assert.ok(compare.disabled && !strokes.includes('#64748b'));
    y.selectedIndex=6; y.onchange();
    assert.ok(strokes.includes('#64748b'));
    panel.open=false; panel.ontoggle();
    assert.equal(canvas.onclick,null);
    assert.ok(!strokes.includes('#64748b'));
}
window.close();
console.log('Experiment analysis: numeric checks and bilingual plot interactions passed.');
