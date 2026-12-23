import {initial,bounds,shapes,flightAt,rotationAt,validRotation} from '../lib/physics-rotation.js';
import '../styles/physics-rotation.css';

const fmt=x=>Number(x.toPrecision(5)).toString();
const deg=Math.PI/180;
function draw(canvas,shape,c,state,color,time){
    const ctx=canvas.getContext('2d');
    const free=c.impulse!==undefined;
    const extent=key=>c[key]==='plate'?Math.hypot(c.radius,c.height/2):c.radius;
    const scale=free?132/(Math.max(extent('a'),extent('b'))+state.distance/2):100/extent('a');
    const R=free?scale*c.radius:100*c.radius/(shape==='plate'?Math.hypot(c.radius,c.height/2):c.radius);
    ctx.clearRect(0,0,360,360);ctx.save();ctx.translate(180,180);
    ctx.strokeStyle='#94a3b8';ctx.lineWidth=2;
    if(free){
        const dx=state.x*scale/2,dy=-state.y*scale/2;
        ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(-dx,-dy);ctx.lineTo(dx,dy);ctx.stroke();ctx.setLineDash([]);
        ctx.beginPath();ctx.arc(-dx,-dy,4,0,2*Math.PI);ctx.stroke();
        ctx.translate(dx,dy);
    }else for(let i=0;i<36;i++){
        ctx.beginPath();ctx.moveTo(158,0);ctx.lineTo(i%9?164:174,0);ctx.stroke();ctx.rotate(10*deg);
    }
    ctx.rotate(-state.theta);ctx.strokeStyle=color;ctx.lineWidth=5;ctx.fillStyle=color+'30';ctx.beginPath();
    if(shape==='plate'){
        const h=R*c.height/c.radius;ctx.rect(-R,-h/2,2*R,h);
    }else if(shape==='rod'){
        ctx.moveTo(-R,0);ctx.lineTo(R,0);ctx.lineWidth=12;
    }else if(shape==='disk'||shape==='ring'){
        ctx.arc(0,0,R,0,2*Math.PI);if(shape==='ring')ctx.lineWidth=10;
    }else{
        const n=shape==='triangle'?3:6;
        for(let i=0;i<n;i++)ctx.lineTo(R*Math.cos(2*Math.PI*i/n),R*Math.sin(2*Math.PI*i/n));
        ctx.closePath();
    }
    if(shape!=='ring')ctx.fill();ctx.stroke();
    ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(R,0);ctx.stroke();
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,7,0,2*Math.PI);ctx.fill();
    if(free&&time>0){ctx.restore();return}
    ctx.translate(R*state.r/c.radius,0);ctx.rotate(-c.direction*deg);
    ctx.fillStyle=ctx.strokeStyle='#d97706';ctx.beginPath();ctx.arc(0,0,6,0,2*Math.PI);ctx.fill();
    if(free?c.impulse:c.force){
        const end=free?36:32+2*c.force;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(end,0);ctx.stroke();
        ctx.beginPath();ctx.moveTo(end,0);ctx.lineTo(end-14,9);ctx.lineTo(end-14,-9);ctx.fill();
    }
    ctx.restore();
}

export function rotation(host,t,embedded){
    let config=structuredClone(initial),time=0,frame=null,last;
    function add(parent,tag,text='',cls=''){
        const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el;
    }
    const labels=[t('Solid disk','实心圆盘'),t('Thin hoop','薄圆环'),t('Slender rod','细杆'),t('Rectangle','矩形板'),t('Equilateral triangle','正三角板'),t('Regular hexagon','正六边形板')];
    const stage=add(host,'section','','rot-stage'),bar=add(stage,'div','','rot-bar');
    const play=add(bar,'button'),step=add(bar,'button',t('Step','单步')+' 0.1 s'),reset=add(bar,'button',t('Reset','复位'));
    const clock=add(bar,'output'),pair=add(stage,'div','','rot-pair');
    const mode=add(bar,'select');mode.setAttribute('aria-label',t('Motion','运动模式'));
    mode.add(new Option(t('Fixed axle','定轴转动'),'fixed'));
    mode.add(new Option(t('Free · central vs offset kick','自由运动 · 中心与偏心冲击'),'free'));
    mode.disabled=embedded;
    const free=()=>config.impulse!==undefined;
    mode.onchange=()=>{
        if(mode.value==='free')config.impulse=2;else delete config.impulse;
        restart();
    };
    const seek=add(stage,'input','','rot-seek');
    Object.assign(seek,{type:'range',min:0,max:10,step:.01});
    seek.setAttribute('aria-label',t('Replay time (s)','回放时间（秒）'));
    seek.style.width='100%';seek.oninput=()=>{pause();time=seek.valueAsNumber;render()};
    const views=['a','b'].map((key,i)=>{
        const card=add(pair,'div'),label=add(card,'label',key.toUpperCase()+' · '),select=add(label,'select');
        shapes.forEach((shape,j)=>select.add(new Option(labels[j],shape)));
        select.disabled=embedded;select.dataset.shape=key;
        select.onchange=()=>{config[key]=select.value;restart()};
        const canvas=add(card,'canvas');canvas.width=canvas.height=360;
        const caption=add(card,'small',i?t('B · adjustable kick','B · 可调施力点'):t('A · central kick','A · 中心冲击'));
        caption.style.display='block';
        const values={};
        for(const [id,title,unit] of [['speed',t('Speed','质心速率'),'m/s'],['distance',t('Travel','质心位移大小'),'m'],['angularImpulse',t('Angular impulse','角冲量'),'N·m·s'],['translation',t('Translation','平动动能'),'J'],['total',t('Total kinetic energy','总动能'),'J'],['I',t('Inertia','转动惯量'),'kg·m²'],['torque',t('Torque','力矩'),'N·m'],['alpha',t('Angular acceleration','角加速度'),'rad/s²'],['omega',t('Angular velocity','角速度'),'rad/s'],['L',t('Angular momentum','角动量'),'kg·m²/s'],['energy',t('Rotational energy','转动动能'),'J']]){
            const row=add(card,'div','','rot-value');add(row,'span',title+' ('+unit+')');values[id]=add(row,'b');values[id].dataset.reading=id;
        }
        return ()=>{
            const shape=config[key],s=free()?flightAt(key,config,time):rotationAt(shape,config,time);
            caption.style.display=free()?'block':'none';
            draw(canvas,shape,config,s,i?'#818cf8':'#0d9488',time);
            for(const [id,el] of Object.entries(values)){
                el.parentElement.style.display=id in s?'':'none';
                if(id in s)el.textContent=fmt(s[id]);
            }
        };
    });
    const note=add(stage,'p');
    const freeHelp=add(stage,'p',t('Both start at translational rest. At 0 s the orange arrow marks a single impulse, not a sustained force. Then both coast without gravity or friction. Dashed lines trace the centers; both views zoom together. Choose matching shapes to isolate the effect of impact location.','两物体质心初始静止。0 秒时橙色箭头表示一次瞬时冲击，不是持续施力。随后无重力、无摩擦滑行。虚线为质心轨迹，两图同步缩放。选择相同形状可单独比较施力位置的影响。'));
    const fixedHelp=add(stage,'p',t('Frictionless central axles. Orange: a force that turns with the body, applied on a massless radial arm. Positive is counterclockwise. Shapes scaled to fit.','无摩擦中心轴。橙色为施加在无质量径向臂上、随刚体转动的力。逆时针为正，图形按各自尺寸缩放。'));
    const controls=add(host,'section','','rot-controls');controls.hidden=embedded;
    add(controls,'strong',t('Shared settings · edits restart time','共同条件 · 修改后从零时刻开始'));
    const inputs={},titles={mass:t('Mass','质量')+' (kg)',radius:t('Radius / half width','半径或半宽')+' (m)',height:t('Plate height','矩形板高')+' (m)',arm:t('Force position','施力位置')+' (% R)',force:t('Force','力')+' (N)',direction:t('Force angle from arm','力与径向臂夹角')+' (°)',omega:t('Initial ω','初角速度')+' (rad/s)',angle:t('Initial orientation','初始方位')+' (°)'};
    titles.impulse=t('Impulse','冲量')+' (N·s)';
    for(const [key,[min,max]] of Object.entries({...bounds,impulse:[0,20]})){
        const label=add(controls,'label',titles[key]),input=add(label,'input');
        Object.assign(input,{type:'range',min,max,step:['arm','direction','angle'].includes(key)?1:.1});
        input.dataset.parameter=key;const value=add(label,'output');
        input.oninput=()=>{config[key]=input.valueAsNumber;restart()};
        inputs[key]=()=>{input.value=config[key]??0;value.textContent=config[key];label.hidden=(key==='impulse'&&!free())||(key==='force'&&free())||key==='height'&&![config.a,config.b].includes('plate')};
    }
    const tip=add(controls,'small',t('R: disk or hoop radius, polygon circumradius, half rod length or half plate width. Set the force angle to 0° to eliminate torque.','R 为圆半径、多边形外接圆半径、杆长的一半或矩形板半宽。将力的夹角调成 0°，观察零力矩。'));
    function render(){if(free())seek.value=time;clock.textContent=`t = ${time.toFixed(2)} s`;views.forEach(show=>show())}
    function pause(){
        cancelAnimationFrame(frame);frame=null;step.disabled=false;play.textContent=t('Run','运行');play.setAttribute('aria-pressed','false');
    }
    function restart(){
        pause();time=0;
        mode.value=free()?'free':'fixed';seek.hidden=freeHelp.hidden=!free();fixedHelp.hidden=tip.hidden=free();

        for(const el of pair.querySelectorAll('select'))el.value=config[el.dataset.shape];
        Object.values(inputs).forEach(sync=>sync());
        if(free()){
            note.textContent=t('After impact: v = J/m · Δω = rJ sin φ / I · B offset: ','冲击后：v = J/m · Δω = rJ sin φ / I · B 施力半径：')+fmt(config.arm*config.radius/100)+' m';
            render();return;
        }
        const a=rotationAt(config.a,config,0),b=rotationAt(config.b,config,0);
        note.textContent=`τ = rF sin φ · r = ${fmt(a.r)} m · α = τ / I · `+(a.torque?`αA / αB = ${fmt(b.I/a.I)}`:t('Zero torque: angular velocity stays constant.','力矩为零，角速度保持不变。'));
        render();
    }
    function advance(dt){
        time+=dt;
        if(free()&&time>=10-1e-10){time=10;pause()}
        render();
    }
    function tick(now){advance(Math.max(0,Math.min(.1,(now-last)/1000)));last=now;if(frame!==null)frame=requestAnimationFrame(tick)}
    play.onclick=()=>{
        if(frame!==null)return pause();
        if(free()&&time>=10)time=0;
        last=performance.now();step.disabled=true;play.textContent=t('Pause','暂停');play.setAttribute('aria-pressed','true');frame=requestAnimationFrame(tick);
    };
    step.onclick=()=>advance(.1);reset.onclick=restart;restart();
    return {pause,snapshot:()=>structuredClone(config),restore(data){
        if(!validRotation(data))return false;
        config=structuredClone(data);restart();return true;
    }};
}
