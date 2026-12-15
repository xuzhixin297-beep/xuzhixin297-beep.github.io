// Playback uses recorded coordinates, never the live solver or its clock.
export function review(host,t,colors){
    const title=document.createElement('summary');title.textContent=t('Replay recording','回放实验记录');
    const c=document.createElement('canvas');c.width=600;c.height=480;
    const button=document.createElement('button'),range=document.createElement('input'),time=document.createElement('output');
    range.type='range';range.min=0;range.step=1;range.setAttribute('aria-label',title.textContent);
    host.append(title,c,range,button,time);
    let frame=0,record;
    const ctx=c.getContext('2d');
    function paint(){
        const i=+range.value,row=record.rows[i];
        const stride=record.labels.includes('A Es (J)')?11:10;
        ctx.clearRect(0,0,600,480);
        for(let k=1,j=0;k<row.length;k+=stride,j++){
            ctx.strokeStyle=ctx.fillStyle=colors[j];ctx.lineWidth=3;ctx.beginPath();
            for(let n=Math.max(0,i-60);n<=i;n++)ctx.lineTo(record.rows[n][k]*60,480-record.rows[n][k+1]*60);
            ctx.stroke();ctx.beginPath();ctx.arc(row[k]*60,480-row[k+1]*60,18,0,Math.PI*2);ctx.fill();
        }
        time.textContent=` ${record.title} · ${row[0].toFixed(3)} s`;
        c.setAttribute('aria-label',time.textContent);
    }
    function pause(){cancelAnimationFrame(frame);frame=0;button.textContent=t('Replay','播放记录')}
    range.oninput=()=>{pause();paint()};
    host.ontoggle=()=>{if(!host.open)pause()};
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
    button.onclick=()=>{
        if(frame)return pause();
        if(range.value===range.max)range.value=0;
        const origin=performance.now()-record.rows[+range.value][0]*1000;
        function tick(now){
            if(!host.getClientRects().length)return pause();
            let i=+range.value;
            while(i<record.rows.length-1&&record.rows[i+1][0]*1000<=now-origin)i++;
            range.value=i;paint();
            if(i===record.rows.length-1)pause();else frame=requestAnimationFrame(tick);
        }
        button.textContent=t('Pause replay','暂停回放');frame=requestAnimationFrame(tick);
    };
    return (data,active)=>{
        host.hidden=active||!data||data.rows.length<2;
        if(host.hidden){pause();return}
        if(record!==data){record=data;pause();range.max=data.rows.length-1;range.value=0;paint()}
    };
}
