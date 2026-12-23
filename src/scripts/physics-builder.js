import {example,revisions} from '../lib/physics-design.js';

import {insertKit,components} from '../lib/physics-apparatus.js';

export function builder({get,t,name,field,state,replace,apply,add,select,confirmReplace}){
    const histories=new Map(),labels={spring:t('Spring','弹簧'),rod:t('Rod','刚杆'),rope:t('Rope','绳索')};
    const history=()=>{
        const key=get('scene').value;
        if(!histories.has(key))histories.set(key,revisions());
        return histories.get(key);
    };
    function remember(){
        const h=history();h.remember(state().config);
        get('undo').disabled=!h.can(-1);get('redo').disabled=!h.can(1);
    }
    for(const [id,delta] of [['undo',-1],['redo',1]])get(id).onclick=()=>{
        const value=history().move(delta);if(value)replace(value);
    };
    for(const key of ['double','chain'])get(key).onclick=()=>{
        if(confirmReplace())replace(example(key==='chain'));
    };
    const status=get('kit-status');
    for(const button of get('apparatus').querySelectorAll('[data-kit]'))button.onclick=()=>{
        const result=insertKit(state().config,button.dataset.kit);
        if(result==='capacity')status.textContent=t('Not enough slots. Remove a ball first.','剩余位置不足，请先移除小球。');
        else if(result==='space')status.textContent=t('Make space by moving objects.','请移动物体，留出空间。');
        else {
            select(result);
            status.textContent=t(`Added. Editing ${name(result)}. Undo removes the set.`,`已添加，当前选中 ${name(result)}。撤销可移除整组。`);
        }
    };
    const kind=get('vector-kind'),size=get('vector-size'),angle=get('vector-angle'),dial=get('vector-dial');
    const unit=()=>kind.value==='v'?'m/s':'N';
    const limit=()=>kind.value==='v'?15:50;
    function readout(x,y){get('vector-readout').textContent=`x: ${x.toFixed(3)} · y: ${y.toFixed(3)} ${unit()}`}
    function syncVector(){
        const {config,selected}=state(),b=config.balls[selected];
        if(!b||get('scene').value!=='free')return;
        kind.options[0].disabled=!!b.fixed;
        if(b.fixed)kind.value='f';
        const x=b[kind.value+'x']??0,y=b[kind.value+'y']??0;
        get('vector-unit').textContent=t('Size','大小')+` (${unit()})`;
        size.value=Number(Math.hypot(x,y).toFixed(8));
        angle.value=Number((Math.atan2(y,x)*180/Math.PI).toFixed(8));
        dial.value=angle.value;readout(x,y);
    }
    kind.onchange=syncVector;
    dial.oninput=()=>{
        angle.value=dial.value;
        if(size.checkValidity())readout(...components(size.valueAsNumber,dial.valueAsNumber));
    };
    size.onchange=angle.onchange=dial.onchange=()=>{
        const [x,y]=components(size.valueAsNumber,angle.valueAsNumber);
        if(!size.checkValidity()||!angle.checkValidity()||Math.max(Math.abs(x),Math.abs(y))>limit()){
            syncVector();status.textContent=t(`Use a nonnegative size, ±360° and components within ±${limit()} ${unit()}.`,`大小不能为负，角度限 ±360°，各分量限 ±${limit()} ${unit()}。`);return;
        }
        const {config,selected}=state(),b=config.balls[selected];
        b[kind.value+'x']=x;b[kind.value+'y']=y;
        const degrees=angle.value;apply();
        if(!x&&!y){angle.value=degrees;dial.value=Number(degrees)>180?degrees-360:Number(degrees)<-180?Number(degrees)+360:degrees}
    };
    get('fix').onclick=()=>{
        const {config,selected}=state(),b=config.balls[selected];
        b.fixed=!b.fixed;b.vx=b.vy=0;apply();
    };
    get('clone').onclick=()=>{
        const {config,selected}=state(),b=config.balls[selected];
        for(let y=7;y>0;y--)for(let x=1;x<10;x++){
            if(config.balls.every(q=>Math.hypot(q.x-x,q.y-y)>.61))return add({...structuredClone(b),x,y});
        }
    };
    get('ramp').onclick=()=>{
        const {config}=state();
        if(config.ramp)delete config.ramp;
        else config.ramp={x:5,y:2,angle:-20,length:6,mu:.2};
        apply();
    };
    get('join').onclick=()=>{
        const {config,selected:a}=state(),b=Number(get('target').value);
        const p=config.balls[a],q=config.balls[b];
        if(!q||p===q)return;
        const type=get('kind').value,dist=Math.hypot(p.x-q.x,p.y-q.y);
        (config.links??=[]).push({a,b,type,rest:type==='spring'?Math.max(.6,dist*.8):Math.max(.6,dist),stiffness:12});
        apply();
    };
    function panel(){
        const {config,selected}=state(),{balls,links=[],ramp}=config;
        const free=get('scene').value==='free';get('build').hidden=!free;
        if(!free)return;
        const b=balls[selected];
        get('capacity').textContent=`${balls.length} / 6`;
        status.textContent=t('Add without replacing the scene.','直接添加，不替换当前场景。');
        get('polar').hidden=!b;syncVector();
        get('fix').disabled=!b;get('fix').textContent=b?.fixed?t('Release','解除固定'):t('Pin ball','固定小球');
        get('clone').disabled=!b||balls.length>=6;
        if(b)for(const key of ['vx','vy'])get('param-'+key).disabled=!!b.fixed;
        get('ramp').textContent=ramp?t('Remove ramp','移除斜面'):t('+ Ramp','＋ 斜面');
        if(ramp){
            field(ramp,'x',t('Ramp x','斜面中心 x')+' (m)',0,10,undefined,'ramp-');
            field(ramp,'y',t('Ramp y','斜面中心 y')+' (m)',0,8,undefined,'ramp-');
            field(ramp,'angle',t('Rotation','旋转')+' (°)',-180,180);
            field(ramp,'length',t('Ramp length','斜面长度')+' (m)',.5,10);
            field(ramp,'mu',t('Friction','摩擦系数')+' μ',0,2);
        }
        const target=get('target');target.replaceChildren();
        balls.forEach((_,i)=>{
            if(i!==selected&&!links.some(l=>[l.a,l.b].includes(i)&&[l.a,l.b].includes(selected)))target.add(new Option(name(i),i));
        });
        get('pair').hidden=!target.length;
        get('build-help').textContent=balls.length<2?t('Add two balls to connect them.','添加两个小球即可连接。'):t('Drag anchors or ramp centre. Gauge: + tension, − compression.','可拖动锚点或斜面中心。测力计：正拉、负压。');
        const list=get('connections');list.replaceChildren();
        links.forEach((l,i)=>{
            const row=document.createElement('section'),del=document.createElement('button');
            del.textContent=t('Remove','拆除');del.onclick=()=>{links.splice(i,1);apply()};
            const type=document.createElement('select'),fit=document.createElement('button');
            const pair=`${name(l.a)}–${name(l.b)}`;
            type.setAttribute('aria-label',pair+t(' connector',' 连接类型'));
            for(const [key,label] of Object.entries(labels))type.add(new Option(label,key));
            type.value=l.type;type.onchange=()=>{l.type=type.value;apply()};
            fit.textContent=t('Match initial distance','匹配初始间距');
            fit.onclick=()=>{
                const a=balls[l.a],b=balls[l.b];
                l.rest=Math.max(.6,Math.hypot(a.x-b.x,a.y-b.y));apply();
            };
            row.append(pair+' ',type,' ',del,fit);list.append(row);
            const prefix=`link-${i}-`;
            field(l,'rest',l.type==='spring'?t('Rest (m)','原长 (m)'):t('Length (m)','长度 (m)'),.6,13,row,prefix);
            if(l.type==='spring')field(l,'stiffness','k (N/m)',.1,100,row,prefix);
        });
    }
    function paint(ctx,world){
        const {config}=state(),{ramp}=config;
        ctx.save();
        if(ramp){
            ctx.save();ctx.translate(ramp.x*100,800-ramp.y*100);ctx.rotate(-ramp.angle*Math.PI/180);
            ctx.fillStyle='#64748b';ctx.fillRect(-50*ramp.length,-5,100*ramp.length,10);
            ctx.fillStyle='#d97706';ctx.fillRect(-12,-12,24,24);ctx.restore();
        }
        const readings=[];
        for(const l of world.links??[]){
            const a=world.bodies[l.a],b=world.bodies[l.b],dx=b.x-a.x,dy=b.y-a.y,len=100*Math.hypot(dx,dy);
            ctx.save();ctx.translate(100*a.x,800-100*a.y);ctx.rotate(Math.atan2(-dy,dx));
            ctx.strokeStyle={rope:'#b7791f',rod:'#475569',spring:'#8656ca'}[l.type];ctx.lineWidth=l.type==='rod'?10:5;
            ctx.beginPath();ctx.moveTo(0,0);
            if(l.type==='spring')for(let i=1;i<20;i++)ctx.lineTo(i*len/20,i%2?14:-14);
            if(l.type==='rope'&&len<100*l.rest-.1)ctx.setLineDash([12,8]);
            ctx.lineTo(len,0);ctx.stroke();ctx.restore();
            readings.push(`${name(l.a)}–${name(l.b)}  ${(len/100).toFixed(2)} m · ${l.force.toFixed(2)} N`);
        }
        get('gauges').textContent=readings.join('\n');ctx.restore();
    }
    return {remember,panel,paint,syncVector};
}
