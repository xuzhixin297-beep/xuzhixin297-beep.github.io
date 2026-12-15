import '../styles/experiment-plot.css';
import { setupGuide } from './math-guide.js';
import { setupMathImport } from './math-import.js';
import '../styles/math-import.css';
import { setupCalculus } from './math-calculus.js';
import { setupSurfaces } from './math-surfaces.js';
import { setupLocus, trailSeries } from './math-locus.js';
import { setupProbe } from './math-probe.js';
import '../styles/math-explore.css';
import { rowLimit, setupEditing } from './math-editing.js';
import { setupDrawing } from './math-drawing.js';
import '../styles/math-drawing.css';
import '../styles/math-options.css';
import { rowControls } from './math-row-controls.js';
import { freePoint } from '../lib/math-row-options.js';
import { samples as examples, names, geometry, lessonRows } from '../lib/math-objects.js';
import { mathEntry } from './math-entry.js';
import { resolveSpaceRows } from '../lib/math-space-input.js';
import { graphAxes, planeWindow, samplingWindow, spaceGuides, spaceRadius } from '../lib/math-viewport.js';
import { resolveRows, missingParameters } from '../lib/math-symbols.js';
import { removeVectorRow } from '../lib/math-vectors.js';
import { pointHandles } from './math-handles.js';
import { solutions } from '../lib/math-solutions.js';
import { setupVisual } from './visual-math.js';
import './visual-math.css';
import { setupMotion } from './math-motion.js';
import { setupStorage } from './math-storage.js';
import { setupKeypad } from './math-keypad.js';
import { implicitSurface, sample, formula, slope, integral } from '../lib/math-lab.js';

const lab = document.querySelector('#lab');
const $ = selector => lab.querySelector(selector);
const zh = location.pathname.startsWith('/zh-cn/');
const t = (en,cn) => zh ? cn : en;
if (zh) lab.querySelectorAll('[data-cn]').forEach(el => el.textContent = el.dataset.cn);
const chart = $('#chart'), expr = $('#expr'), slider = $('#param'), radius = $('#radius');
const status = $('#status');
const modes = lab.querySelectorAll('.modes button');
const offset = $('#param-b'), save = $('#save');
const defaults = ['sin(a*x+b)','cos(a*sqrt(x^2+y^2)+b)'];
const colors = ['#159c91','#e67d32','#9a74ee','#d74c82','#398ad8','#91a126','#be7041','#818da1'];
const curve = (text,index,kind='function') => ({text,kind,color:colors[index%colors.length],visible:true});
const drafts = defaults.map(text => ({rows:[curve(text,0)],a:'1',b:'0',r:'5'}));
const template=$('.curve').cloneNode(true);
const rowView=el=>({
    el, input:el.querySelector('[type=text]'), swatch:el.querySelector('.swatch'),
    toggle:el.querySelector('.visibility'), remove:el.querySelector('.remove'), error:el.querySelector('[role=alert]')
});
const rows=[rowView($('.curve'))];
// Only the original rows are saved. All views consume the same derived snapshot.
let resolved = [], restoredView, world, listening=false;
const embedded = document.documentElement.classList.contains('lab-embed');
let generation = 0;
let mode = 0, revision = 0, timer, busy = false, queued = false, plot;
const gl = !!document.createElement('canvas').getContext('webgl2');

const analysis = $('#analysis'), point = $('#point'), result = $('#result'), note = $('#note');
const format = n => Number(n.toPrecision(6)).toString();
function overlays({text,a,b,r}, points) {
    const kind = analysis.value;
    if (kind === 'off') return [];
    if (!points) {
        result.textContent = t('Check the first expression.','请检查第一条曲线的公式。');
        return [];
    }
    const evaluate = formula(text,false,+b);
    const f = x => evaluate(x,0,+a);
    const color = document.documentElement.classList.contains('light-theme') ? '#6842ae' : '#c6adff';
    const line = {type:'scatter',mode:'lines',line:{color,width:2.5,dash:'dot'},connectgaps:false,hoverinfo:'skip'};
    if (kind === 'integral') {
        const l = $('#from').valueAsNumber, u = $('#to').valueAsNumber;
        note.textContent = t('Signed integral estimate for continuous functions. Reversing the limits reverses the sign.','连续函数的带符号积分估值。交换上下限，结果变号。');
        if (![l,u].every(v=>Number.isFinite(v) && Math.abs(v)<=+r)) {
            result.textContent = t(`Enter limits in [−${r}, ${r}].`,`请输入 [−${r}, ${r}] 内的积分限。`);
            return [];
        }
        const area = integral(f,l,u);
        if (!area) {
            result.textContent = t('Unstable estimate or domain gap. Narrow the interval.','估值不稳定或存在断点，请缩小区间。');
            return [];
        }
        result.textContent = `∫ [${l}, ${u}] f(x) dx ≈ ${format(area.value)}`;
        return [{...line,x:area.x,y:area.y,fill:'tozeroy',fillcolor:'rgba(146,108,224,0.32)',line:{width:0}}];
    }
    const x = +point.value, y = f(x), m = slope(f,x);
    const derivative = kind === 'derivative';
    note.textContent = derivative ? t('Dotted curve: numerical derivative. Move x₀ to read its value.','点线为数值导函数，拖动 x₀ 读取导数。') : t('Dotted line: local tangent. Slide x₀ to explore the slope.','点线为局部切线，拖动 x₀ 观察斜率。');
    result.textContent = `x₀ = ${x} · f(x₀) ≈ ${Number.isFinite(y)?format(y):'—'} · f′(x₀) ` + (m===null ? t('unavailable','无法可靠估算') : '≈ '+format(m));
    const traces = [];
    if (derivative) {
        const values = points.x.map((u,i)=>points.y[i]===null ? null : slope(f,u));
        traces.push({...line,x:points.x,y:values,hoverinfo:undefined,hovertemplate:'f′ ≈ %{y:.5g}<extra></extra>'});
    } else if (m!==null) {
        const ends = [Math.max(-r,x-r/4),Math.min(+r,x+r/4)];
        traces.push({...line,x:ends,y:ends.map(u=>y+m*(u-x))});
    }
    if (m!==null) traces.push({type:'scatter',mode:'markers',x:[x],y:[derivative?m:y],marker:{size:10,color},hoverinfo:'skip'});
    return traces;
}

const plain=$('#plain'), gear=$('#settings-toggle'), suggest=$('#suggest');
gear.setAttribute('aria-label',gear.title=t('Graph settings','绘图设置'));
function settings(open) {
    expand(true);
    if (open) keypad.show(false);
    $('#entry').hidden=open;
    $('#graph-settings').hidden=!open;
    gear.setAttribute('aria-expanded',String(open));
    panel.scrollTop=0;
}
gear.onclick=()=>settings($('#graph-settings').hidden);
$('#done').onclick=()=>{settings(false);gear.focus();};
plain.onchange=()=>{for(const {input} of rows) input.editor.sync(plain.checked); update();};
$('#grid').onchange=$('#axes').onchange=()=>update();
function focusRow(i,selectAll=false) {
    const {input}=rows[i], target=input.hidden ? input.editor.field : input;
    // MathLive schedules its internal focus; route immediate keystrokes to the host now.
    if(input.hidden) HTMLElement.prototype.focus.call(target,{preventScroll:true});
    target.focus();
    if (selectAll) target.select();
    target.scrollIntoView({block:'nearest'});
}
function append() {
    const list=drafts[mode].rows;
    if (list.length===rowLimit) return;
    settings(false);
    list.push(curve('',list.length));
    syncRows();changed();focusRow(list.length-1);
}
$('#new-row').onclick=append;
function bindRow({input,el,swatch,toggle,remove},i) {
    input.editor=mathEntry(input,t,()=>i+1<drafts[mode].rows.length?focusRow(i+1):append());
    // MathLive defers focus. Keep rapid select-all and typing on this row, not body.
    const field=input.editor.field;
    field.addEventListener('pointerup',()=>{
        if(document.activeElement!==field) HTMLElement.prototype.focus.call(field,{preventScroll:true});
    });
    rows[i].controls=rowControls(el,i,t,
        ()=>({list:drafts[mode].rows,field:resolved[i],limit:rowLimit,surface:mode}),
        ()=>update(false,30),target=>{
            keypad.reset(); syncRows(); update();
            const more=rows[target].el.querySelector('.row-more');
            more.focus(); more.click();
        });
    bindActions({input,swatch,toggle,remove},i);
}
rows.forEach(bindRow);
function ensureRows(size) {
    while (rows.length<size) {
        const i=rows.length, el=template.cloneNode(true), view=rowView(el);
        view.input.id=i===1?'other':'expr'+i;
        el.querySelector('label').htmlFor=view.input.id;
        view.error.id='err'+i;
        view.input.setAttribute('aria-describedby',view.error.id);
        el.querySelector('.row-options').id='props'+i;
        el.querySelector('.row-more').setAttribute('aria-controls','props'+i);
        $('#curves').append(el);
        rows.push(view);
        bindRow(view,i);
        keypad.register(view.input);
    }
}
const keypad = setupKeypad(lab,rows.map(row=>row.input),t);
setupVisual($('#visual'),t,keypad.active,()=>!!mode);
const motion = setupMotion(lab,t,loadExample,()=>update());
const editing=setupEditing(lab,t,list=>{
    drafts[mode].rows=list;
    keypad.reset(); syncRows(); update();
});
const canvasTools={lab,chart,t,
    current:()=>({rows:drafts[mode].rows,resolved,limit:rowLimit,surface:!!mode,a:+drafts[mode].a,b:+drafts[mode].b,r:+drafts[mode].r}),
    append(texts,names=[]) {
        const list=drafts[mode].rows;
        if (mode || list.length+texts.length>rowLimit) return false;
        for (const {index,name} of names) list[index].text=name+'='+list[index].text;
        for (const text of texts) list.push(curve(text,list.length));
        syncRows(); update();
        rows[list.length-1].el.scrollIntoView({block:'nearest'});
        return true;
    }
};
const refreshDrawing=setupDrawing(canvasTools);
const refreshProbe=setupProbe(canvasTools);
const refreshLocus=setupLocus(canvasTools,()=>update());
const labOptions={...canvasTools,update:()=>update()};
const calculus=setupCalculus(labOptions), surfaces=setupSurfaces(labOptions);
function syncRows() {
    const list = drafts[mode].rows;
    ensureRows(list.length);
    if (addMenu.dataset.mode!==String(mode)) {
        addMenu.dataset.mode = String(mode);
        addMenu.options.length = 1;
        for (const [kind,[,en,cn]] of Object.entries(names[mode])) addMenu.add(new Option(kind==='function' ? t('Auto expression','自动识别') : t(en,cn),kind));
    }
    $('#new-row').disabled = $('#add-curve').disabled = list.length===rowLimit;
    rows.forEach(({el,input,swatch,toggle,remove,error},i)=>{
        rows[i].controls.close();
        el.hidden = !list[i];
        error.textContent = '';
        if (!list[i]) { el.querySelector('.measurement').textContent=''; return; }
        const {text,color,visible,kind} = list[i];
        input.dataset.kind = kind;
        input.value = text;
        swatch.value = color;
        el.querySelector('.measurement').textContent = '';
        remove.hidden = list.length===1;
        const label = names[mode][kind][0]+(list.length===1 && kind==='function'?'':i+1);
        el.querySelector('label').textContent = label+' =';
        toggle.textContent = visible ? '●' : '○';
        toggle.setAttribute('aria-pressed',String(visible));
        for (const [control,name] of [[toggle,t('Show object','显示对象')],[remove,t('Delete','删除')],[swatch,t('Color','颜色')]]) {
            control.setAttribute('aria-label',control.title=name+' '+label);
        }
    });
}
function changed() {
    update(false,120);
}
function bindActions({input,swatch,toggle,remove},i) {
    input.oninput = () => { rows[i].controls.close(); delete drafts[mode].rows[i].scale; drafts[mode].rows[i].text = input.value; changed(); };
    swatch.oninput = () => { drafts[mode].rows[i].color = swatch.value; update(); };
    toggle.onclick = () => {
        const item = drafts[mode].rows[i];
        item.visible = !item.visible;
        syncRows(); update();
    };
    remove.onclick = () => {
        removeVectorRow(drafts[mode].rows,i);
        keypad.reset(); syncRows(); changed();
    };
}
const addMenu = $('#add-curve');
addMenu.setAttribute('aria-label',t('Add graph object','添加绘图对象'));
addMenu.onchange = () => {
    const kind = addMenu.value;
    addMenu.value = '';
    const list = drafts[mode].rows;
    const first = list.findIndex(row=>row.kind!=='matrix');
    const text = kind==='matrix' && first>=0 ? examples.matrix.replace('g1','g'+(first+1)) : examples[kind];
    list.push(curve(text ?? (mode?'x+y':list.length===1?'cos(x)':''),list.length,kind));
    syncRows(); changed();
    settings(false); focusRow(list.length-1,true);
};
const handles = pointHandles($('#handles'),chart,t,(id,x,y)=>{
    const item = drafts[mode].rows[id-1];
    const field = resolved[id-1];
    if (mode || field?.kind!=='point' || field.error || !freePoint(item.text)) return;
    const prefix = field.name ? field.name+'=' : '';
    item.text = rows[id-1].input.value = prefix+'('+(+x.toFixed(3))+', '+(+y.toFixed(3))+')';
    update(false,0,'drag'+id);
});
$('#studio-add').onclick = () => {
    const state = $('#studio').snapshot(), draft = drafts[0], list = draft.rows;
    const incoming = lessonRows(state,list.length);
    const feedback = $('#studio-feedback');
    if (!incoming) return;
    if (list.length+incoming.length>rowLimit) {
        feedback.textContent = t('Free up '+incoming.length+' rows in 2D first.','请先在二维绘图中留出 '+incoming.length+' 行。');
        return;
    }
    const next = list.concat(incoming.map(({kind,text},i)=>curve(text,list.length+i,kind)));
    try {
        for (let i=list.length;i<next.length;i++) {
            if (next[i].text.length>160) throw Error('length');
            geometry(next,i,+draft.a,+draft.b,+draft.r);
        }
    } catch {
        feedback.textContent = t('Cannot import. Shorten or simplify the expression.','无法导入，请缩短或简化表达式。');
        return;
    }
    draft.rows = next;
    feedback.textContent = t('Added to 2D.','已加入二维绘图。');
    showTool('2d'); select(0); expand(true);
    settings(false); focusRow(list.length);
    rows[list.length].el.scrollIntoView({block:'nearest'});
    $('.desk').scrollIntoView({block:'center'});
};
const special = $('#special');
special.onchange = () => {
    $('#locations').open = special.checked;
    update();
};
function markers(series,r) {
    const curves=series.filter(s=>s.relation?.residual);
    $('#locations').hidden = !special.checked || !curves.length;
    if ($('#locations').hidden) return [];
    const points = solutions(curves,r);
    const labels = {root:t('x-intercept','横轴交点'),yroot:t('y solution','纵坐标解'),min:t('Min','极小'),max:t('Max','极大'),cross:t('Intersection','交点'),system:t('Common solution','公共解')};
    $('#locations summary').textContent = t('Numerical results','数值结果')+' · '+points.length;
    $('#search-range').textContent=t('Search range','搜索范围')+` [−${r}, ${r}] · `;
    const names = points.map(p=>labels[p.kind]+' '+p.ids.map(id=>'#'+id).join(' / '));
    const fmt=v=>format(Math.abs(v)<1e-11?0:v);
    const list=$('#point-list');
    list.replaceChildren(...points.map((p,i)=>{
        const line = document.createElement('div');
        line.textContent = names[i]+' ≈ ('+fmt(p.x)+', '+fmt(p.y)+')';
        return line;
    }));
    if (!points.length) list.textContent=t('No isolated points found. Try another range.','未找到孤立点，可调整搜索范围。');
    return points.length ? [{type:'scatter',mode:'markers',x:points.map(p=>p.x),y:points.map(p=>p.y),text:names,
        marker:{size:10,color:points.map(p=>({root:'#119f92',yroot:'#119f92',system:'#be427f',cross:'#e37b21',min:'#527fe0',max:'#cb5797'})[p.kind]),line:{color:'white',width:1}},
        hovertemplate:'%{text} (%{x:.5g}, %{y:.5g})<extra></extra>'}] : [];
}
const values = $('#values');
function renderTable() {
    if (mode || !values.open) return;
    const body = $('#values tbody');
    body.replaceChildren();
    const center = $('#center').valueAsNumber;
    const visible = resolved.map((item,i)=>({...item,id:i+1})).filter(item=>item.visible && !item.error && item.kind==='function');
    $('#values thead tr').replaceChildren(...['x',...visible.map(item=>item.name || 'y'+item.id)].map(name=>{
        const th = document.createElement('th'); th.textContent = name; return th;
    }));
    if (!Number.isFinite(center)) {
        body.insertRow().insertCell().textContent = t('Enter x','请输入 x');
        return;
    }
    const curves = visible.map(field => {
        try { return formula(field.text,false,+offset.value); }
        catch { return () => NaN; }
    });
    for (let i=-2;i<=2;i++) {
        const x = center+i*Number($('#spacing').value);
        const row = body.insertRow();
        row.insertCell().textContent = String(+x.toPrecision(14));
        for (const f of curves) {
            const y = f(x,0,+slider.value);
            row.insertCell().textContent = Number.isFinite(y) ? format(y) : '—';
        }
    }
}
values.ontoggle = $('#center').oninput = $('#spacing').onchange = renderTable;
analysis.onchange = () => update();
point.oninput = $('#from').oninput = $('#to').oninput = () => update(false,30);

function select(next) {
    motion.stop();
    handles([]);
    mode = next;
    keypad.reset();
    modes.forEach((button,i) => button.setAttribute('aria-pressed',String(i===mode)));
    $('#extent').textContent = t('Initial range','初始范围');
    const draft = drafts[mode];
    syncRows();
    offset.value = draft.b;
    slider.value = draft.a;
    radius.value = draft.r;
    update(true);
}

function update(reset=false, delay=0, editKey=null) {
    const draft = drafts[mode];
    result.textContent = note.textContent = '';
    $('#probe').hidden = !['tangent','derivative'].includes(analysis.value);
    $('#bounds').hidden = analysis.value !== 'integral';
    if (!mode) {
        point.min = -radius.value;
        point.max = radius.value;
    }
    if (reset || draft.r !== radius.value) { revision++; restoredView = undefined; world = +radius.value; }
    Object.assign(draft,{a:slider.value,b:offset.value,r:radius.value});
    motion.refresh();
    $('output[for=param]').textContent = 'a = '+draft.a;
    $('output[for="param-b"]').textContent = 'b = '+draft.b;
    const extent=mode ? world : restoredView ? samplingWindow(restoredView).extent : +draft.r;
    resolved = (mode ? resolveSpaceRows : resolveRows)(draft.rows,+draft.a,+draft.b,extent);
    refreshImport(mode,tool,draft.rows,resolved);
    $('#auto-hint').textContent=t('Type directly: ','直接输入：')+(mode?'3x + 2y + 16z = 1 · (1,2,3)':'3x + 2y = 1 · x² + y² = 4');
    $('#syntax').hidden = !!mode;
    $('#space-help').hidden = $('#surface-lab').hidden = !mode;
    $('#calculus-lab').hidden = !!mode;
    if (mode) $('#locations').hidden=true;
    const missing=mode?[]:missingParameters(resolved).slice(0,rowLimit-resolved.length);
    suggest.hidden=!missing.length;
    suggest.textContent=t('Create sliders: ','创建滑块：')+missing.join(', ');
    suggest.onclick=()=>{
        for (const k of missing) draft.rows.push(curve(k+'=1',draft.rows.length));
        syncRows();changed();
    };
    resolved.forEach(({kind},i)=>{
        const row = rows[i];
        row.controls.refresh();
        if (document.activeElement!==row.input || row.input.hidden) row.input.editor.sync(plain.checked);
        row.input.dataset.kind = resolved[i].answer ? 'symbolic' : kind;
        if (draft.rows[i].kind==='function') {
            const label=row.el.querySelector('label');
            label.textContent='#'+(i+1);
            row.input.setAttribute('aria-label',t('Expression ','表达式 ')+(i+1));
        }
    });
    $('#explore-tools').hidden=!!mode || embedded;
    refreshLocus();
    editing.refresh(mode,draft.rows,rows,editKey || $('.curve.animating') || (delay && document.activeElement?.matches('math-field,input,textarea') ? document.activeElement : null));
    refreshDrawing();
    keypad.refresh(mode,draft.rows.length>1);
    const noFunction = !!mode || !resolved.some(row=>row.visible && row.kind==='function');
    $('#solver').hidden = !!mode || !resolved.some(row=>row.visible && row.relation?.residual);
    values.hidden = $('#calculus').hidden = noFunction;
    renderTable();
    save.disabled = true;
    generation++;
    clearTimeout(timer);
    timer = setTimeout(draw, delay);
}

function planeTrace(kind,points,id,color) {
    const trace = {...points,type:'scatter',line:{color,width:2.5},connectgaps:false};
    if (kind==='polar') return {...trace,mode:'lines',hovertemplate:'θ = %{customdata:.4g} rad<br>(%{x:.4g}, %{y:.4g})<extra>r'+id+'</extra>'};
    const x = points.x[1]-points.x[0], y = points.y[1]-points.y[0], length = Math.hypot(x,y);
    const z = kind==='complex', name = (z?'z':'v')+id;
    const value = z ? format(x)+(y<0?' − ':' + ')+format(Math.abs(y))+'i' : '('+format(x)+', '+format(y)+')';
    const info = value+'<br>|'+name+'| = '+format(length)+(length?'<br>θ = '+format(Math.atan2(y,x))+' rad':'');
    if (z) trace.line.dash = 'dot';
    return {...trace,mode:'lines+markers',marker:{color,size:[0,z||!length?10:15],symbol:z||!length?'circle':'triangle-up',angle:Math.atan2(x,y)*180/Math.PI},
        hovertemplate:['<extra></extra>',info+'<extra>'+name+'</extra>']};
}

async function draw() {
    if (busy) { queued = true; return; }
    busy = true;
    const surface = mode === 1;
    const current = generation;
    const {a,b} = drafts[mode];
    const compact=chart.clientWidth<520;
    const margin=surface?{l:0,r:0,b:0,t:0}:{l:compact?38:48,r:26,b:36,t:28};
    const view=restoredView ?? (surface ? undefined : planeWindow(world,Math.max(1,chart.clientWidth-margin.l-margin.r),Math.max(1,chart.clientHeight-margin.t-margin.b)));
    const window2=surface?null:samplingWindow(view);
    const r=surface?world:window2.extent;
    const list = resolved;
    const series = [];
    function add({text:source,visible,color,kind,name,error,value,answer},i) {
        const {input,error:message} = rows[i];
        message.textContent = '';
        input.removeAttribute('aria-invalid');
        input.editor.field.removeAttribute('aria-invalid');
        const measurement = rows[i].el.querySelector('.measurement');
        measurement.textContent = '';
        if (!visible || !source.trim()) return;
        try {
            if (error) throw Error(error);
            if (answer) {
                measurement.textContent = answer==='all' ? t('All real x','全体实数') : answer==='none' ? t('No real solution','无实数解') : answer==='infinite' ? t('Infinitely many solutions','无穷多组解') : '→ '+answer;
                if (kind==='symbolic' || kind==='list') return;
            }
            if (kind==='scalar') {
                measurement.textContent = (name || t('Value','数值'))+' = '+format(value)+(list[i].unit ?? '');
                return;
            }
            const data = list[i].direct ?? (kind==='implicit3' ? {trace:implicitSurface(source,+a,+b,r,color)} : kind==='function' ?
                {points:sample(source,surface,+a,window2?.half ?? r,+b,window2?.center ?? 0)} : geometry(list,i,+a,+b,r));
            if (surface && drafts[mode].rows[i].kind==='function') {
                const labels={vector3:t('Vector','空间向量'),point3:t('Point','空间点'),segment3:t('Segment','线段'),line3:t('Line','空间直线'),plane3:t('Plane','平面'),implicit3:t('Implicit surface','隐式曲面')};
                measurement.textContent=labels[kind] ?? '';
                if(kind==='plane3') data.trace.opacity=.64;
                if(kind==='point3') measurement.textContent=(name || labels.point3)+' = ('+['x','y','z'].map(k=>format(data.trace[k][0])).join(', ')+')';
            }
            if (data.points?.info) {
                measurement.textContent = data.points.info.replace('点积',t('Dot product','点积')).replace('夹角',t('Angle','夹角'));
                return;
            }
            if (kind==='vector' || kind==='vector3') {
                const coords=data.points ?? data.trace;
                const delta=(surface?['x','y','z']:['x','y']).map(k=>coords[k][1]-coords[k][0]);
                measurement.textContent='Δ = ('+delta.map(n=>format(n)).join(', ')+') · |v| = '+format(Math.hypot(...delta));
            }
            if (!surface && name && data.trace?.mode==='markers') {
                Object.assign(data.trace,{mode:'markers+text',text:[name],textposition:'top center',name});
                measurement.textContent = name+' = ('+format(data.trace.x[0])+', '+format(data.trace.y[0])+')';
            }
            series.push({...data,relation:list[i].relation,id:i+1,color,source,kind,name});
        } catch (err) {
            const issues = {
                grid:t('No continuous crossing in this range. Change the range or equation.','网格内未找到连续过零面，请调整范围或方程。'),
                list:t('Check list values and matching lengths.','请检查列表数值和配对长度。'),
                fit:t('Use at least two distinct x values.','拟合需要至少两个不同的横坐标。'),
                unsupported:t('Check symbolic syntax and supported cases in the examples. For other equations, enter them directly and use numerical Solve.','请对照示例检查符号命令和适用范围。其他方程可直接分行输入，用数值求解。'),
                duplicate:t('Name in use. Rename one definition.','名称重复，请修改其中一个定义。'),
                reserved:t('Use another name. Try k, f or A.','名称已保留，请改用 k、f 或 A。'),
                cycle:t('Circular reference. Change a definition.','循环引用，请修改定义。'),
                length:t('Simplify the expression.','请简化表达式。'),
                reference:t('Check object names and types.','请检查引用的名称和对象类型。'),
                domain:t('Construction undefined. Move the points or check the intersection.','当前构造无解，请移动点或检查交点。'),
                unknown:t('Define the name first.','请先定义引用的名称。')
            };
            if (Object.hasOwn(issues,err.message)) message.textContent = issues[err.message];
            else message.textContent = err.message==='graph' ? t('Use g and an original row number, e.g. g1.','用 g 加原图行号，例如 g1，不能引用另一变换行。') : err.message==='reference' ? t('Replace missing references with a vector row, e.g. v2.','请将失效引用改为现有向量行，如 v2。') : err.message==='cycle' ? t('Circular reference. Change a row number.','引用成环，请更换行号。') : examples[kind] ? t('Try ','请尝试 ')+examples[kind] : !source.trim() ? t('Start with x.','请输入 x。') : source.includes('()') ? t('Fill the empty parentheses.','请填入空括号中的内容。') : err.message === 'domain' ? t('No real samples. Change the range or formula.','采样点没有实数值，请调整范围或公式。') : t('Check the formula. Try ','请检查公式，例如 ')+defaults[mode];
            (input.hidden?input.editor.field:input).setAttribute('aria-invalid','true');
        }
    }
    try {
        list.forEach(add);
        const extras = surface ? surfaces.traces(series) : [...markers(series,+r),...calculus.traces()];
        const functions = series.filter(s=>s.kind==='function');
        const geometric = !series.length || functions.length!==series.length;
        const complex = series.some(s=>s.kind==='complex');
        const first = list.findIndex(item=>item.visible && item.kind==='function');
        if (!surface && first>=0) extras.push(...overlays({...drafts[0],text:list[first].text},functions.find(item=>item.id===first+1)?.points));
        if (surface && !gl) throw Error('WebGL');
        plot ??= (await import('plotly.js-gl3d-dist-min')).default;
        const styles = getComputedStyle(lab);
        const color = name => styles.getPropertyValue('--'+name).trim();
        const grid=$('#grid').checked, showAxes=$('#axes').checked, light=document.documentElement.classList.contains('light-theme');
        if (current !== generation) return;
        const traces = series.map(({points,id,color,kind,trace}) => trace ?? (kind!=='function' ? planeTrace(kind,points,id,color) : surface ? {
            ...points,type:'surface',colorscale:list.length===1?'Viridis':[[0,color],[1,color]],opacity:list.length===1?1:.65,showscale:false,connectgaps:false,
            hovertemplate:'x=%{x:.3g}<br>y=%{y:.3g}<br>z=%{z:.4g}<extra></extra>'
        } : {
            ...points,type:'scatter',mode:'lines',connectgaps:false,
            line:{color,width:3,dash:'solid'},
            hovertemplate:(list.length>1 ? 'y'+id : 'y')+'=%{y:.4g}<extra></extra>'
        }));
        if (!surface) traces.forEach((trace,index)=>{
            const stroke=drafts[mode].rows[series[index].id-1].stroke;
            if (stroke && trace.mode?.includes('lines')) trace.line={...trace.line,dash:stroke[0],width:stroke[1]};
        });
        if (!surface && !series.length) traces.push({type:'scatter',x:[],y:[]});
        traces.push(...extras);
        if (!surface) traces.push(...trailSeries(drafts[0].rows));
        if(surface) {
            traces.push(...spaceGuides(r,showAxes,grid,light,compact));
            if(!traces.length) traces.push({type:'scatter3d',x:[],y:[],z:[]});
        }
        const axes=graphAxes({surface,r,view,axes:showAxes,grid,ink:color('text-color'),border:color('border-color'),complex,light,compact});
        if(tool==='stats' && !surface) delete axes.yaxis.scaleanchor;
        if(tool==='stats' && !restoredView && !surface) {
            // Imported observations may be far from the origin. Fit once on import.
            axes.xaxis.autorange=axes.yaxis.autorange=true;
        }
        chart.style.visibility = 'visible';
        await plot.react(chart,traces,{
            showlegend:false,hovermode:surface||geometric?'closest':'x unified',
            ...axes, autosize:true, uirevision:String(revision), margin,
            font:{color:color('text-color')},paper_bgcolor:getComputedStyle(chart.parentElement.parentElement).backgroundColor,plot_bgcolor:'transparent'
        },{responsive:true,displaylogo:false,displayModeBar:false,doubleClick:false,scrollZoom:!embedded && !surface});
        if (current !== generation) return;
        if (!listening) {
            chart.on('plotly_relayout',change=>{
                if(mode && change['scene.camera']) restoredView=structuredClone(change['scene.camera']);
                if(mode || !Object.keys(change).some(k=>/^[xy]axis\.range/.test(k))) return;
                rememberPlane();
                update(false,65);
            });
            listening=true;
        }
        if(surface) restoredView=structuredClone(chart._fullLayout.scene.camera);
        else rememberPlane();
        refreshDrawing();
        refreshProbe();
        handles(series.filter(({id})=>freePoint(drafts[mode].rows[id-1]?.text ?? '')));
        save.disabled = false;
        chart.setAttribute('aria-label',series.map(item=>item.source).join('; ')+', a = '+a+', b = '+b+' '+result.textContent);
        status.textContent = surface ? t('Drag to rotate · Range','拖动旋转 · 三轴范围')+` ±${format(r)}` : t('Drag to pan · Scroll to zoom','拖动平移 · 滚轮缩放');
    } catch (error) {
        handles([]);
        console.error(error);
        chart.style.visibility = 'hidden';
        status.textContent = surface ? t('3D unavailable. Check WebGL or switch to 2D.','三维绘图不可用，请检查 WebGL 或切换至二维。') : t('Graph unavailable. Reload to retry.','绘图工具加载失败，请刷新重试。');
    } finally {
        busy = false;
        if (queued) { queued = false; void draw(); }
    }
}

modes.forEach((button,i) => button.onclick = () => {showTool(i?'3d':'2d'); select(i);});
function loadExample(next,text,second) {
    const list = [curve(text,0)];
    if (second) list.push(curve(second,1));
    Object.assign(drafts[next],{rows:list,a:'1',b:'0'});
    showTool(next?'3d':'2d');
    (next?surfaces:calculus).restore(undefined);
    select(next);
}
slider.oninput = offset.oninput = () => update(false,30);
save.onclick = async () => {
    const current = generation;
    save.disabled = true;
    try {
        await plot.downloadImage(chart,{format:'png',filename:'math-lab',scale:2});
    } catch {
        status.textContent = t('Export failed. Try again.','导出失败，请重试。');
    } finally {
        if (current === generation) save.disabled = false;
    }
};
radius.onchange = $('#reset').onclick = () => update(true);
new MutationObserver(() => update()).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
const panel = $('#expressions'), toggle = $('#panel-toggle'), keyboard = $('#keyboard-toggle');
keyboard.title = t('Math keyboard','数学键盘');
keyboard.setAttribute('aria-label',keyboard.title);
function expand(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    if (!open) keypad.show(false);
}
toggle.onclick = () => expand(panel.hidden);
keyboard.onclick = () => {
    settings(false);
    keypad.show($('#keys').hidden);
};
$('.dock').addEventListener('keydown',event=>{
    if (event.key!=='Escape') return;
    if (!$('#keys').hidden) { keypad.show(false); keyboard.focus(); }
    else if (!$('#graph-settings').hidden) $('#done').click();
    else { expand(false); toggle.focus(); }
});
new ResizeObserver(()=>{
    if (plot && chart.data && chart.clientWidth) plot.Plots.resize(chart);
}).observe(chart);
if (embedded) expand(false);
const presets = {
    sphere:['x²+y²+z²=9'],torus:['(x²+y²+z²+3)²=16(x²+y²)'],
    cubic:['f(x)=x³-6x²+11x-6','solve(f(x)=0,x)','factor(f(x))'],
    data:['X=[-2,-1,0,1,2]','Y=[-3,-1,1,2,4]','scatter(X,Y)','f(x)=fit(X,Y)','mean(Y)','stdev(Y)'],
    algebra:['f(x)=x²-2','solve(f(x)=0,x)','factor(f(x))','expand((x+1)³)','simplify(sin(x)²+cos(x)²)'],
    calculus:['f(x)=x³+sin(x)','g(x)=diff(f(x),x)','integrate(x²,x)','limit((x²-1)/(x-1),x,1)'],
    linear:['x+y=3','x-y=1','solve([x+y=3,x-y=1],[x,y])'],
    system:['x²+y²=5','y=a*x+1'],
    limits:['x²<y<4','x²+y²=9{y≥0}','f(x)={x<0:-x,x≥0:x²}'],
    functions:['k=2','f(x)=k*sin(x)','g(x)=f(x+1)'],
    orbit:['k=0','A=(0,0)','B=(3*cos(k),2*sin(k))','M=midpoint(A,B)','segment(A,B)'],
    mirror:['k=2','A=(-3,-1)','B=(3,1)','L=line(A,B)','P=(1,k)','H=foot(P,L)','Q=reflect(P,L)','segment(P,Q)'],
    geometry:['A=(-1,0)','B=(2,1)','L=line(A,B)','M=midpoint(A,B)','distance(A,B)','N=perp(M,L)','C=circle(A,B)','P=intersect(N,C)']
};
for (const button of lab.querySelectorAll('[data-preset]')) button.onclick = () => {
    const draft = drafts[mode], incoming = presets[button.dataset.preset];
    if (draft.rows.some(row=>row.text.trim()) && !confirm(t('Replace the expressions with this example?','用此示例替换当前表达式？'))) return;
    (mode?surfaces:calculus).restore(undefined);
    draft.rows = incoming.map((text,i)=>curve(text,i));
    draft.r = '5';
    if (['system','algebra','linear'].includes(button.dataset.preset)) {
        draft.a='1';
        special.checked = $('#locations').open = true;
    }
    $('#syntax').open = false;
    $('#space-help').open=false;
    select(mode);
    focusRow(0);
};

let tool='2d';
const menu=$('#file-menu');
const projectName=$('#project-name');
projectName.placeholder=t('Untitled graph','未命名作品');
projectName.setAttribute('aria-label',t('Project name','作品名称'));
function showTool(next) {
    tool=next;
    menu.open=false;
    lab.classList.toggle('experiment',['matrix','experiments'].includes(tool));
    lab.dataset.tool=tool;
}
$('#open-studio').onclick=()=>showTool($('#studio-mode').value==='matrix'?'matrix':'experiments');
$('#studio-mode').addEventListener('change',$('#open-studio').onclick);
menu.addEventListener('click',event=>{if(event.target.closest('button')) menu.open=false;});
document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target)) menu.open=false;});
const divider=$('#divider'), mobile=matchMedia('(max-width:760px)');
divider.setAttribute('aria-label',t('Resize panel with arrow keys','按方向键调整面板'));
function resize(size){
    const vertical=mobile.matches;
    lab.style.setProperty(vertical?'--sheet':'--side',Math.min(vertical?innerHeight*.75:innerWidth*.55,Math.max(vertical?110:336,size))+'px');
}
divider.onpointerdown=e=>divider.setPointerCapture(e.pointerId);
divider.onpointermove=e=>{if(divider.hasPointerCapture(e.pointerId))resize(mobile.matches?$('.desk').getBoundingClientRect().bottom-e.clientY:e.clientX);};
divider.onkeydown=e=>{
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();
    resize($('.dock')[mobile.matches?'offsetHeight':'offsetWidth']+(['ArrowUp','ArrowRight'].includes(e.key)?20:-20));
};
function rememberPlane(){
    const {xaxis,yaxis}=chart._fullLayout;
    restoredView={x:[...xaxis.range],y:[...yaxis.range]};
}
function zoom(factor){
    if(!plot || !chart._fullLayout)return;
    const layout=chart._fullLayout;
    if(mode){
        const next=spaceRadius(world*factor);
        if(next===world)return;
        world=next;
        update(false,30);
    }else if(layout.xaxis){
        const scale=([l,r])=>[(l+r-(r-l)*factor)/2,(l+r+(r-l)*factor)/2];
        plot.relayout(chart,{'xaxis.range':scale(layout.xaxis.range),'yaxis.range':scale(layout.yaxis.range)});
    }
}
chart.addEventListener('wheel',e=>{
    if(!mode || embedded || !e.deltaY)return;
    e.preventDefault(); e.stopImmediatePropagation();
    zoom(Math.exp(Math.max(-.25,Math.min(.25,e.deltaY*(e.deltaMode ? .04 : .0018)))));
},{passive:false,capture:true});
let pinch;
function touchZoom(e){
    if(!mode || embedded || e.touches.length!==2){pinch=undefined;return;}
    const [a,b]=e.touches, distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    e.preventDefault();e.stopImmediatePropagation();
    if(pinch && distance>0)zoom(pinch/distance);
    pinch=distance;
}
for(const event of ['touchstart','touchmove','touchend','touchcancel'])chart.addEventListener(event,touchZoom,{passive:false,capture:true});
for(const [id,label,action] of [['plus',t('Zoom in','放大'),()=>zoom(.8)],['minus',t('Zoom out','缩小'),()=>zoom(1.25)],['float-settings',gear.title,()=>settings(true)],['reset',t('Reset view','重置视角'),()=>update(true)]]){
    const button=$('#'+id);button.title=label;button.setAttribute('aria-label',label);button.onclick=action;
}
setupGuide(lab,t,()=>tool);
const refreshImport=setupMathImport($('#math-import'),t,texts=>{
    drafts[0].rows=texts.map((text,i)=>curve(text,i));
    calculus.restore(undefined);
    select(0);
});
const params=new URLSearchParams(location.search);
const requested=params.get('tool');
const available=['2d','3d','geometry','stats','matrix','experiments'];
showTool(location.hash==='#studio'?'experiments':available.includes(requested)?requested:'2d');
select(tool==='3d'?1:0);
if(tool==='matrix'){$('#studio-mode').value='matrix';$('#studio-mode').dispatchEvent(new Event('change'));}
if(tool==='geometry'||tool==='stats'){
    drafts[0].rows=presets[tool==='stats'?'data':'geometry'].map((text,i)=>curve(text,i));
    editing.clear();
    select(0);
}

// A guide opens a clean workspace, never a saved or embedded document.
if(params.get('example')==='1' && !location.hash && [...params.keys()].every(k=>['tool','example'].includes(k))){
    if(tool==='2d') {
        settings(true);
        $('#parameters').open=true;
        $('#parameters').scrollIntoView({block:'nearest'});
    }
    if(tool==='3d') {
        surfaces.restore({model:'sphere',slice:true,height:0});
        $('#surface-lab').open=true;
        update(true);
    }
    if(tool==='matrix'||tool==='experiments') {
        const control=$(tool==='matrix'?'#studio-transform':'#studio-mode');
        control.value=tool==='matrix'?'project':'probability';
        control.dispatchEvent(new Event('change'));
        if(tool==='experiments') {
            $('#studio-simulation').value='coin';
            $('#studio-simulation').dispatchEvent(new Event('change'));
        }
    }
}

// Restore last: a snapshot may be read synchronously when the page has loaded.
setupStorage(lab,t,()=>({mode,drafts,tool,world,calculus:calculus.snapshot(),surfaces:surfaces.snapshot()}),state=>{
    calculus.restore(state.calculus);
    surfaces.restore(state.surfaces);
    const surfaceState=surfaces.snapshot();
    $('#surface-lab').open=surfaceState.slice || surfaceState.model!=='rows';
    $('#calculus-lab').open=calculus.snapshot().mode!=='off';
    refreshProbe.reset();
    editing.clear();
    drafts.splice(0,2,...state.drafts);
    const studio=['matrix','experiments'].includes(state.tool);
    showTool(studio ? state.tool : state.mode ? '3d' : ['geometry','stats'].includes(state.tool) ? state.tool : '2d');
    select(state.mode);
    point.value = state.point;
    restoredView = state.view;
    if(mode && state.world) world=state.world;
    update();
},async()=>{
    if(lab.classList.contains('experiment')){
        const img=new Image();
        img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString($('#studio-plot')));
        await img.decode();
        const c=document.createElement('canvas');c.width=300;c.height=200;
        c.getContext('2d').drawImage(img,0,0,300,200);return c.toDataURL();
    }
    return save.disabled?'':plot.toImage(chart,{format:'png',width:320,height:200});
});
