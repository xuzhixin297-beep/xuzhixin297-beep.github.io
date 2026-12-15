export function plot(host,t){
    const box=document.createElement('div');box.className='experiment-plot';
    box.innerHTML=`<label>X <select></select></label><label>Y <select></select></label>
        <label>Y₂ <select></select></label><label>Y₃ <select></select></label>
        <canvas width="900" height="580" role="img"></canvas><small></small>`;
    host.append(box);
    const [x,y,y2,y3]=box.querySelectorAll('select'),c=box.querySelector('canvas'),ctx=c.getContext('2d');
    let data;
    function options(){
        const unit=label=>label.slice(label.indexOf('('));
        for(const extra of [y2,y3]){
            const old=extra.value;
            extra.replaceChildren(new Option(t('None','不叠加'),''));
            data.labels.forEach((label,i)=>{
                if(i!==y.selectedIndex&&unit(label)===unit(y.value))extra.add(new Option(label,String(i)));
            });
            extra.value=old;if(extra.selectedIndex<0)extra.selectedIndex=0;
        }
    }
    function render(){
        if(!data)return;
        const {labels,rows}=data;
        const ix=x.selectedIndex,iy=y.selectedIndex;
        const series=[...new Set([iy,...[y2,y3].filter(s=>s.value).map(s=>Number(s.value))])];
        const bounds=indices=>{
            let lo=Infinity,hi=-Infinity;
            for(const i of indices)for(const row of rows){lo=Math.min(lo,row[i]);hi=Math.max(hi,row[i])}
            const pad=hi===lo?Math.max(1,Math.abs(lo)*.05):Math.max((hi-lo)*.04,Math.abs(lo)*.001,1e-10);
            return [lo-pad,hi+pad];
        };
        const [a,b]=bounds([ix]),[d,e]=bounds(series);
        ctx.clearRect(0,0,900,580);ctx.font='26px system-ui';ctx.fillStyle='#475569';ctx.strokeStyle='#dbe5ec';ctx.lineWidth=2;
        ctx.beginPath();
        for(let j=0;j<=4;j++){
            const u=150+173*j,v=510-119*j;
            ctx.moveTo(u,34);ctx.lineTo(u,510);ctx.moveTo(150,v);ctx.lineTo(842,v);
            ctx.textAlign='center';ctx.fillText(String(+(a+(b-a)*j/4).toPrecision(4)),u,553,114);
            ctx.textAlign='right';ctx.fillText(String(+(d+(e-d)*j/4).toPrecision(4)),135,v+9,130);
        }
        ctx.stroke();
        const keys=['━','┄','···'];
        series.forEach((i,j)=>{
        ctx.beginPath();ctx.strokeStyle=['#087c75','#cf5122','#6846ba'][j];ctx.lineWidth=5;
        ctx.setLineDash([[],[18,9],[5,8]][j]);
        let u,v;
        for(const row of rows){u=150+692*(row[ix]-a)/(b-a);v=510-476*(row[i]-d)/(e-d);ctx.lineTo(u,v)}
        ctx.stroke();ctx.beginPath();ctx.arc(u,v,8,0,Math.PI*2);ctx.fillStyle=ctx.strokeStyle;ctx.fill();ctx.setLineDash([]);
        });
        const title=`${series.map((i,j)=>keys[j]+' '+labels[i]).join(' / ')} vs ${labels[ix]} · ${rows.length} ${t('samples','个采样点')}`;
        c.setAttribute('aria-label',title);box.querySelector('small').textContent=title;
    }
    x.onchange=y2.onchange=y3.onchange=render;
    y.onchange=()=>{options();render()};
    return record=>{
        if(data!==record){
            data=record;
            for(const s of [x,y])s.replaceChildren(...record.labels.map(label=>new Option(label)));
            y.selectedIndex=5;y2.value=y3.value='';options();
            if(record.labels.includes('A Es (J)')){
                y.selectedIndex=6;options();y2.value='11';y3.value='8';
            }
        }
        render();
    };
}
