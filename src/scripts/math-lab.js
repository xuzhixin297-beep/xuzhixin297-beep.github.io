import { findPoints } from '../lib/math-points.js';
import { setupVisual } from './visual-math.js';
import './visual-math.css';
import { setupMotion } from './math-motion.js';
import { setupStorage } from './math-storage.js';
import { setupKeypad } from './math-keypad.js';
import { sample, formula, slope, integral } from '../lib/math-lab.js';

const lab = document.querySelector('#lab');
const $ = selector => lab.querySelector(selector);
const zh = location.pathname.startsWith('/zh-cn/');
const t = (en,cn) => zh ? cn : en;
if (zh) lab.querySelectorAll('[data-cn]').forEach(el => el.textContent = el.dataset.cn);
const chart = $('#chart'), expr = $('#expr'), slider = $('#param'), radius = $('#radius');
const status = $('#status');
const modes = lab.querySelectorAll('.modes button');
const presets = lab.querySelectorAll('.presets button');
const offset = $('#param-b'), save = $('#save');
const examples = [
    [
        [t('Wave','正弦波'),'sin(a*x+b)',t('Change a for frequency and b for phase.','调节 a 改变频率，调节 b 改变相位。')],
        [t('Parabola','抛物线'),'a*(x-b)^2',t('Where does the vertex go as b increases?','增大 b，观察顶点往哪边移动。')],
        [t('Decay','衰减振荡'),'exp(-abs(x))*cos(5*a*x+b)',t('Compare the peaks with the dashed envelope.','对照虚线包络，观察波峰的变化。'),'exp(-abs(x))'],
        [t('Intersections','交点实验'),'a*x+b',t('Set a to 0. Vary b to find zero, one or two crossings.','把 a 调到 0，再改变 b，试着找到零个、一个或两个交点。'),'x^2'],
        [t('Small angles','小角近似'),'sin(a*x+b)',t('Zoom in where a·x + b = 0. How close are the curves?','在 a·x + b = 0 附近放大，两条曲线有多接近？'),'a*x+b']
    ], [
        [t('Ripples','涟漪'),'cos(a*sqrt(x^2+y^2)+b)',t('Move b to shift the rings.','拖动 b，观察圆环的移动。')],
        [t('Saddle','马鞍面'),'a*(x^2-y^2)+b',t('Reverse the sign of a to flip the saddle.','改变 a 的正负，观察马鞍面翻转。')],
        [t('Waves','波浪'),'sin(a*x+b)*cos(y)',t('Compare the waves along x and y.','比较 x 和 y 方向的波形。')],
        [t('Bell','钟形山'),'exp(-((x-a)^2+(y-b)^2))',t('Move the peak to (a, b).','用 a 和 b 控制峰顶的位置。')],
        [t('Cone','圆锥'),'a*sqrt(x^2+y^2)+b',t('Try a negative slope. Where is the tip?','试试负的 a，锥顶在哪里？')]
    ]
];
const colors = ['#159c91','#e67d32','#9a74ee','#d74c82','#398ad8','#91a126','#be7041','#818da1'];
const curve = (text,index) => ({text,color:colors[index],visible:true});
const drafts = examples.map(group => ({rows:[curve(group[0][1],0)],guide:group[0][2],a:'1',b:'0',r:'5'}));
const rows = [...lab.querySelectorAll('.curve')].map(el=>({
    el, input:el.querySelector('[type=text]'), swatch:el.querySelector('.swatch'),
    toggle:el.querySelector('.visibility'), remove:el.querySelector('.remove'), error:el.querySelector('[role=alert]')
}));
let restoredView;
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

const keypad = setupKeypad(lab,rows.map(row=>row.input),t);
setupVisual($('#visual'),t,keypad.active,()=>!!mode);
const motion = setupMotion(lab,t,loadExample,()=>update());
function syncRows() {
    const list = drafts[mode].rows;
    $('#add-curve').hidden = !!mode;
    $('#add-curve').disabled = list.length===rows.length;
    rows.forEach(({el,input,swatch,toggle,remove,error},i)=>{
        el.hidden = !list[i];
        error.textContent = '';
        if (!list[i]) return;
        const {text,color,visible} = list[i];
        input.value = text;
        swatch.value = color;
        toggle.hidden = swatch.hidden = !!mode;
        remove.hidden = list.length===1;
        const label = mode ? 'z' : list.length===1 ? 'y' : 'y'+(i+1);
        el.querySelector('label').textContent = label+' =';
        toggle.textContent = visible ? '●' : '○';
        toggle.setAttribute('aria-pressed',String(visible));
        for (const [control,name] of [[toggle,t('Show curve','显示曲线')],[remove,t('Delete','删除')],[swatch,t('Color','颜色')]]) {
            control.setAttribute('aria-label',control.title=name+' '+label);
        }
    });
}
function changed() {
    drafts[mode].guide = $('#guide').textContent = '';
    update(true,120);
}
rows.forEach(({input,swatch,toggle,remove},i)=>{
    input.oninput = () => { drafts[mode].rows[i].text = input.value; changed(); };
    swatch.oninput = () => { drafts[mode].rows[i].color = swatch.value; update(); };
    toggle.onclick = () => {
        const item = drafts[mode].rows[i];
        item.visible = !item.visible;
        syncRows(); update(true);
    };
    remove.onclick = () => {
        drafts[mode].rows.splice(i,1);
        keypad.reset(); syncRows(); changed();
    };
});
$('#add-curve').onclick = () => {
    const list = drafts[mode].rows;
    list.push(curve(list.length===1?'cos(x)':'',list.length));
    syncRows(); changed();
    const input = rows[list.length-1].input;
    input.focus(); input.select();
};
const special = $('#special');
special.onchange = () => update();
function markers(series,a,b) {
    $('#locations').hidden = !special.checked || !series.length;
    if ($('#locations').hidden) return [];
    const points = findPoints(series.map(({id,source,points})=>{
        const fn = formula(source,false,+b);
        return {id,x:points.x,y:points.y,f:x=>fn(x,0,+a)};
    }));
    const labels = {root:t('Root','零点'),min:t('Min','极小'),max:t('Max','极大'),cross:t('Intersection','交点')};
    $('#locations summary').textContent = t('Estimated points','特殊点估计')+' · '+points.length;
    const names = points.map(p=>labels[p.kind]+' '+p.ids.map(id=>'y'+id).join(' / '));
    $('#point-list').replaceChildren(...points.map((p,i)=>{
        const line = document.createElement('div');
        line.textContent = names[i]+' ≈ ('+format(p.x)+', '+format(p.y)+')';
        return line;
    }));
    return points.length ? [{type:'scatter',mode:'markers',x:points.map(p=>p.x),y:points.map(p=>p.y),text:names,
        marker:{size:10,color:points.map(p=>({root:'#119f92',cross:'#e37b21',min:'#527fe0',max:'#cb5797'})[p.kind]),line:{color:'white',width:1}},
        hovertemplate:'%{text} (%{x:.5g}, %{y:.5g})<extra></extra>'}] : [];
}
const values = $('#values');
function renderTable() {
    if (mode || !values.open) return;
    const body = $('#values tbody');
    body.replaceChildren();
    const center = $('#center').valueAsNumber;
    const visible = drafts[0].rows.map((item,i)=>({...item,id:i+1})).filter(item=>item.visible);
    $('#values thead tr').replaceChildren(...['x',...visible.map(item=>'y'+item.id)].map(name=>{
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
analysis.onchange = () => update(true);
point.oninput = $('#from').oninput = $('#to').oninput = () => update(false,30);

function select(next) {
    motion.stop();
    mode = next;
    keypad.reset();
    values.hidden = !!mode;
    $('#calculus').hidden = mode === 1;
    modes.forEach((button,i) => button.setAttribute('aria-pressed',String(i===mode)));
    presets.forEach((button,i) => button.textContent = examples[mode][i][0]);
    $('#extent').textContent = mode ? t('x, y range','x、y 范围') : t('x range','x 范围');
    const draft = drafts[mode];
    syncRows();
    $('#guide').textContent = draft.guide;
    offset.value = draft.b;
    slider.value = draft.a;
    radius.value = draft.r;
    update(true);
}

function update(reset=false, delay=0) {
    const draft = drafts[mode];
    result.textContent = note.textContent = '';
    $('#probe').hidden = !['tangent','derivative'].includes(analysis.value);
    $('#bounds').hidden = analysis.value !== 'integral';
    if (!mode) {
        point.min = -radius.value;
        point.max = radius.value;
    }
    if (reset || draft.r !== radius.value) { revision++; restoredView = undefined; }
    Object.assign(draft,{a:slider.value,b:offset.value,r:radius.value});
    motion.refresh();
    $('output').textContent = 'a = '+draft.a;
    $('output[for="param-b"]').textContent = 'b = '+draft.b;
    keypad.refresh(mode,draft.rows.length>1);
    renderTable();
    save.disabled = true;
    generation++;
    clearTimeout(timer);
    timer = setTimeout(draw, delay);
}

async function draw() {
    if (busy) { queued = true; return; }
    busy = true;
    const surface = mode === 1;
    const current = generation;
    const {rows:list,a,b,r} = drafts[mode];
    const series = [];
    function add({text:source,visible,color},i) {
        const {input,error:message} = rows[i];
        message.textContent = '';
        input.removeAttribute('aria-invalid');
        if (!visible) return;
        try {
            series.push({points:sample(source,surface,+a,+r,+b),id:i+1,color,source});
        } catch (err) {
            message.textContent = !source.trim() ? t('Start with x or choose an example.','输入 x 或选择下方示例。') : source.includes('()') ? t('Fill the empty parentheses.','请填入空括号中的内容。') : err.message === 'domain' ? t('No real samples. Change the range or formula.','采样点没有实数值，请调整范围或公式。') : t('Check the formula. Try ','请检查公式，例如 ')+examples[mode][0][1];
            input.setAttribute('aria-invalid','true');
        }
    }
    try {
        list.forEach(add);
        const extras = surface ? [] : markers(series,a,b);
        if (!surface) extras.push(...overlays({...drafts[0],text:list[0].text},series.find(item=>item.id===1)?.points));
        if (!series.length) {
            chart.style.visibility = 'hidden';
            status.textContent = list.every(item=>!item.visible) ? t('Show a curve to plot it','请先显示一条曲线') : t('Waiting for a valid formula','等待有效公式');
            return;
        }
        if (surface && !gl) throw Error('WebGL');
        plot ??= (await import('plotly.js-gl3d-dist-min')).default;
        const styles = getComputedStyle(lab);
        const color = name => styles.getPropertyValue('--'+name).trim();
        const axis = {gridcolor:color('border-color'),zerolinecolor:color('secondary-text'),showbackground:false};
        if (current !== generation) return;
        const traces = series.map(({points,id,color}) => surface ? {
            ...points,type:'surface',colorscale:'Viridis',showscale:false,connectgaps:false,
            hovertemplate:'x=%{x:.3g}<br>y=%{y:.3g}<br>z=%{z:.4g}<extra></extra>'
        } : {
            ...points,type:'scatter',mode:'lines',connectgaps:false,
            line:{color,width:3,dash:id===2?'dash':'solid'},
            hovertemplate:(list.length>1 ? 'y'+id : 'y')+'=%{y:.4g}<extra></extra>'
        });
        traces.push(...extras);
        const axes = surface ? {scene:{xaxis:axis,yaxis:axis,zaxis:axis,aspectmode:'cube'}} : {
            xaxis:{...axis,range:[-r,+r],title:{text:'x'}}, yaxis:{...axis,title:{text:'y'}}, dragmode:'pan'
        };
        if (restoredView) {
            if (surface) axes.scene.camera = structuredClone(restoredView);
            else { axes.xaxis.range = [...restoredView.x]; axes.yaxis.range = [...restoredView.y]; }
        }
        chart.style.visibility = 'visible';
        await plot.react(chart,traces,{
            showlegend:false,hovermode:surface?'closest':'x unified',
            ...axes, autosize:true, uirevision:String(revision), margin:surface?{l:0,r:0,b:0,t:0}:{l:56,r:25,b:48,t:28},
            font:{color:color('text-color')},paper_bgcolor:getComputedStyle(chart.parentElement.parentElement).backgroundColor,plot_bgcolor:'transparent'
        },{responsive:true,displaylogo:false,displayModeBar:false,scrollZoom:true});
        if (current !== generation) return;
        restoredView = undefined;
        save.disabled = false;
        chart.setAttribute('aria-label',series.map(item=>item.source).join('; ')+', a = '+a+', b = '+b+' '+result.textContent);
        status.textContent = surface ? t('Drag to rotate · Scroll to zoom','拖动旋转 · 滚轮缩放') : t('Drag to pan · Scroll to zoom','拖动平移 · 滚轮缩放');
    } catch (error) {
        console.error(error);
        chart.style.visibility = 'hidden';
        status.textContent = surface ? t('3D unavailable. Check WebGL or switch to 2D.','三维绘图不可用，请检查 WebGL 或切换至二维。') : t('Graph unavailable. Reload to retry.','绘图工具加载失败，请刷新重试。');
    } finally {
        busy = false;
        if (queued) { queued = false; void draw(); }
    }
}

modes.forEach((button,i) => button.onclick = () => select(i));
function loadExample(next,i) {
    const [,text,guide,second] = examples[next][i];
    const list = [curve(text,0)];
    if (second) list.push(curve(second,1));
    Object.assign(drafts[next],{rows:list,guide,a:'1',b:'0'});
    select(next);
}
presets.forEach((button,i) => button.onclick = () => loadExample(mode,i));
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
select(0);

setupStorage(lab,t,()=>({mode,drafts}),state=>{
    drafts.splice(0,2,...state.drafts);
    select(state.mode);
    point.value = state.point;
    update();
    restoredView = state.view;
});
