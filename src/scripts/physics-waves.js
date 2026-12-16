import {initial,modes,ranges,refract,sample,valid} from '../lib/physics-waves.js';

export function waves(host,t,embedded){
    const add=(parent,tag,text='')=>{
        const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
    };
    const names=[t('Travelling wave','行波'),t('Standing wave','驻波'),t('Two sources','双源干涉'),t('Refraction','折射与全反射')];
    const labels={speed:t('Speed','波速')+' (m/s)',frequency:t('Frequency','频率')+' (Hz)',amplitude:t('Source amplitude','单波振幅')+' (m)',probe:t('Probe x','探针 x')+' (m)',separation:t('Spacing','源间距')+' (m)',phase:t('Phase lead','右源超前相位')+' (°)',angle:t('Incidence','入射角')+' (°)',n1:t('Upper index','上层折射率')+' n₁',n2:t('Lower index','下层折射率')+' n₂'};
    const menu=add(host,'nav'),stage=add(host,'div'),canvas=add(stage,'canvas'),ctx=canvas.getContext('2d');
    canvas.width=1000;canvas.height=560;
    const meter=add(stage,'div'),bar=add(stage,'div'),panel=add(host,'aside');
    const play=add(bar,'button'),step=add(bar,'button',t('Step 1/60 s','单步 1/60 秒')),restart=add(bar,'button',t('Restart','时间归零'));
    const swap=add(bar,'button',t('Swap media','交换介质'));
    let c=initial('travel'),frame=0,last=0;
    const buttons=modes.map((mode,i)=>{
        const b=add(menu,'button',names[i]);b.dataset.mode=mode;
        b.onclick=()=>restore({...c,mode,time:0});return b;
    });
    menu.hidden=embedded;
    function pause(){cancelAnimationFrame(frame);frame=0;play.textContent=t('Play','播放')}
    function advance(dt){c.time=(c.time+dt)%86400;draw()}
    function tick(now){advance(Math.min(.1,(now-last)/1000));last=now;frame=requestAnimationFrame(tick)}
    play.onclick=()=>{
        if(frame)return pause();
        play.textContent=t('Pause','暂停');last=performance.now();frame=requestAnimationFrame(tick);
    };
    step.onclick=()=>{pause();advance(1/60)};
    restart.onclick=()=>{pause();c.time=0;draw()};
    swap.onclick=()=>restore({...c,n1:c.n2,n2:c.n1});
    function restore(next){
        if(!valid(next))return false;
        pause();c=structuredClone(next);
        const optics=c.mode==='optics',field=c.mode==='interference';
        buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===c.mode)));
        canvas.setAttribute('aria-label',names[modes.indexOf(c.mode)]);
        for(const button of [play,step,restart])button.hidden=optics;
        swap.hidden=!optics;
        panel.replaceChildren();add(panel,'strong',names[modes.indexOf(c.mode)]);
        const keys=optics?['angle','n1','n2']:['frequency','speed','amplitude','probe',...(field?['separation','phase']:[])];
        for(const k of keys){
            const label=add(panel,'label',labels[k]),out=add(label,'span',c[k]),input=add(label,'input');
            const [min,max,step]=ranges[k];Object.assign(input,{type:'range',min,max,step,value:c[k],name:k});
            input.oninput=()=>{c[k]=input.valueAsNumber;out.textContent=input.value;draw()};
        }
        add(panel,'p',[
            t('Crests move right. Watch the gold probe oscillate at a fixed position.','波峰向右传播。观察金色探针如何在固定位置上下振动。'),
            t('Two opposite waves. Rings mark nodes every λ/2.','两列等幅波相向传播。空心圆是波节，相邻波节间距为 λ/2。'),
            t('Equal sources without attenuation. Teal: positive, orange: negative. Set x = 5 and phase = 180° for cancellation.','两源等幅、不计衰减。青色为正位移，橙色为负。将 x 调至 5，相位调至 180°，观察相消。'),
            t('Angles from the dashed normal. Swap air and glass at 45° to see total internal reflection. Ray brightness is illustrative.','角度从虚线法线量起。入射角 45° 时交换空气与玻璃，观察全反射。亮度仅作示意。')
        ][modes.indexOf(c.mode)]);
        add(panel,'button',t('Reset parameters','恢复默认参数')).onclick=()=>restore(initial(c.mode));
        draw();return true;
    }
    function line(x,y,a,b,color,width=2){
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();
    }
    function dot(x,y,color,r=10){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
    function light(){
        const {critical,transmitted}=refract(c);
        ctx.fillStyle='#153d59';ctx.fillRect(0,280,1000,280);line(0,280,1000,280,'#88b9d2');
        ctx.setLineDash([9,9]);line(500,0,500,560,'#c7d6e6');ctx.setLineDash([]);
        function ray(angle,color,incoming=false){
            ctx.save();ctx.translate(500,280);ctx.rotate(angle*Math.PI/180);
            const length=Math.min(490/Math.abs(Math.sin(angle*Math.PI/180)),270/Math.abs(Math.cos(angle*Math.PI/180)));
            line(0,0,0,-length,color,6);ctx.translate(0,-length*(incoming ? .65 : .4));
            if(incoming)ctx.rotate(Math.PI);
            for(const side of [-1,1])line(0,0,side*12,22,color,6);ctx.restore();
        }
        ray(-c.angle,'#ffc568',true);
        if(c.n1!==c.n2)ray(c.angle,'#fc9380');
        if(transmitted!==null)ray(180-transmitted,'#55e9cf');
        ctx.fillStyle='white';ctx.fillText(`n₁ = ${c.n1}`,24,48);ctx.fillText(`n₂ = ${c.n2}`,24,530);
        const angle=v=>v===null?'—':v.toFixed(2)+'°';
        meter.textContent=`n₁ sin θ₁ = n₂ sin θ₂   ·   ${transmitted===null?t('Total internal reflection','全反射'):'θ₂ = '+angle(transmitted)}   ·   ${t('Critical angle','临界角')} ${angle(critical)}`;
    }
    const bitmap=document.createElement('canvas');bitmap.width=300;bitmap.height=168;
    const buffer=bitmap.getContext('2d'),image=buffer.createImageData(300,168);
    function interference(){
        for(let j=0,i=0;j<168;j++)for(let u=0;u<300;u++){
            const z=sample(c,(u+.5)/30,(j-83.5)/30)/2;
            image.data[i++]=12+(z<0?-235*z:42*z);image.data[i++]=28+(z<0?-98*z:202*z);
            image.data[i++]=49+(z<0?-30*z:160*z);image.data[i++]=255;
        }
        buffer.putImageData(image,0,0);ctx.drawImage(bitmap,0,0,1000,560);
        for(const side of [-1,1])dot(500+side*c.separation*50,280,'white');
        line(0,130,1000,130,'#fff8');
    }
    function draw(){
        ctx.fillStyle='#0c1c31';ctx.fillRect(0,0,1000,560);ctx.font='28px system-ui';
        if(c.mode==='optics')return light();
        const lambda=c.speed/c.frequency,field=c.mode==='interference',y=field?-1.5:0;
        if(field)interference();else{
            for(let i=0;i<=10;i++)line(i*100,0,i*100,560,'#223c54');
            line(0,280,1000,280,'#7792ad');ctx.beginPath();
            for(let i=0;i<=1000;i++)ctx.lineTo(i,280-110*sample(c,i/100));
            ctx.strokeStyle='#57e5ca';ctx.lineWidth=6;ctx.stroke();
            if(c.mode==='standing')for(let x=0;x<=10.00001;x+=lambda/2){dot(x*100,280,'white',8);dot(x*100,280,'#10243a',5)}
        }
        const value=sample(c,c.probe,y);
        dot(c.probe*100,field?130:280-110*value,'#ffc568',13);
        ctx.fillStyle='white';ctx.fillText(`t = ${c.time.toFixed(2)} s`,24,48);ctx.fillText('0',12,536);ctx.fillText('10 m',912,536);
        meter.textContent=`λ = ${lambda.toFixed(3)} m   ·   T = ${(1/c.frequency).toFixed(3)} s   ·   ${t('Displacement','位移')} ${value.toFixed(3).replace(/^-0\.000$/, '0.000')} m`;
    }
    restore(c);return {snapshot:()=>structuredClone(c),restore,pause};
}
