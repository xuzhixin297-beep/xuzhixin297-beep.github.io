import { interval } from '../lib/experiment-analysis.js';
import { csv } from '../lib/physics-record.js';

const capacity = 1201; // One minute at 20 Hz, including both endpoints.
const labels = ['t (s)', 'x (m)', 'y (m)', 'vx (m/s)', 'vy (m/s)', 'angle (rad)', 'omega (rad/s)',
    'mass (kg)', 'inertia (kg m²)', 'v (m/s)', 'Ek (J)', 'px (kg m/s)', 'py (kg m/s)'];
const fmt = n => Number.isFinite(n) ? String(+n.toPrecision(6)) : '—';

// Regress on elapsed time in the retained window, orthogonalizing the quadratic term.
function regress(rows, column, degree) {
    const n = rows.length, origin = rows[0][0];
    if (n <= degree) return null;
    const mean = fn => rows.reduce((sum, row) => sum + fn(row), 0) / n;
    const base = rows[0][column];
    const mx = mean(r => r[0] - origin), my = base + mean(r => r[column] - base);
    const x = r => r[0] - origin - mx, y = r => r[column] - my;
    const xx = mean(r => x(r) ** 2);
    const skew = mean(r => x(r) ** 3) / xx;
    const q = r => x(r) ** 2 - xx - skew * x(r);
    const a = degree === 2 ? mean(r => q(r) * y(r)) / mean(r => q(r) ** 2) : 0;
    const slope = mean(r => x(r) * y(r)) / xx - a * skew;
    const b = slope - 2 * a * mx, c = my - slope * mx + a * (mx ** 2 - xx);
    if (![a,b,c].every(Number.isFinite)) return null;
    const predict = u => (a * u + b) * u + c;
    const variance = mean(r => y(r) ** 2);
    const score = variance ? 1 - mean(r => (predict(r[0] - origin) - r[column]) ** 2) / variance : null;
    const term = v => `${v < 0 ? ' − ' : ' + '}${fmt(Math.abs(v))}`;
    const equation = (degree === 2 ? `${fmt(a)}τ²${term(b)}` : fmt(b)) + `τ${term(c)}`;
    return { predict, text: `Y = ${equation} · τ = t − (${fmt(origin)} s) · R² = ${fmt(score)}` };
}

export function rigidPlot(host, t, onSeek = () => {}) {
    const box = document.createElement('div');
    box.className = 'rigid-plot';
    box.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums';
    box.innerHTML = `<strong>${t('Selected body · time series','选中物体 · 时间曲线')}</strong>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
            <label style="min-width:0">Y <select style="max-width:90%"></select></label>
            <label>${t('Fit','拟合')} <select><option value="0">${t('None','无')}</option><option value="1">${t('Linear','线性')}</option><option value="2">${t('Quadratic','二次')}</option></select></label>
            <button type="button" data-csv>CSV ↓</button>
        </div>
        <svg viewBox="0 0 420 190" role="img" style="display:block;width:100%;height:auto;background:#f8fafc;border-radius:10px;cursor:crosshair;font:13px system-ui">
            <path d="M84 16H406M84 88H406M84 160H406M84 16V160M245 16V160M406 16V160" stroke="#dbe5ec" fill="none"/>
            <g fill="#475569" text-anchor="end"><text x="79" y="21"/><text x="79" y="93"/><text x="79" y="165"/><text x="406" y="182"/><text x="84" y="182" text-anchor="start"/></g>
            <path data-peer fill="none" stroke="#6d4ac4" stroke-width="2" stroke-dasharray="2 3"/>
            <path data-series fill="none" stroke="#087c75" stroke-width="2.5"/>
            <path data-fit fill="none" stroke="#b44112" stroke-width="2" stroke-dasharray="6 4"/>
            <circle r="4" fill="#172554"/>
        </svg>
        <small data-legend></small><small data-fit-text></small>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <input type="range" min="0" step="1" style="flex:1;min-width:70px" aria-label="${t('Sample','采样点')}">
            <button type="button" data-live>${t('Follow latest','跟随最新')}</button>
        </div>
        <small data-reading></small><small data-count></small>`;
    host.append(box);
    const $ = selector => box.querySelector(selector);
    const [axis, fit] = box.querySelectorAll('select');
    const svg = $('svg'), slider = $('input'), live = $('[data-live]'), download = $('[data-csv]');
    const ticks = svg.querySelectorAll('text');
    const frames = [];
    let active=0, peer=-1;
    const rowFor = (time,{x,y,vx,vy,angle,omega,mass,inertia}) => {
        const speed=Math.hypot(vx,vy), energy=(mass*speed**2+inertia*omega**2)/2;
        return [time,x,y,vx,vy,angle,omega,mass,inertia,speed,energy,mass*vx,mass*vy];
    };
    const series = id => frames.map(f=>rowFor(f.time,f.bodies[id]));
    let selectedTime = null, timer = null;
    for (const label of labels.slice(1)) axis.add(new Option(label));
    download.textContent = t('Export CSV','导出 CSV');
    const all=document.createElement('button');all.type='button';all.dataset.allCsv='';
    all.textContent=t('All bodies · CSV','全部物体 · CSV');download.after(all);
    download.onclick = () => save(labels,series(active),'rigid');
    all.onclick = () => save(['body',...labels],frames.flatMap(f=>f.bodies.map((b,i)=>[i+1,...rowFor(f.time,b)])),'rigid-all');
    function save(labels,rows,name){
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob(['\ufeff', csv({ labels, rows })], { type: 'text/csv;charset=utf-8' }));
        link.download = `physiilab-${name}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };

    function render() {
        clearTimeout(timer);
        timer = null;
        const rows=series(active), other=peer>=0&&peer!==active?series(peer):[];
        const i = axis.selectedIndex + 1, degree = Number(fit.value), last = rows.length - 1;
        svg.setAttribute('aria-label', `${labels[i]} / t (s)`);
        all.disabled = download.disabled = last < 0;
        slider.disabled = last < 1;
        slider.max = String(Math.max(0, last));
        live.disabled = selectedTime === null;
        $('[data-count]').textContent = `${rows.length} / ${capacity} · ${t('Rolling samples · up to 20 Hz','滚动采样 · 最高 20 Hz')}`;
        $('[data-fit-text]').textContent = '';
        $('circle').style.display = last < 0 ? 'none' : '';
        $('[data-peer]').removeAttribute('d');
        $('[data-legend]').textContent='';
        $('[data-fit]').removeAttribute('d');
        if (last < 0) {
            $('[data-series]').removeAttribute('d');
            ticks.forEach(tick => tick.textContent = '');
            $('[data-reading]').textContent = t('Select a body and run to record.','选中物体并运行以采样。');
            return;
        }
        const start = rows[0][0], duration = rows[last][0] - start;
        const model = degree && regress(rows, i, degree);
        const curve = model ? Array.from({ length: 81 }, (_, k) => model.predict(duration * k / 80)) : [];
        if (degree) $('[data-fit-text]').textContent = model ? `${t('Dashed fit','虚线拟合')} · ${model.text}` : t(`Need ${degree+1} samples.`,`至少需要 ${degree+1} 个采样点。`);
        const values = [...rows,...other].map(row => row[i]);
        const min = Math.min(...values, ...curve), max = Math.max(...values, ...curve);
        const pad = (max - min) * .06 || Math.max(1, Math.abs(min) * .05);
        const X = time => 84 + 322 * (time - start) / (duration || 1);
        const Y = v => 16 + 144 * (max - v + pad) / (max - min + 2 * pad);
        [max + pad, (max + min) / 2, min - pad, rows[last][0], start].forEach((v,k) => {
            ticks[k].textContent = k < 3 ? String(+v.toPrecision(4)) : `${fmt(v)} s`;
        });
        $('[data-series]').setAttribute('d', 'M' + rows.map(r => `${X(r[0]).toFixed(1)},${Y(r[i]).toFixed(1)}`).join(' '));
        if (model) $('[data-fit]').setAttribute('d', 'M' + curve.map((v,k) => `${84 + 322*k/80},${Y(v)}`).join(' '));
        const index = cursor();
        const row = rows[index];
        if(other.length){
            $('[data-peer]').setAttribute('d','M'+other.map(r=>`${X(r[0]).toFixed(1)},${Y(r[i]).toFixed(1)}`).join(' '));
            $('[data-legend]').textContent=`${t('Solid','实线')} #${active+1}: ${fmt(row[i])} · ${t('Dotted','点线')} #${peer+1}: ${fmt(other[index][i])} · Δ = ${fmt(row[i]-other[index][i])} · ${labels[i]}`;
        }
        slider.value = String(index);
        $('circle').setAttribute('cx', X(row[0]));
        $('circle').setAttribute('cy', Y(row[i]));
        const { slope, area } = interval(rows, 0, i, 0, index);
        const unit = labels[i].split('(')[1].slice(0,-1);
        $('[data-reading]').textContent = `t = ${fmt(row[0])} s · ${labels[i]} = ${fmt(row[i])} · ${t('From window start: slope','自窗口起点：斜率')} ${fmt(slope)} (${unit})/s · ${t('Area','积分')} ${fmt(area)} (${unit})·s`;
    }
    axis.onchange = fit.onchange = render;
    function seek(index,notify=true){
        selectedTime=index===null?null:frames[index].time;
        render();if(notify)onSeek(selectedTime);
    }
    slider.oninput=()=>seek(slider.valueAsNumber);
    live.onclick=()=>seek(null);
    svg.onclick=event=>{
        if(!frames.length)return;
        const rect=svg.getBoundingClientRect();
        const fraction=((event.clientX-rect.left)*420/rect.width-84)/322;
        const time=frames[0].time+fraction*(frames.at(-1).time-frames[0].time);
        seek(frames.reduce((best,f,i)=>Math.abs(f.time-time)<Math.abs(frames[best].time-time)?i:best,0));
    };
    function reset(){frames.length=0;selectedTime=null;render()}
    function sample(time,body){
        const bodies=Array.isArray(body)?body:[body];
        if(!Number.isFinite(time)||!bodies.length||bodies.some(b=>!b||!rowFor(time,b).every(Number.isFinite)))return;
        if(frames.length&&(time-frames.at(-1).time<.05-1e-9||frames[0].bodies.length!==bodies.length))return;
        frames.push({time,bodies});
        if(frames.length>capacity)frames.shift();
        if(frames.length===1)render();else timer??=setTimeout(render,100);
    }
    function focus(id,compare){active=id;peer=compare;render()}
    function cursor(){return selectedTime===null?frames.length-1:Math.max(0,frames.findIndex(f=>f.time>=selectedTime))}
    function view(){
        const end=cursor();
        return {current:selectedTime===null?null:frames[end],end,last:frames.length-1,frames};
    }
    reset();
    return {reset,sample,focus,seek,view};
}
