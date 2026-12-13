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
const examples = [
    [[t('Wave','正弦波'),'sin(a*x)'],[t('Parabola','抛物线'),'a*x^2'],[t('Decay','衰减振荡'),'exp(-abs(x))*cos(5*a*x)']],
    [[t('Ripples','涟漪'),'cos(a*sqrt(x^2+y^2))'],[t('Saddle','马鞍面'),'a*(x^2-y^2)'],[t('Waves','波浪'),'sin(a*x)*cos(y)']]
];
const drafts = examples.map(group => ({text:group[0][1],a:'1',r:'5'}));
let mode = 0, revision = 0, timer, busy = false, queued = false, plot;
const gl = !!document.createElement('canvas').getContext('webgl2');

function select(next) {
    mode = next;
    modes.forEach((button,i) => button.setAttribute('aria-pressed',String(i===mode)));
    presets.forEach((button,i) => button.textContent = examples[mode][i][0]);
    $('#lhs').textContent = mode ? 'z =' : 'y =';
    $('#extent').textContent = mode ? t('x, y range','x、y 范围') : t('x range','x 范围');
    const draft = drafts[mode];
    expr.value = draft.text;
    slider.value = draft.a;
    radius.value = draft.r;
    update(true);
}

function update(reset=false, delay=0) {
    const draft = drafts[mode];
    if (reset || draft.r !== radius.value || draft.text !== expr.value) revision++;
    Object.assign(draft,{text:expr.value,a:slider.value,r:radius.value});
    $('output').textContent = `a = ${slider.value}`;
    clearTimeout(timer);
    timer = setTimeout(draw, delay);
}

async function draw() {
    if (busy) { queued = true; return; }
    busy = true;
    const surface = mode === 1;
    const {text,a,r} = drafts[mode];
    problem.textContent = '';
    expr.removeAttribute('aria-invalid');
    try {
        let points;
        try { points = sample(text,surface,+a,+r); }
        catch (err) {
            problem.textContent = err.message === 'domain' ? t('No real samples. Change the range or formula.','采样点没有实数值，请调整范围或公式。') : t(`Check the formula. Try ${examples[mode][0][1]}`,`请检查公式，例如 ${examples[mode][0][1]}`);
            expr.setAttribute('aria-invalid','true');
            chart.style.visibility = 'hidden';
            status.textContent = t('Waiting for a valid formula','等待有效公式');
            return;
        }
        if (surface && !gl) throw Error('WebGL');
        plot ??= (await import('plotly.js-gl3d-dist-min')).default;
        const styles = getComputedStyle(lab);
        const color = name => styles.getPropertyValue('--'+name).trim();
        const axis = {gridcolor:color('border-color'),zerolinecolor:color('secondary-text'),showbackground:false};
        const trace = surface ? {type:'surface',colorscale:'Viridis',showscale:false} : {type:'scatter',mode:'lines',line:{color:color('ink'),width:3}};
        const axes = surface ? {scene:{xaxis:axis,yaxis:axis,zaxis:axis,aspectmode:'cube'}} : {
            xaxis:{...axis,range:[-r,+r],title:{text:'x'}}, yaxis:{...axis,title:{text:'y'}}, dragmode:'pan'
        };
        chart.style.visibility = 'visible';
        await plot.react(chart,[{...trace,...points,connectgaps:false,hovertemplate:surface?'x=%{x:.3g}<br>y=%{y:.3g}<br>z=%{z:.4g}<extra></extra>':'x=%{x:.3g}<br>y=%{y:.4g}<extra></extra>'}],{
            ...axes, autosize:true, uirevision:String(revision), margin:surface?{l:0,r:0,b:0,t:0}:{l:56,r:25,b:48,t:28},
            font:{color:color('text-color')},paper_bgcolor:'transparent',plot_bgcolor:'transparent'
        },{responsive:true,displaylogo:false,displayModeBar:false,scrollZoom:true});
        chart.setAttribute('aria-label',`${text}, a = ${a}`);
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
    expr.value = examples[mode][i][1]; slider.value = '1'; update(true);
});
expr.oninput = () => update(false,200);
slider.oninput = () => update(false,30);
radius.onchange = $('#reset').onclick = () => update(true);
new MutationObserver(() => update()).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
select(0);
