export function plot(host,t){
    const box=document.createElement('div');box.className='experiment-plot';
    box.innerHTML=`<label>X <select></select></label><label>Y <select></select></label>
        <canvas width="900" height="580" role="img"></canvas><small></small>`;
    host.append(box);
    const [x,y]=box.querySelectorAll('select'),c=box.querySelector('canvas'),ctx=c.getContext('2d');
    let data;
    function render(){
        if(!data)return;
        const {labels,rows}=data;
        const ix=x.selectedIndex,iy=y.selectedIndex;
        const bounds=i=>{
            let lo=Infinity,hi=-Infinity;
            for(const row of rows){lo=Math.min(lo,row[i]);hi=Math.max(hi,row[i])}
            const pad=hi===lo?Math.max(1,Math.abs(lo)*.05):Math.max((hi-lo)*.04,Math.abs(lo)*.001,1e-10);
            return [lo-pad,hi+pad];
        };
        const [a,b]=bounds(ix),[d,e]=bounds(iy);
        ctx.clearRect(0,0,900,580);ctx.font='26px system-ui';ctx.fillStyle='#475569';ctx.strokeStyle='#dbe5ec';ctx.lineWidth=2;
        ctx.beginPath();
        for(let j=0;j<=4;j++){
            const u=150+173*j,v=510-119*j;
            ctx.moveTo(u,34);ctx.lineTo(u,510);ctx.moveTo(150,v);ctx.lineTo(842,v);
            ctx.textAlign='center';ctx.fillText(String(+(a+(b-a)*j/4).toPrecision(4)),u,553,114);
            ctx.textAlign='right';ctx.fillText(String(+(d+(e-d)*j/4).toPrecision(4)),135,v+9,130);
        }
        ctx.stroke();ctx.beginPath();ctx.strokeStyle='#087c75';ctx.lineWidth=4;
        let u,v;
        for(const row of rows){u=150+692*(row[ix]-a)/(b-a);v=510-476*(row[iy]-d)/(e-d);ctx.lineTo(u,v)}
        ctx.stroke();ctx.beginPath();ctx.arc(u,v,8,0,Math.PI*2);ctx.fillStyle='#dc5621';ctx.fill();
        const title=`${labels[iy]} vs ${labels[ix]} · ${rows.length} ${t('samples','个采样点')}`;
        c.setAttribute('aria-label',title);box.querySelector('small').textContent=title;
    }
    x.onchange=y.onchange=render;
    return record=>{
        if(data!==record){
            data=record;
            for(const s of [x,y])s.replaceChildren(...record.labels.map(label=>new Option(label)));
            y.selectedIndex=5;
        }
        render();
    };
}
