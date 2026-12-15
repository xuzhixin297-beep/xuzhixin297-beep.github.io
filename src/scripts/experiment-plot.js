import { interval, measurementError, previousCurve } from '../lib/experiment-analysis.js';

const fmt = n => Number.isFinite(n) ? String(+n.toPrecision(6)) : '—';
const unit = label => label.match(/\((.*)\)$/)?.[1] ?? '';

function bounds(indices, rows, other, reference) {
    let lo = Infinity, hi = -Infinity;
    function include(v) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (const i of indices) for (const row of rows) include(row[i]);
    if (other) for (const row of other.rows) include(row[other.column]);
    if (Number.isFinite(reference)) include(reference);
    const pad = hi === lo ? Math.max(1, Math.abs(lo) * .05) : Math.max((hi-lo)*.04, Math.abs(lo)*.001, 1e-10);
    return [lo-pad, hi+pad];
}

export function plot(host,t){
    const box=document.createElement('div');box.className='experiment-plot';
    box.innerHTML=`<label>X <select></select></label><label>Y <select></select></label>
        <label>Y₂ <select></select></label><label>Y₃ <select></select></label>
        <canvas width="900" height="580" role="img"></canvas><small></small>
        <details class="experiment-analysis" hidden>
            <summary>${t('Analyze Y & compare runs','分析主曲线 Y 与对比实验')}</summary>
            <div>${t('Tap the plot to alternate A and B on Y, or adjust the sample sliders.','点击图表轮流选取主曲线上的 A、B 点，或拖动采样滑块。')}</div>
            <label>A <input type="range" min="1" step="1"></label><div data-a></div>
            <label>B <input type="range" min="1" step="1"></label><div data-b></div>
            <button type="button" data-reset>${t('Full range · follow latest','全区间 · 跟随最新点')}</button>
            <div data-result></div>
            <label>${t('Theoretical Y · optional','理论 Y 值（选填）')}<input type="number" step="any" min="-1e15" max="1e15"></label>
            <div data-error></div>
            <button type="button" data-compare aria-pressed="false">${t('Overlay previous Y','叠加上次实验的 Y')}</button>
            <div data-status></div>
        </details>`;
    host.append(box);
    const $=s=>box.querySelector(s);
    const [x,y,y2,y3]=box.querySelectorAll('select'),c=$('canvas'),ctx=c.getContext('2d');
    const panel=$('details'), [start,end,theory]=box.querySelectorAll('input'), compare=$('[data-compare]');
    let data, previous, follow=true, next=start;
    function options(){
        for(const extra of [y2,y3]){
            const old=extra.value;
            extra.replaceChildren(new Option(t('None','不叠加'),''));
            data.labels.forEach((label,i)=>{
                if(i!==y.selectedIndex&&unit(label)===unit(y.value))extra.add(new Option(label,String(i)));
            });
            extra.value=old;if(extra.selectedIndex<0)extra.selectedIndex=0;
        }
    }
    function analyze(rows,ix,iy,X,Y,reference){
        start.max=end.max=String(rows.length);
        if(follow)end.value=end.max;
        const first=start.valueAsNumber-1,last=end.valueAsNumber-1;
        const xu=unit(x.value),yu=unit(y.value);
        for(const [index,name,target] of [[first,'A',$('[data-a]')],[last,'B',$('[data-b]')]]){
            const row=rows[index],u=X(row[ix]),v=Y(row[iy]);
            target.textContent=`${name} #${index+1} · X = ${fmt(row[ix])} ${xu} · Y = ${fmt(row[iy])} ${yu}`;
            ctx.beginPath();ctx.arc(u,v,11,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();
            ctx.strokeStyle=ctx.fillStyle='#172554';ctx.lineWidth=4;ctx.stroke();
            ctx.textAlign=name==='A'?'right':'left';ctx.fillText(name,u+(name==='A'?-16:16),v+9);
        }
        const {slope,area}=interval(rows,ix,iy,first,last);
        $('[data-result]').textContent=`${t('Secant slope','区间斜率')}: ${slope===null?t('undefined (ΔX = 0)','无定义（ΔX = 0）'):`${fmt(slope)} (${yu})/(${xu})`} · ${t('Signed trapezoidal area A → B','有向梯形面积 A → B')}: ${fmt(area)} (${yu})·(${xu})`;
        let error=theory.validity.valid?'':t('Enter a number between −10¹⁵ and 10¹⁵.','请输入 −10¹⁵ 至 10¹⁵ 的数值。');
        if(Number.isFinite(reference)){
            const {absolute,percent}=measurementError(rows[last][iy],reference);
            error=`${t('B · absolute error','B 点绝对误差')}: ${fmt(absolute)} ${yu} · ${t('Relative error','相对误差')}: ${percent===null?t('undefined at zero','理论值为零时无定义'):fmt(percent)+'%'}`;
        }
        $('[data-error]').textContent=error;
        c.onclick=event=>{
            const rect=c.getBoundingClientRect();
            const u=(event.clientX-rect.left)*c.width/rect.width,v=(event.clientY-rect.top)*c.height/rect.height;
            let best=Infinity,index=0;
            rows.forEach((row,i)=>{
                const distance=(X(row[ix])-u)**2+(Y(row[iy])-v)**2;
                if(distance<best){best=distance;index=i;}
            });
            next.value=String(index+1);
            next.oninput();
        };
    }
    function render(){
        c.onclick=null;
        if(!data)return;
        const {labels,rows}=data;
        const ix=x.selectedIndex,iy=y.selectedIndex;
        const series=[...new Set([iy,...[y2,y3].filter(s=>s.value).map(s=>Number(s.value))])];
        const title=`${series.map((i,j)=>['━','┄','···'][j]+' '+labels[i]).join(' / ')} vs ${labels[ix]} · ${rows.length} ${t('samples','个采样点')}`;
        c.setAttribute('aria-label',title);$('small').textContent=title;
        ctx.clearRect(0,0,900,580);
        panel.hidden=!rows.length;
        if(!rows.length)return;
        const matching=previousCurve(previous,labels[ix],labels[iy]);
        const overlay=panel.open && compare.getAttribute('aria-pressed')==='true' ? matching : null;
        const reference=panel.open && theory.validity.valid ? theory.valueAsNumber : NaN;
        if(panel.open){
            compare.disabled=!matching;
            $('[data-status]').textContent=!previous?t('Record or import another run here to compare.','在这里再次录制或导入即可比较。'):
                !matching?t('Previous run lacks this X or Y.','上次实验没有对应的 X 或 Y。'):
                overlay?`${t('Gray dashed: previous Y','灰色虚线：上次实验 Y')} · ${matching.rows.length} ${t('samples','个采样点')}`:'';
        }
        const [a,b]=bounds([ix],rows,overlay && {rows:overlay.rows,column:overlay.ix});
        const [d,e]=bounds(series,rows,overlay && {rows:overlay.rows,column:overlay.iy},reference);
        const X=value=>150+692*(value-a)/(b-a),Y=value=>510-476*(value-d)/(e-d);
        ctx.font='26px system-ui';ctx.fillStyle='#475569';ctx.strokeStyle='#dbe5ec';ctx.lineWidth=2;
        ctx.beginPath();
        for(let j=0;j<=4;j++){
            const u=150+173*j,v=510-119*j;
            ctx.moveTo(u,34);ctx.lineTo(u,510);ctx.moveTo(150,v);ctx.lineTo(842,v);
            ctx.textAlign='center';ctx.fillText(String(+(a+(b-a)*j/4).toPrecision(4)),u,553,114);
            ctx.textAlign='right';ctx.fillText(String(+(d+(e-d)*j/4).toPrecision(4)),135,v+9,130);
        }
        ctx.stroke();
        function curve(samples,h,k,color,dash){
            ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=5;ctx.setLineDash(dash);
            for(const row of samples)ctx.lineTo(X(row[h]),Y(row[k]));
            ctx.stroke();ctx.setLineDash([]);
            const row=samples.at(-1);
            ctx.beginPath();ctx.arc(X(row[h]),Y(row[k]),8,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
        }
        if(overlay)curve(overlay.rows,overlay.ix,overlay.iy,'#64748b',[32,14]);
        if(Number.isFinite(reference)){
            ctx.beginPath();ctx.strokeStyle='#be185d';ctx.lineWidth=4;ctx.setLineDash([14,7,3,7]);
            ctx.moveTo(150,Y(reference));ctx.lineTo(842,Y(reference));ctx.stroke();ctx.setLineDash([]);
        }
        series.forEach((i,j)=>curve(rows,ix,i,['#087c75','#cf5122','#6846ba'][j],[[],[18,9],[5,8]][j]));
        if(panel.open)analyze(rows,ix,iy,X,Y,reference);
    }
    x.onchange=y2.onchange=y3.onchange=render;
    y.onchange=()=>{theory.value='';options();render()};
    panel.ontoggle=theory.oninput=render;
    start.oninput=()=>{next=end;render()};
    end.oninput=()=>{follow=false;next=start;render()};
    compare.onclick=()=>{
        compare.setAttribute('aria-pressed',String(compare.getAttribute('aria-pressed')!=='true'));
        render();
    };
    function reset(){start.value='1';follow=true;next=start;render()}
    $('[data-reset]').onclick=reset;
    return record=>{
        if(data!==record){
            if(data?.rows.length)previous={labels:data.labels.slice(),rows:data.rows.map(row=>row.slice())};
            data=record;
            for(const s of [x,y])s.replaceChildren(...record.labels.map(label=>new Option(label)));
            y.selectedIndex=Math.min(5,record.labels.length-1);y2.value=y3.value='';options();
            if(record.labels.includes('A Es (J)')){
                y.selectedIndex=6;options();y2.value='11';y3.value='8';
            }
            theory.value='';
            return reset();
        }
        render();
    };
}
