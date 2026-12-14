import { formulaTree } from '../lib/math-lab.js';

// A row alternates editable text and structures. Empty text between structures
// is a real caret stop, so even a nested expression has a way out on each side.
function row(...items) {
    const parts = [''];
    for (const item of items.flat()) {
        if (typeof item === 'string') parts[parts.length-1] += item;
        else parts.push(item,'');
    }
    return parts;
}

function layout(node) {
    if (node.isParenthesisNode) return row('(',layout(node.content),')');
    if (node.isConstantNode || node.isSymbolNode) return [node.toString()];
    const [left,right] = node.args;
    if (node.isFunctionNode) return node.name === 'sqrt'
        ? row({kind:'root',args:[layout(left)]}) : row(node.name+'(',layout(left),')');
    if (node.fn === 'divide' || node.fn === 'pow') {
        // The fraction bar and raised exponent already group their operands.
        const args = node.args.map(arg => layout(arg.isParenthesisNode ? arg.content : arg));
        return row({kind:node.fn === 'divide' ? 'frac' : 'power',args});
    }
    return right ? row(layout(left),node.op,layout(right)) : row(node.op,layout(left));
}

export function setupVisual(container,t,getField,getSurface) {
    const doc = container.ownerDocument;
    const el = (tag,cls,text='') => {
        const part = doc.createElement(tag);
        part.className = 'vm-'+cls;
        if (text) part.textContent = text;
        return part;
    };
    const panel = el('details','panel');
    const summary = el('summary','title',t('Visual formula editor','可视化公式编辑器'));
    const tools = el('div','buttons'), canvas = el('div','canvas'), actions = el('div','buttons');
    const hint = el('small','hint',t('Click a box or use arrows. Select text to wrap it.','点击格子或用方向键移动，选中文字再套用结构。'));
    const message = el('small','message');
    message.setAttribute('role','status');
    panel.append(summary,tools,canvas,hint,message,actions);
    container.replaceChildren(panel);
    const labels = {
        frac:[t('Numerator','分子'),t('Denominator','分母')],
        root:[t('Radicand','被开方数')],
        power:[t('Base','底数'),t('Exponent','指数')]
    };
    let field, original, surface, prefix, initial, active;
    const inputs = node => [...node.querySelectorAll('input')];
    function size(input) {
        input.style.width = input.value ? `${input.value.length+0.8}ch` : '';
    }
    function render(parts,label=t('Expression','表达式')) {
        const line = el('span','row');
        for (const part of parts) {
            if (typeof part === 'string') {
                const input = el('input',parts.length===1 ? 'slot' : 'gap');
                input.value = part;
                input.placeholder = parts.length===1 ? '□' : ' ';
                input.autocomplete = 'off';
                input.spellcheck = false;
                input.maxLength = 160;
                input.setAttribute('aria-label',label);
                size(input);
                line.append(input);
            } else {
                const block = el('span',part.kind);
                block.dataset.kind = part.kind;
                part.args.forEach((arg,i) => block.append(render(arg,labels[part.kind][i])));
                line.append(block);
            }
        }
        return line;
    }
    function read(line) {
        return [...line.children].map(child => child.tagName==='INPUT' ? child.value : {
            kind:child.dataset.kind,args:[...child.children].map(read)
        });
    }
    function source(parts) {
        return parts.map(part => {
            if (typeof part==='string') return part;
            const [a,b] = part.args.map(source);
            if (part.kind==='root') return `sqrt(${a})`;
            if (part.kind==='frac') return `(${a})/(${b})`;
            return `(${a})^(${b})`;
        }).join('');
    }
    function focus(input,pos=input.value.length) {
        input.focus();
        input.setSelectionRange(pos,pos);
    }
    function reset() {
        field = getField();
        original = field.value;
        surface = getSurface?.() ?? /^\s*z\s*=|\by\b(?!\s*=)/.test(original);
        prefix = original.match(surface ? /^\s*z\s*=\s*/ : /^\s*y\s*=\s*/)?.[0] ?? '';
        const text = original.slice(prefix.length);
        let parts = [text];
        try {
            parts = layout(formulaTree(original,surface));
        } catch { /* Leave unfinished input editable as plain text. */ }
        initial = source(parts);
        canvas.replaceChildren(render(parts));
        message.textContent = '';
        active = canvas.querySelector('.vm-slot') ?? canvas.querySelector('input');
        focus(active);
    }
    panel.ontoggle = () => { if (panel.open) reset(); };
    canvas.addEventListener('focusin',e => { if (e.target.tagName==='INPUT') active = e.target; });
    canvas.oninput = e => { size(e.target); message.textContent = ''; };

    function insert(kind) {
        const {value,selectionStart:start,selectionEnd:end,previousElementSibling:prev,nextElementSibling:next} = active;
        // At the right edge of a structure, / and ^ use that whole structure.
        if (prev && !start && !end && kind!=='root') {
            const base = row({kind:prev.dataset.kind,args:[...prev.children].map(read)});
            const block = render(row({kind,args:[base,['']]})).children[1];
            prev.replaceWith(block);
            focus(block.lastChild.firstChild);
            return;
        }
        let from = start;
        if (start===end && kind!=='root') {
            const atom = value.slice(0,start).match(/(?:[a-zπ]+|\d*\.?\d+)$/i);
            if (atom) from -= atom[0].length;
        }
        const selected = value.slice(from,end);
        const args = [[selected]];
        if (kind!=='root') args.push(['']);
        const left = value.slice(0,from), right = value.slice(end);
        const multiplyLeft = /[\wπ)]$/.test(left) || (!left && prev);
        const multiplyRight = /^[\wπ(]/.test(right) || (!right && next);
        const replacement = render([left+(multiplyLeft ? '*' : ''),{kind,args},
            (multiplyRight ? '*' : '')+right],active.getAttribute('aria-label'));
        const block = replacement.children[1];
        active.replaceWith(...replacement.children);
        focus(inputs(block)[selected && args.length===2 ? 1 : 0]);
    }
    function move(direction) {
        const slots = inputs(canvas);
        const next = slots[slots.indexOf(active)+direction];
        if (next) focus(next,direction===1 ? 0 : next.value.length);
    }
    canvas.onkeydown = event => {
        if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const {key} = event;
        const {selectionStart:a,selectionEnd:b,value} = active;
        if (key==='Backspace' && !a && !b) {
            const block = active.closest('[data-kind]');
            if (block && inputs(block).every(input=>!input.value)) {
                const left = block.previousElementSibling, right = block.nextElementSibling;
                const pos = left.value.length;
                left.value += right.value;
                block.remove();
                right.remove();
                if (left.parentElement.childElementCount===1) {
                    left.className = 'vm-slot';
                    left.placeholder = '□';
                }
                size(left);
                focus(left,pos);
            } else move(-1);
        } else if (key==='ArrowLeft' && a===b && !a) move(-1);
        else if (key==='ArrowRight' && a===b && b===value.length) move(1);
        else if (key==='ArrowUp' || key==='ArrowDown') {
            const block = active.closest('.vm-frac,.vm-power');
            if (!block) return;
            const index = (key==='ArrowUp') === (block.dataset.kind==='power') ? 1 : 0;
            const target = block.children[index];
            if (target.contains(active)) return;
            const input = target.querySelector('.vm-slot') ?? target.querySelector('input');
            focus(input,Math.min(a,input.value.length));
        } else if (key==='/' || key==='^') insert(key==='/' ? 'frac' : 'power');
        else if (key==='Enter') apply();
        else return;
        event.preventDefault();
    };
    function unchanged() {
        return field.isConnected && !field.disabled && !field.readOnly && field===getField()
            && field.value===original && (!getSurface || surface===getSurface());
    }
    function apply() {
        const conflict = t('The target changed. Reload before applying.','目标或原公式已更改，请重新载入。');
        if (!unchanged()) { message.textContent = conflict; return; }
        const draft = source(read(canvas.firstElementChild));
        const value = draft===initial ? original : prefix+draft;
        if (value.length>Math.min(160,field.maxLength<0 ? 160 : field.maxLength)) {
            message.textContent = t('Formula too long. Shorten it first.','公式过长，请先缩短。');
            return;
        }
        try { formulaTree(value,surface); }
        catch {
            message.textContent = t('Fill every box and check the expression.','请填满各格并检查公式。');
            return;
        }
        if (value!==original) {
            const send = type => field.dispatchEvent(new doc.defaultView.InputEvent(type,{
                bubbles:true,cancelable:type==='beforeinput',inputType:'insertReplacementText',data:value
            }));
            if (!send('beforeinput')) { message.textContent = t('Edit cancelled.','更改已取消。'); return; }
            if (!unchanged()) { message.textContent = conflict; return; }
            field.value = value;
            send('input');
        }
        panel.open = false;
        field.focus({preventScroll:true});
    }
    function button(parent,text,title,action) {
        const control = el('button','button',text);
        control.type = 'button';
        control.title = title;
        control.setAttribute('aria-label',title);
        control.onclick = action;
        parent.append(control);
    }
    button(tools,'□/□',t('Fraction','分式'),()=>insert('frac'));
    button(tools,'√',t('Square root','平方根'),()=>insert('root'));
    button(tools,'xⁿ',t('Power','乘方'),()=>insert('power'));
    button(tools,'←',t('Previous box','上一格'),()=>move(-1));
    button(tools,'→',t('Next box','下一格'),()=>move(1));
    const clear = t('Clear','清空'), reload = t('Reload','重新载入'), save = t('Apply','应用');
    button(actions,clear,clear,()=>{
        canvas.replaceChildren(render(['']));
        message.textContent = '';
        focus(canvas.querySelector('input'));
    });
    button(actions,reload,reload,reset);
    button(actions,save,save,apply);
}
