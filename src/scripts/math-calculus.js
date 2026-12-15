import '../styles/math-calculus.css';
import { calculusState, limits, methods, modes, riemann, secant, taylor, evaluateTaylor } from '../lib/math-calculus.js';

const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(7)):'—';
const line={type:'scatter',mode:'lines',showlegend:false,hoverinfo:'skip'};
const blue='#0d9488', orange='#ec8524';

export function setupCalculus({lab,t,current,update}) {
    const host=lab.querySelector('#calculus-lab');
    function add(parent,tag,text='') {
        const element=document.createElement(tag);
        element.textContent=text; parent.append(element); return element;
    }
    const panel=add(host,'div'); panel.className='calc-panel';
    const fields={}, labels={};
    let state=calculusState();
    function field(key,title,type,choices=[]) {
        const label=labels[key]=add(panel,'label');
        const caption=add(label,'span',title);
        const input=fields[key]=add(label,type==='select'?'select':'input');
        input.id=`calc-${key}`;
        if (type==='select') {
            for (const [value,text] of choices) add(input,'option',text).value=value;
        } else {
            const [min,max]=limits[key];
            Object.assign(input,{type,min,max,step:type==='number' ? 'any' : key==='h' ? 0.001 : 1});
        }
        if (type==='range') input.readout=add(caption,'strong');
        input[type==='select'?'onchange':'oninput']=()=>{
            const value=['mode','method'].includes(key)?input.value:Number(input.value);
            if (input.value!=='' && input.validity.valid) state=calculusState({...state,[key]:value});
            sync(); update();
        };
    }
    const names=[t('Left','左端点'),t('Right','右端点'),t('Midpoint','中点'),t('Trapezoid','梯形')];
    const titles=[t('Off','关闭'),t('Riemann sums','黎曼和'),t('Secant → tangent','割线 → 切线'),t('Taylor polynomial','泰勒展开')];
    field('mode',t('Experiment','实验'),'select',modes.map((key,i)=>[key,titles[i]]));
    field('row',t('Function','函数'),'select');
    field('method',t('Draw','绘制'),'select',methods.map((key,i)=>[key,names[i]]));
    field('from',t('From','下限'),'number'); field('to',t('To','上限'),'number');
    field('n',t('Intervals n','分段数 n'),'range');
    field('center',t('Center c','中心 c'),'number');
    field('h',t('Step h','增量 h'),'range');
    field('order',t('Order n','阶数 n'),'range');
    const actions=add(panel,'div'); actions.className='calc-actions';
    for (const [text,fn] of [['−h',h=>-h],['h / 2',h=>Math.trunc(h*500)/1000],['h = 0',()=>0]]) {
        const button=add(actions,'button',text); button.type='button';
        button.onclick=()=>{ fields.h.value=fn(state.h); fields.h.oninput(); };
    }
    const result=add(panel,'output'); result.id='calc-result'; result.setAttribute('aria-live','polite');
    const note=add(panel,'small');
    function sync() {
        const {mode}=state;
        for (const [key,input] of Object.entries(fields)) {
            labels[key].hidden=key!=='mode' && !(mode!=='off' && key==='row') && !({
                riemann:['from','to','method','n'], secant:['center','h'], taylor:['center','order']
            }[mode]?.includes(key));
            if (input.readout) input.readout.textContent=` = ${fmt(state[key])}`;
        }
        actions.hidden=mode!=='secant'; result.hidden=note.hidden=mode==='off';
    }
    function restore(value) {
        state=calculusState(value);
        state.h=Math.round(state.h*1000)/1000;
        for (const [key,input] of Object.entries(fields)) input.value=state[key];
        result.textContent=note.textContent=''; sync();
    }
    function message(text) { result.textContent=text; return []; }
    function traces() {
        const {resolved,rows,r,surface}=current();
        if (surface || state.mode==='off') return [];
        const options=[];
        resolved.forEach((row,i)=>{
            if (row.visible && !row.error && typeof row.relation?.explicit==='function') options.push([i+1,`#${i+1} ${rows[i].text}`]);
        });
        const select=fields.row;
        if (select.length!==options.length || options.some(([id,text],i)=>+select.options[i].value!==id || select.options[i].textContent!==text)) {
            select.replaceChildren();
            for (const [id,text] of options) add(select,'option',text).value=id;
        }
        select.disabled=!options.length; note.textContent='';
        if (!options.length) return message(t('Show a function y = f(x) first.','请先显示显式函数 y = f(x)。'));
        if (!options.some(([id])=>id===state.row)) state.row=options[0][0];
        select.value=state.row;
        for (const [key,input] of Object.entries(fields)) {
            if (!labels[key].hidden && input.type==='number' && (!input.validity.valid || input.value==='')) return message(t('Enter a number from −10000 to 10000.','请输入 −10000 到 10000 之间的数。'));
        }
        const f=resolved[state.row-1].relation.explicit;
        const {mode,method,from,to,n,center:c,h,order}=state;
        if (mode==='riemann') {
            const data=riemann(f,from,to,n,method);
            if (!data) return message(t('Undefined sample. Try a continuous interval.','采样值无效，请改用连续区间。'));
            const {x,y,sums,reference}=data;
            result.textContent=[`${t('Reference ∫','参考积分 ∫')} ≈ ${fmt(reference)}`,...methods.map((key,i)=>`${key===method?'▸ ':''}${names[i]} ≈ ${fmt(sums[key])}`),`|Δ| ≈ ${fmt(reference===null?null:Math.abs(sums[method]-reference))}`].join('\n');
            note.textContent=reference===null?t('Unreliable reference. Check for breaks.','参考积分不可靠，请检查间断点。'):t('Signed sums. |Δ| compares the drawn rule to numerical integration.','带符号求和。|Δ| 为所绘方法与数值积分之差的绝对值。');
            return [{...line,x,y,fill:'toself',fillcolor:'rgba(13,148,136,.18)',line:{color:blue,width:1}}];
        }
        const marker=(x,y)=>({...line,mode:'markers',x,y,marker:{size:9,color:orange}});
        if (mode==='secant') {
            const data=secant(f,c,h);
            if (!data) return message(t('Check f(c) and f(c+h). Change c or h.','请检查 f(c) 与 f(c+h)，调整 c 或 h。'));
            const {y,other,quotient,tangent}=data;
            result.textContent=`f′(c) = lim (h → 0) [f(c+h) − f(c)] / h\n${t('Secant','割线斜率')} ≈ ${fmt(quotient)}\nf′(c) ≈ ${fmt(tangent)}`;
            note.textContent=tangent===null?t('No reliable two-sided derivative. Try another c.','无法可靠估计双侧导数，请更换中心。'):t('Shrink |h|. The dashed tangent estimates the limit, not division by zero.','减小 |h|，观察割线趋近虚线切线。h = 0 时差商无定义。');
            const traces=[];
            for (const [m,color,dash] of [[quotient,blue,'solid'],[tangent,orange,'dash']]) {
                if (m===null) continue;
                const span=Math.max(Math.abs(h),r*.35), x=[c-span,c+span];
                traces.push({...line,x,y:x.map(u=>y+m*(u-c)),line:{color,dash,width:2}});
            }
            return [...traces,marker(h?[c,c+h]:[c],h?[y,other]:[y])];
        }
        const coeffs=taylor(f,c,order);
        if (!coeffs) return message(t('Unstable expansion. Try a smoother point or lower order.','展开不稳定，请选择更光滑的点或降低阶数。'));
        const x=Array.from({length:201},(_,i)=>c+Math.min(r,3)*(i-100)/100);
        const y=x.map(u=>evaluateTaylor(coeffs,u-c));
        const scale=Math.max(...coeffs.map(Math.abs));
        const terms=[];
        coeffs.forEach((v,k)=>{
            if (Math.abs(v)<=scale*1e-10) return;
            const sign=terms.length ? (v<0?' − ':' + ') : (v<0?'−':'');
            const power=k===0?'':k===1?'u':`u^${k}`;
            const magnitude=fmt(Math.abs(v));
            terms.push(`${sign}${power && magnitude==='1'?'':magnitude}${power}`);
        });
        result.textContent=`u = x − (${fmt(c)})\nT${order}(x) ≈ ${terms.join('') || '0'}`;
        note.textContent=t('Dashed: local polynomial with numerical coefficients. Accuracy may drop away from c.','虚线为数值估算的局部多项式，远离中心时误差可能增大。');
        return [{...line,x,y,line:{color:orange,dash:'dash',width:2.5}},marker([c],[coeffs[0]])];
    }
    restore();
    return {traces,snapshot:()=>({...state}),restore};
}
