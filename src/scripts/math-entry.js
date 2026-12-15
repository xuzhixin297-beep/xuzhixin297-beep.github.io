import { MathfieldElement, convertAsciiMathToLatex, convertLatexToAsciiMath } from 'mathlive';
import 'mathlive/fonts.css';
import { natural } from '../lib/math-input.js';

MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
const ascii = latex => convertLatexToAsciiMath(latex).replace(/\s+/g,'').replaceAll('⋅','*').replaceAll('theta','θ').replaceAll('phi','φ');
const commands = {'←':'moveToPreviousChar','→':'moveToNextChar','⌫':'deleteBackward','↶':'undo','↷':'redo'};
export function mathEntry(input,t,next) {
    const field = new MathfieldElement();
    field.mathVirtualKeyboardPolicy = 'manual';
    field.smartSuperscript = true;
    field.setAttribute('aria-label',t('Expression','表达式')+' '+(input.closest('.curve').querySelector('[role=alert]').id.slice(3)*1+1));
    field.setAttribute('aria-describedby',input.getAttribute('aria-describedby'));
    input.after(field);
    let last;
    // Only write to MathLive on an external change, never during a caret edit.
    function sync(plain) {
        if (!plain && last!==input.value) {
            const text=natural(input.value).replace(/\s+/g,'');
            try {
                const latex=convertAsciiMathToLatex(text);
                if (natural(ascii(latex))!==text || /[{}\\]/.test(text)) plain=true;
                else {
                    field.setValue(latex,{silenceNotifications:true});
                    last=input.value;
                }
            } catch { plain=true; }
        }
        field.hidden=plain;
        input.hidden=!plain;
    }
    field.addEventListener('focus',()=>input.onfocus());
    function commit() {
        if (field.hidden || input.closest('.curve').hidden) return;
        const source=ascii(field.value);
        if (source.length>input.maxLength) {
            field.executeCommand('undo');
            return;
        }
        if(last===source && input.value===source) return;
        last=input.value=source;
        input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    field.addEventListener('input',commit);
    // Keep brace syntax literal: MathLive otherwise treats braces as TeX grouping.
    function literal(event,text) {
        if (event.isComposing || !/[{｛]/.test(text) || /[\\\r\n]/.test(text)) return;
        const [start,end]=field.selection.ranges[0];
        if (end!==field.lastOffset || (start!==end && start!==0)) return;
        const value=(start===0?'':ascii(field.value))+text;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (value.length>input.maxLength) return;
        input.value=value;
        sync(true);
        input.focus();
        input.setSelectionRange(value.length,value.length);
        input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    field.addEventListener('paste',e=>literal(e,e.clipboardData?.getData('text/plain')||''),true);
    field.addEventListener('keydown',e=>literal(e,e.key),true);
    for (const control of [field,input]) control.addEventListener('keydown',event=>{
        if (event.key==='Enter' && !event.isComposing) { event.preventDefault(); if(control===field) commit(); next(); }
    });
    function press(key) {
        field.focus();
        if (key==='clear') { field.select(); field.executeCommand('deleteBackward'); }
        else if (key==='÷') field.executeCommand(['typedText','/']);
        else if (commands[key]) field.executeCommand(commands[key]);
        else {
            const templates={'□/□':'\\frac{#0}{#?}','√':'\\sqrt{#0}','x²':'^{2}','xⁿ':'^{#?}','( )':'\\left(#0\\right)','×':'\\cdot','−':'-',π:'\\pi',θ:'\\theta',φ:'\\phi'};
            field.insert(templates[key] ?? (/^[a-z]{2,}\d*$/.test(key)?`\\operatorname{${key}}(#0)`:key),{format:'latex'});
        }
    }
    return {field,sync,press};
}
