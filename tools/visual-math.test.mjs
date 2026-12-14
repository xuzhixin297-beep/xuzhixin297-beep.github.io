import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { setupVisual } from '../src/scripts/visual-math.js';
import { formula } from '../src/lib/math-lab.js';

async function editor(text, surface=false) {
    const {window} = new JSDOM('<input id="a" maxlength="160"><input id="b"><div></div>');
    const doc = window.document;
    const $ = selector => doc.querySelector(selector);
    const field = $('#a');
    field.value = text;
    let target = field;
    setupVisual($('div'), en=>en, ()=>target, ()=>surface);
    const panel = $('details');
    const ready = new Promise(resolve=>panel.addEventListener('toggle',resolve,{once:true}));
    panel.open = true;
    await ready;
    const click = name=>$(`button[aria-label="${name}"]`).click();
    const key = key=>doc.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    function type(value) {
        doc.activeElement.value = value;
        doc.activeElement.dispatchEvent(new window.Event('input',{bubbles:true}));
    }
    return {field,doc,$,panel,click,key,type,switchField:()=>{target=$('#b');}};
}

test('navigate a nested root, fraction and power and apply as one undoable edit', async()=>{
    const {field,doc,$,panel,key,type,click} = await editor('y = sqrt((x+1)/(x^2))');
    const events = [];
    for (const name of ['beforeinput','input']) field.addEventListener(name,e=>events.push([e.type,e.bubbles,field.value]));
    assert.equal($('.vm-root .vm-frac .vm-power [aria-label=Exponent]').value,'2');
    $('[aria-label=Numerator]').focus();
    key('ArrowDown');
    assert.equal(doc.activeElement.value,'x');
    key('ArrowUp');
    assert.equal(doc.activeElement.value,'2');
    type('3');
    assert.equal(field.value,'y = sqrt((x+1)/(x^2))');
    click('Apply');
    assert.equal(panel.open,false);
    assert.equal(formula(field.value,false)(2),Math.sqrt(3/8));
    assert.deepEqual(events,[['beforeinput',true,'y = sqrt((x+1)/(x^2))'],['input',true,field.value]]);
});

test('create nested structures from an empty draft and switch slots horizontally',async()=>{
    const {doc,field,click,type,key} = await editor('');
    click('Fraction');
    type('x');
    key('ArrowRight');
    assert.equal(doc.activeElement.getAttribute('aria-label'),'Denominator');
    click('Square root');
    type('x');
    key('^');
    type('2');
    key('ArrowLeft'); // native text movement is not simulated by jsdom
    doc.activeElement.setSelectionRange(0,0);
    key('ArrowLeft');
    assert.equal(doc.activeElement.getAttribute('aria-label'),'Base');
    click('Apply');
    assert.equal(formula(field.value,false)(-3),-1);
});

test('remove an empty template and wrap a complete fraction in a power',async()=>{
    const {field,$,click,type,key} = await editor('');
    click('Square root');
    key('Backspace');
    assert.equal($('.vm-root'),null);
    click('Fraction');
    type('x');
    key('ArrowRight');
    type('2');
    key('ArrowRight');
    key('^');
    type('3');
    assert.ok($('.vm-power .vm-frac'));
    click('Apply');
    assert.equal(formula(field.value,false)(6),27);
});

test('prevent stale field, changed original and cancelled or racing beforeinput writes',async()=>{
    for (const mode of ['switch','change','cancel','race']) {
        const {field,click,type,switchField,panel} = await editor('x');
        type('x+1');
        if (mode==='switch') switchField();
        if (mode==='change') field.value = 'a';
        if (mode==='cancel') field.addEventListener('beforeinput',e=>e.preventDefault());
        if (mode==='race') field.addEventListener('beforeinput',()=>{field.value='a';});
        click('Apply');
        assert.equal(field.value,['change','race'].includes(mode)?'a':'x');
        assert.equal(panel.open,true);
    }
});

test('surface, invalid drafts, length checks and no-op preserve the source',async()=>{
    const text = 'z = sqrt(x^2+y^2)';
    const {field,click,type,panel} = await editor(text,true);
    click('Clear');
    for (const draft of ['danger(x)','1+'.repeat(81)+'1','sqrt()']) {
        type(draft);
        click('Apply');
        assert.equal(panel.open,true);
        assert.equal(field.value,text);
    }
    click('Reload');
    click('Apply');
    assert.equal(panel.open,false);
    assert.equal(field.value,text);
});
