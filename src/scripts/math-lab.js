import { sample } from '../lib/math-lab.js';

const lab = document.querySelector('#lab');
const $ = selector => lab.querySelector(selector);
const zh = location.pathname.startsWith('/zh-cn/');
const t = (en,cn) => zh ? cn : en;
if (zh) lab.querySelectorAll('[data-cn]').forEach(el => el.textContent = el.dataset.cn);
const chart = $('#chart'), expr = $('#expr'), slider = $('#param'), radius = $('#radius');
const status = $('#status'), problem = $('#problem');
const modes = lab.querySelectorAll('.modes button');
const presets = lab.querySelectorAll('.presets button');
const other = $('#other'), compare = $('#compare'), offset = $('#param-b'), save = $('#save');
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
const drafts = examples.map(group => ({text:group[0][1],guide:group[0][2],second:'cos(x)',compare:false,a:'1',b:'0',r:'5'}));
let generation = 0;
let mode = 0, revision = 0, timer, busy = false, queued = false, plot;
const gl = !!document.createElement('canvas').getContext('webgl2');

function select(next) {
    mode = next;
    modes.forEach((button,i) => button.setAttribute('aria-pressed',String(i===mode)));
    presets.forEach((button,i) => button.textContent = examples[mode][i][0]);
    $('#extent').textContent = mode ? t('x, y range','x、y 范围') : t('x range','x 范围');
    const draft = drafts[mode];
    expr.value = draft.text;
    $('#comparison').hidden = mode === 1;
    $('#guide').textContent = draft.guide;
    other.value = draft.second;
    compare.checked = draft.compare;
    offset.value = draft.b;
    slider.value = draft.a;
    radius.value = draft.r;
    update(true);
}

function update(reset=false, delay=0) {
    const draft = drafts[mode];
    if (reset || draft.r !== radius.value || draft.text !== expr.value) revision++;
    Object.assign(draft,{text:expr.value,second:other.value,compare:compare.checked,a:slider.value,b:offset.value,r:radius.value});
    $('#second').hidden = !draft.compare;
    $('#lhs').textContent = mode ? 'z =' : draft.compare ? 'y₁ =' : 'y =';
    $('output').textContent = 'a = '+draft.a;
    $('output[for="param-b"]').textContent = 'b = '+draft.b;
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
    const {text,a,b,r,second,compare:paired} = drafts[mode];
    const series = [];
    function add(input, message, source, dashed) {
        message.textContent = '';
        input.removeAttribute('aria-invalid');
        if (source === undefined) return;
        try {
            series.push({points:sample(source,surface,+a,+r,+b),dashed,source});
        } catch (err) {
            message.textContent = err.message === 'domain' ? t('No real samples. Change the range or formula.','采样点没有实数值，请调整范围或公式。') : t('Check the formula. Try ','请检查公式，例如 ')+examples[mode][0][1];
            input.setAttribute('aria-invalid','true');
        }
    }
    try {
        add(expr,problem,text,false);
        add(other,$('#other-error'),paired ? second : undefined,true);
        if (!series.length) {
            chart.style.visibility = 'hidden';
            status.textContent = t('Waiting for a valid formula','等待有效公式');
            return;
        }
        if (surface && !gl) throw Error('WebGL');
        plot ??= (await import('plotly.js-gl3d-dist-min')).default;
        const styles = getComputedStyle(lab);
        const color = name => styles.getPropertyValue('--'+name).trim();
        const axis = {gridcolor:color('border-color'),zerolinecolor:color('secondary-text'),showbackground:false};
        if (current !== generation) return;
        const traces = series.map(({points,dashed}) => surface ? {
            ...points,type:'surface',colorscale:'Viridis',showscale:false,connectgaps:false,
            hovertemplate:'x=%{x:.3g}<br>y=%{y:.3g}<br>z=%{z:.4g}<extra></extra>'
        } : {
            ...points,type:'scatter',mode:'lines',connectgaps:false,
            line:{color:color(dashed?'contrast':'ink'),width:3,dash:dashed?'dash':'solid'},
            hovertemplate:(paired ? (dashed?'y₂':'y₁') : 'y')+'=%{y:.4g}<extra></extra>'
        });
        const axes = surface ? {scene:{xaxis:axis,yaxis:axis,zaxis:axis,aspectmode:'cube'}} : {
            xaxis:{...axis,range:[-r,+r],title:{text:'x'}}, yaxis:{...axis,title:{text:'y'}}, dragmode:'pan'
        };
        chart.style.visibility = 'visible';
        await plot.react(chart,traces,{
            showlegend:false,hovermode:surface?'closest':'x unified',
            ...axes, autosize:true, uirevision:String(revision), margin:surface?{l:0,r:0,b:0,t:0}:{l:56,r:25,b:48,t:28},
            font:{color:color('text-color')},paper_bgcolor:getComputedStyle(chart.parentElement.parentElement).backgroundColor,plot_bgcolor:'transparent'
        },{responsive:true,displaylogo:false,displayModeBar:false,scrollZoom:true});
        if (current !== generation) return;
        save.disabled = false;
        chart.setAttribute('aria-label',series.map(item=>item.source).join('; ')+', a = '+a+', b = '+b);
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
presets.forEach((button,i) => button.onclick = () => {
    const [,text,guide,second] = examples[mode][i];
    Object.assign(drafts[mode],{text,guide,compare:!!second,a:'1',b:'0'});
    if (second) drafts[mode].second = second;
    select(mode);
});
expr.oninput = other.oninput = compare.onchange = () => {
    drafts[mode].guide = $('#guide').textContent = '';
    update(true,150);
};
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
