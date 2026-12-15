import { hints } from '../lib/math-objects.js';
import { planePoints } from '../lib/math-plane.js';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { formulaTex } from '../lib/math-lab.js';

export function setupKeypad(lab, inputs, t) {
    const first = inputs[0];
    const $ = selector => lab.querySelector(selector);
    const keys = $('#keys'), preview = $('#preview'), tip = $('#key-tip');
    const banks = [...keys.querySelectorAll('.banks [aria-pressed]')];
    const pads = keys.querySelectorAll('.pad:not(.tools)');
    const labels = {
        '↶':t('Undo','撤销'), '↷':t('Redo','重做'), '⌫':t('Backspace','退格'),
        '←':t('Move left','左移'), '→':t('Move right or enter denominator','右移或进入分母'),
        '√':t('Square root','平方根'), '□/□':t('Fraction','分式'), 'x²':t('Square','平方'),
        'xⁿ':t('Power','乘方'), '( )':t('Parentheses','括号')
    };
    for (const button of keys.querySelectorAll('[data-key]')) {
        const label = labels[button.dataset.key];
        if (label) button.setAttribute('aria-label',button.title = label);
    }
    banks.forEach((button,i) => button.onclick = () => {
        banks.forEach((tab,j) => {
            tab.setAttribute('aria-pressed',String(i===j));
            pads[j].hidden = i!==j;
        });
    });
    let field = first, surface = false, paired = false, lastPreview;
    const history = new Map();
    const snapshot = () => [field.value,field.selectionStart,field.selectionEnd];
    function reset() {
        field = first;
        for (const input of inputs) history.set(input,{undo:[],redo:[]});
    }
    function remember(state) {
        const {undo,redo} = history.get(field);
        undo.push(state);
        if (undo.length > 80) undo.shift();
        redo.length = 0;
    }
    function refresh(mode,compare) {
        surface = !!mode;
        paired = compare;
        if (!paired || field.closest('.curve').hidden) field = first;
        const kind = field.dataset.kind;
        const variableKey = ({point:',',vector:',',vector3:',',parametric:'t',parametric3:'u',spherical:'θ',cylindrical:'θ',complex:'i',polar:'θ'})[kind] ?? 'x';
        for (const key of [pads[0].children[0],pads[1].children[16]]) key.textContent = key.dataset.key = variableKey;
        const third=pads[2]?.children[3];
        if(third) third.textContent=third.dataset.key=surface?'z':'<';
        const rich=field.hidden;
        preview.hidden=rich;
        $('#visual').hidden = rich || kind!=='function';
        const variable = pads[0].children[4];
        variable.textContent = variable.dataset.key = ({implicit:'y',inequality:'y',parametric:',',parametric3:'v',spherical:'φ',cylindrical:'z'})[kind] ?? (surface ? 'y' : 'e');
        const {undo,redo} = history.get(field);
        $('[data-key="↶"]').disabled = !undo.length;
        $('[data-key="↷"]').disabled = !redo.length;
        if (rich) {
            $('[data-key="↶"]').disabled = !field.editor.field.canUndo();
            $('[data-key="↷"]').disabled = !field.editor.field.canRedo();
            return;
        }
        if (kind!=='function') {
            preview.textContent = hints[kind] ?? field.value;
            if (kind==='complex' || kind==='vector') {
                try {
                    const {x:[,x],y:[,y]} = planePoints(kind,field.value,+$('#param').value,+$('#param-b').value);
                    const fmt = n => Number(n.toPrecision(4));
                    const length = Math.hypot(x,y);
                    const value = kind==='vector' ? '('+fmt(x)+', '+fmt(y)+')' : fmt(x)+(y<0?' − ':' + ')+fmt(Math.abs(y))+'i';
                    preview.textContent = value+' · '+(kind==='vector'?'|v|':'|z|')+' = '+fmt(length)+(length?' · '+fmt(Math.atan2(y,x)*180/Math.PI)+'°':'');
                } catch {
                    preview.textContent = kind==='vector' ? hints.vector : 'z = Re + Im·i';
                }
            }
            lastPreview = undefined;
            tip.textContent = preview.textContent;
            return;
        }
        const name = surface ? 'z' : !paired ? 'y' : 'y_'+(inputs.indexOf(field)+1);
        const id = name+':'+field.value;
        if (id !== lastPreview) {
            lastPreview = id;
            try {
                katex.render(`${name} = ${formulaTex(field.value,surface)}`,preview,{displayMode:false});
            } catch {
                preview.textContent = field.value.replaceAll('()', '(□)') || t('Try x, then x².','试试先按 x，再按 x²。');
            }
        }
        const prefix = paired ? (surface?'z':'y')+(inputs.indexOf(field)+1)+' · ' : '';
        tip.textContent = prefix + (field.value.includes(')/()')
            ? t('Fill the numerator, then press → to enter the denominator.','填好分子后按 → 进入分母。')
            : t('Select text to wrap it. → exits parentheses. Close to type on your phone.','选中内容再按函数键即可套用。按 → 跳出括号，收起后可用手机键盘。'));
    }
    function register(input) {
        if (!inputs.includes(input)) inputs.push(input);
        history.set(input,{undo:[],redo:[]});
        input.inputMode=keys.hidden?'text':'none';
        input.onfocus = () => { field = input; refresh(surface,paired); };
        input.onbeforeinput = () => { field = input; remember(snapshot()); };
    }
    inputs.forEach(register);
    function show(open) {
        keys.hidden = !open;
        $('#keyboard-toggle').setAttribute('aria-expanded',String(open));
        for (const input of inputs) input.inputMode = open ? 'none' : 'text';
        if (open) {
            const target=field.hidden?field.editor.field:field;
            target.focus({preventScroll:true});
            target.scrollIntoView({block:'nearest',container:'nearest'});
            lab.querySelector('.desk').scrollIntoView({block:'center'});
        }
    }
    keys.onmousedown = event => { if (event.target.closest('button')) event.preventDefault(); };
    keys.addEventListener('click',event => {
        const key = event.target.closest('[data-key]')?.dataset.key;
        if (!key) return;
        if (field.hidden) return field.editor.press(key);
        if (event.detail) field.focus({preventScroll:true});
        const state = snapshot();
        const [text,start,end] = state;
        const selected = text.slice(start,end), left = text.slice(0,start), right = text.slice(end);
        if (key==='←' || key==='→') {
            const pos = key==='←' ? (selected ? start : Math.max(0,start-1))
                : selected ? end : end+(right.startsWith(')/(') ? 3 : 1);
            field.setSelectionRange(pos,pos);
            return;
        }
        if (key==='↶' || key==='↷') {
            const {undo,redo} = history.get(field);
            const [from,to] = key==='↶' ? [undo,redo] : [redo,undo];
            if (!from.length) return;
            to.push(state);
            const [value,a,b] = from.pop();
            field.value = value;
            field.setSelectionRange(a,b);
        } else {
            let insert = ({'×':'*','÷':'/','−':'-'})[key] ?? key;
            let a = start, b = end, back = 0;
            if (key==='clear') {
                a = 0; b = text.length; insert = '';
            } else if (key==='⌫') {
                insert = '';
                if (!selected && left.endsWith('(') && right.startsWith(')')) {
                    a -= left.match(/(?:[a-z]+\d*)?\($/)[0].length;
                    b++;
                } else if (!selected) a = Math.max(0,start-1);
            } else if (key==='x²' || key==='xⁿ') {
                const base = selected ? `(${selected})` : /[\wπθ)]$/.test(left) ? '' : field.dataset.kind==='polar'?'θ':field.dataset.kind==='function'?'x':'';
                insert = base+(key==='x²' ? '^2' : '^()');
                back = key==='xⁿ' ? 1 : 0;
            } else {
                if (key==='□/□') {
                    insert = `(${selected})/()`;
                    back = selected ? 1 : 4;
                } else if (key==='( )' || key==='√' || /^[a-z]{2,}\d*$/.test(key)) {
                    const fn = key==='( )' ? '' : key==='√' ? 'sqrt' : key;
                    insert = `${fn}(${selected})`;
                    back = selected ? 0 : 1;
                }
                if (/[\wπθ)]$/.test(left) && /^[a-zπθ(]/.test(insert) || /[a-zπθ)]$/.test(left) && /^\d/.test(insert)) insert = '*'+insert;
            }
            if (text.length+insert.length-(b-a)>field.maxLength) {
                tip.textContent = t('160 characters max. Delete some text first.','最多 160 个字符，请先删减公式。');
                return;
            }
            if (text.slice(a,b)===insert) return;
            remember(state);
            field.setRangeText(insert,a,b,'end');
            const pos = a+insert.length-back;
            field.setSelectionRange(pos,pos);
        }
        field.dispatchEvent(new Event('input',{bubbles:true}));
    });
    return {register,reset,refresh,show,active:()=>field};
}
