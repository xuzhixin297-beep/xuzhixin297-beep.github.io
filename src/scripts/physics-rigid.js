import {validRigid,rigidWorld} from '../lib/rigid-engine.js';
import {body,example,extract,insert,removeBody,shapes} from '../lib/rigid-design.js';
import {rigidCanvas} from './rigid-canvas.js';
import {rigidPlot} from './rigid-plot.js';
import '../styles/physics-rigid.css';

export function rigid(host,t,embedded){
    let c=example('impact'),selected=0,world,frame=null,steps=0,last,debt=0;
    const undo=[],redo=[];
    const names=[t('Disk','圆盘'),t('Rectangle','矩形'),t('Triangle','三角形'),t('Hexagon','六边形')];
    const kinds=['pin','hinge','rod','pulley','spring','rope'];
    const joints=[t('Axle','固定转轴'),t('Hinge','铰链'),t('Rod','连杆'),t('Pulley','滑轮'),t('Spring','弹簧'),t('Rope','限长绳')];
    function add(parent,tag,text='',cls=''){
        const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el;
    }
    function button(parent,text,fn){const el=add(parent,'button',text);el.type='button';el.onclick=fn;return el}
    function select(parent,title,keys,labels){
        const el=add(add(parent,'label',title),'select');keys.forEach((k,i)=>el.add(new Option(labels[i],k)));return el;
    }
    function field(parent,title,value,min,max,fn){
        const input=add(add(parent,'label',title),'input');Object.assign(input,{type:'number',min,max,step:'any',required:true,value});
        if(fn)input.onchange=()=>{
            if(!input.checkValidity()){input.reportValidity();input.value=value;return}
            fn(input.valueAsNumber);
        };
        return input;
    }
    const stage=add(host,'section','','rb-stage'),bar=add(stage,'div','','rb-line');
    const play=button(bar,'',run),step=button(bar,t('Step','单步'),()=>{const v=plot.view();if(!v.current)advance(6);else if(v.end<v.last)plot.seek(v.end+1)});
    button(bar,t('Reset','复位'),reset);const time=add(bar,'output');
    const tools=add(stage,'div','','rb-line');tools.hidden=embedded;
    const mode=select(tools,t('Drag','拖动'),['move','point','force'],[t('Move body','移动物体'),t('Application point','施力点'),t('Force arrow','力箭头')]);
    mode.onchange=render;
    const back=button(tools,t('Undo','撤销'),()=>travel(undo,redo));
    const forward=button(tools,t('Redo','重做'),()=>travel(redo,undo));
    const canvas=add(stage,'canvas','','rb-world');canvas.setAttribute('aria-label',t('12 × 8 m rigid body workspace','12 × 8 米刚体实验区'));
    const status=add(stage,'div','','rb-status');status.setAttribute('role','status');
    const pick=select(stage,t('Measure / edit','测量与编辑'),[],[]);
    pick.onchange=()=>measure(+pick.value);
    function measure(id){
        const swap=id===+compare.value,prior=selected;
        selected=id;refresh();if(swap)compare.value=prior;focus();render();
    }
    const help=add(stage,'small');
    const review=add(stage,'div','','rb-review');
    const compare=select(review,t('Compare','对照'),[],[]);
    const speed=select(review,t('Speed','倍速'),[.25,.5,1,2],['¼×','½×','1×','2×']);speed.value='1';
    const trail=select(review,t('Trails','轨迹'),[0,2,10,60],[t('Off','关闭'),'2 s','10 s','60 s']);trail.value='2';
    const previous=button(review,t('Previous frame','上一帧'),()=>plot.seek(Math.max(0,plot.view().end-1)));
    const latest=button(review,t('Latest','回到最新'),()=>plot.seek(null));
    const scrub=add(review,'input');Object.assign(scrub,{type:'range',min:0,step:1});
    scrub.setAttribute('aria-label',t('Review recorded frames','回看已录制的画面'));
    scrub.oninput=()=>plot.seek(scrub.valueAsNumber);
    const summary=add(review,'small');
    const chart=add(stage,'div');const plot=rigidPlot(chart,t,()=>{pause();render()});
    const focus=()=>plot.focus(selected,+compare.value);
    compare.onchange=()=>{focus();render()};trail.onchange=render;
    let playback=0;
    function replay(now){
        playback+=Math.min(.2,Math.max(0,(now-last)/1000))*20*Number(speed.value);last=now;
        const view=plot.view();
        if(playback>=1){
            const next=Math.min(view.last,view.end+Math.floor(playback));playback%=1;
            plot.seek(next,false);render();
            if(next===view.last){pause();render();return}
        }
        frame=requestAnimationFrame(replay);
    }
    const side=add(host,'section','','rb-side');side.hidden=embedded;
    const preset=select(side,t('Experiment','实验'),['','impact','push','rolling','lever','linked','pulley','spring','rope'],[t('Load example…','载入示例…'),t('Mixed collisions','多形状碰撞'),t('Off-center push','偏心推力'),t('Slide to roll','滑动到滚动'),t('Lever','杠杆'),t('Hinged arms','铰接双臂'),t('Atwood machine','阿特伍德机'),t('Damped spring','阻尼弹簧'),t('Slack rope','松绳摆')]);
    preset.onchange=()=>{const id=preset.value;preset.value='';if(id&&confirm(t('Replace the setup? You can undo.','替换当前搭建？可撤销。')))edit(example(id),0)};
    button(side,t('Start with one disk','从一个圆盘开始'),()=>{
        if(confirm(t('Replace setup? You can undo.','替换当前搭建？可撤销。')))edit({...c,bodies:[body('disk',6,4)],joints:[]},0);
    });
    const palette=add(side,'div','','rb-line');
    shapes.forEach((shape,i)=>button(palette,'+ '+names[i],()=>{
        const next=structuredClone(c);
        for(let y=7;y>=1;y--)for(let x=1;x<12;x++){
            if(next.bodies.every(b=>Math.hypot(b.x-x,b.y-y)>.55+(b.shape==='box'?Math.hypot(b.r,b.h/2):b.r))){
                next.bodies.push(body(shape,x,y));edit(next,next.bodies.length-1);return;
            }
        }
        status.textContent=t('Move a body to free space.','请先移开物体腾出空间。');
    }));
    function panel(title,open=false){const el=add(side,'details');add(el,'summary',title);el.open=open;return add(el,'div','','rb-fields')}
    const props=panel(t('Body & material','物体与材料'),true),force=panel(t('Applied force','施加外力'));
    const env=panel(t('Environment','实验环境')),links=panel(t('Connectors','机械连接')),kits=panel(t('My assemblies','我的组合器材'));
    const draw=rigidCanvas(canvas,{edit,measure,embedded});
    const invalid=t('Check limits (20 bodies, 24 joints), rod length and pulley clearance.','请检查数量（20 个物体、24 个连接）、杆长与滑轮净空。');
    function render(){
        const {current,frames,end,last}=plot.view();
        const read=current?.bodies??world.read();
        draw(c,selected,read,mode.value,{frames,end,seconds:+trail.value,peer:+compare.value,locked:!!current||steps>0});
        time.textContent=(current?t('Replay · ','回看 · '):'')+(current?.time??steps/120).toFixed(2)+' s';
        previous.disabled=end<=0;latest.disabled=!current;scrub.disabled=last<1;scrub.max=last;scrub.value=end;
        if(frame===null){
            play.textContent=current?t('Replay','回放'):t('Run','运行');step.disabled=!!current&&end===last;
        }
        let px=0,py=0,energy=0;
        for(const s of read){px+=s.mass*s.vx;py+=s.mass*s.vy;energy+=(s.mass*(s.vx**2+s.vy**2)+s.inertia*s.omega**2)/2}
        summary.textContent=t('System','全系统')+` · p = (${px.toFixed(2)}, ${py.toFixed(2)}) kg·m/s · Ek = ${energy.toFixed(2)} J`;
        if(+compare.value>=0&&+compare.value!==selected){
            const a=read[selected],b=read[+compare.value];
            summary.textContent+=t(' · Center distance ',' · 质心间距 ')+Math.hypot(a.x-b.x,a.y-b.y).toFixed(3)+' m';
        }
        const b=read[selected];
        help.textContent=`x ${b.x.toFixed(2)} m · y ${b.y.toFixed(2)} m · ω ${b.omega.toFixed(2)} rad/s · `+(steps?t('Tap to measure. Reset to drag. Editing clears history.','点选测量，复位后可拖动。编辑会清空记录。'):t('1 square = 1 m. Editing restarts time.','每格 1 米，编辑将从零时刻重新开始。'));
    }
    function pause(){cancelAnimationFrame(frame);frame=null;play.textContent=plot.view().current?t('Replay','回放'):t('Run','运行');step.disabled=false;play.setAttribute('aria-pressed','false')}
    function reset(){
        pause();world=rigidWorld(c);steps=debt=0;plot.reset();focus();plot.sample(0,world.read());render();
    }
    function advance(n){
        for(let i=0;i<n;i++){
            world.step();steps++;
            if(steps%6===0){
                const read=world.read();
                if(read.some(b=>!Number.isFinite(b.x+b.y+b.omega)||Math.abs(b.x)>500||Math.abs(b.y)>500)){
                    reset();status.textContent=t('Outside simulation range. Reset to initial state.','超出模拟范围，已复位。');return;
                }
                plot.sample(steps/120,read);
            }
        }
        render();
    }
    function tick(now){
        debt+=Math.max(0,Math.min(.1,(now-last)/1000))*120*Number(speed.value);last=now;
        const n=Math.floor(debt);debt-=n;if(n)advance(n);
        if(frame!==null)frame=requestAnimationFrame(tick);
    }
    function run(){
        if(frame!==null){pause();render();return}
        const v=plot.view();if(v.current&&v.end===v.last)plot.seek(0,false);
        playback=0;last=performance.now();step.disabled=true;play.textContent=t('Pause','暂停');play.setAttribute('aria-pressed','true');frame=requestAnimationFrame(v.current?replay:tick);
    }
    function choose(i){selected=i;refresh();reset()}
    function travel(from,to){if(!from.length)return;to.push({c,selected});const old=from.pop();c=old.c;choose(old.selected)}
    function edit(next,i=selected){
        if(!validRigid(next)){refresh();render();status.textContent=invalid;return false}
        if(JSON.stringify(next)!==JSON.stringify(c)){
            undo.push({c,selected});if(undo.length>60)undo.shift();redo.length=0;c=next;
        }
        choose(i);return true;
    }
    function change(fn){const next=structuredClone(c);fn(next);edit(next)}
    function refresh(){
        status.textContent='';back.disabled=!undo.length;forward.disabled=!redo.length;
        const labels=c.bodies.map((b,i)=>`${i+1} · ${names[shapes.indexOf(b.shape)]}`);
        const peer=compare.value;
        compare.replaceChildren(new Option(t('None','无'),'-1'));
        labels.forEach((label,i)=>{if(i!==selected)compare.add(new Option(label,i))});
        if(peer!==''&&+peer!==selected&&+peer<labels.length)compare.value=peer;
        pick.replaceChildren();labels.forEach((label,i)=>pick.add(new Option(label,i)));pick.value=selected;
        for(const el of [props,force,env,links,kits])el.replaceChildren();
        const b=c.bodies[selected];
        function property(parent,key,title,min,max){
            const input=field(parent,title,b[key],min,max,v=>change(n=>n.bodies[selected][key]=v));input.dataset.rb=key;
        }
        const shape=select(props,t('Shape','形状'),shapes,names);shape.value=b.shape;shape.onchange=()=>change(n=>n.bodies[selected].shape=shape.value);
        button(props,b.fixed?t('Release','解除固定'):t('Fix in place','固定物体'),()=>change(n=>n.bodies[selected].fixed=!b.fixed));
        property(props,'mass',t('Mass (kg)','质量 (kg)'),.1,50);
        property(props,'r',b.shape==='box'?t('Half width (m)','半宽 (m)'):t('Radius (m)','半径 (m)'),.15,2);
        if(b.shape==='box')property(props,'h',t('Height (m)','高度 (m)'),.1,4);
        property(props,'x','x (m)',0,12);property(props,'y','y (m)',0,8);
        property(props,'vx','vx (m/s)',-20,20);property(props,'vy','vy (m/s)',-20,20);
        property(props,'angle','θ (rad)',-2*Math.PI,2*Math.PI);property(props,'omega','ω (rad/s)',-30,30);
        property(props,'friction',t('Friction','摩擦系数'),0,2);property(props,'bounce',t('Restitution','恢复系数'),0,1);
        button(props,t('Remove body','移除物体'),()=>{
            const next=structuredClone(c);removeBody(next,selected);edit(next,0);
        }).disabled=c.bodies.length===1;
        add(force,'small',t('Local attachment (m); constant world force (N). Drag on the initial canvas. 1 square = 5 N. Fixed bodies do not respond.','作用点为局部坐标 (m)，恒力方向相对地面 (N)。在初始画布拖动，箭头每格 5 N。固定物体不响应。'));
        for(const k of ['px','py','fx','fy']){const limit=k.startsWith('p')?2:100;property(force,k,k,-limit,limit)}
        button(force,t('Clear force','清除力'),()=>change(n=>Object.assign(n.bodies[selected],{fx:0,fy:0})));
        field(env,t('Gravity ↓ (m/s²)','重力 ↓ (m/s²)'),c.gravity,0,30,v=>change(n=>n.gravity=v));
        field(env,t('Damping (1/s)','阻尼 (1/s)'),c.drag,0,5,v=>change(n=>n.drag=v));
        button(env,c.walls?t('Remove walls','移除边界'):t('Add walls','添加边界'),()=>change(n=>n.walls=!c.walls));
        if(!embedded){connectors(labels);assemblies(labels)}
    }
    function connectors(labels){
        const kind=select(links,t('Type','类型'),kinds,joints),ids=c.bodies.map((_,i)=>i).filter(i=>i!==selected);
        const target=select(links,t('Other body','另一物体'),ids,ids.map(i=>labels[i]));
        const x=field(links,'x (m)',c.bodies[selected].x,0,12),y=field(links,'y (m)',c.bodies[selected].y,0,8);
        const rest=field(links,t('Rest length (m)','原长 (m)'),3,.05,15);
        const hz=field(links,t('Natural frequency (Hz)','固有频率 (Hz)'),1,.1,5);
        const damping=field(links,t('Damping ratio','阻尼比'),.05,0,1);
        const limit=field(links,t('Max length (m)','最大绳长 (m)'),4,.05,15);
        const hint=add(links,'small');
        const create=button(links,t('Connect','连接'),()=>{
            if([x,y,rest,hz,damping,limit].some(el=>!el.parentElement.hidden&&!el.reportValidity()))return;
            const k=kind.value;
            const params=k==='spring'?{length:+rest.value,hz:+hz.value,damping:+damping.value}:k==='rope'?{length:+limit.value}:{};
            change(n=>n.joints.push({kind:k,a:selected,b:k==='pin'?selected:+target.value,x:x.parentElement.hidden?0:+x.value,y:y.parentElement.hidden?0:+y.value,...params}));
        });
        kind.onchange=()=>{
            const k=kind.value;target.parentElement.hidden=k==='pin';create.disabled=k!=='pin'&&!ids.length;
            rest.parentElement.hidden=hz.parentElement.hidden=damping.parentElement.hidden=k!=='spring';
            limit.parentElement.hidden=k!=='rope';
            y.parentElement.hidden=['rod','rope','spring'].includes(k);
            x.parentElement.hidden=k==='pulley'||y.parentElement.hidden;
            if(k==='spring'||k==='rope'){
                hint.textContent=k==='spring'?t('Connects the centers. Zero damping removes viscous losses.','连接两质心。阻尼比为零时无黏性阻尼。'):t('Pulls only when taut.','绳子仅在绷紧时产生拉力。');return;
            }
            x.value=c.bodies[selected].x;y.value=k==='pulley'?7.8:c.bodies[selected].y;
            hint.textContent=k==='pulley'?t('Set y above both centers.','y 须高于两个质心。'):k==='rod'?t('Locks center distance.','保持两质心距离。'):t('World pivot coordinates.','填写转轴的世界坐标。');
        };kind.onchange();
        c.joints.forEach((j,i)=>button(links,`${joints[kinds.indexOf(j.kind)]} ${j.a+1}${j.a===j.b?'':'–'+(j.b+1)} ×`,()=>change(n=>n.joints.splice(i,1))));
    }
    function assemblies(labels){
        const prefix='physiilab:rigid-kit:1:';
        const checks=labels.map(label=>{const box=add(add(kits,'label',label),'input');box.type='checkbox';box.checked=true;return box});
        const name=add(add(kits,'label',t('Name','名称')),'input');name.maxLength=32;
        const fail=()=>status.textContent=t('Local storage unavailable or assembly invalid.','本机存储不可用或组合器材无效。');
        button(kits,t('Save selection locally','本机保存所选组合'),()=>{
            const kit=extract(c,checks.flatMap((el,i)=>el.checked?[i]:[])),key=prefix+name.value.trim();
            if(key===prefix||!validRigid(kit)){status.textContent=t('Name and select at least one body.','请输入名称并至少选择一个物体。');return}
            try{
                if(localStorage.getItem(key)&&!confirm(t('Overwrite this assembly?','覆盖此组合器材？')))return;
                localStorage.setItem(key,JSON.stringify(kit));kits.replaceChildren();assemblies(labels);
            }catch{fail()}
        });
        const dx=field(kits,'Δx (m)',0,-12,12),dy=field(kits,'Δy (m)',0,-8,8);
        add(kits,'small',t('Offset before adding to avoid overlap. Scene settings are unchanged.','添加前设置偏移以避免重叠。保留当前环境。'));
        try{for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
            const label=key.slice(prefix.length);
            button(kits,'+ '+label,()=>{
                if(!dx.reportValidity()||!dy.reportValidity())return;
                try{
                    const kit=JSON.parse(localStorage.getItem(key));if(!validRigid(kit))return fail();
                    const next=structuredClone(c);insert(next,kit,+dx.value,+dy.value);edit(next,c.bodies.length);
                }catch{fail()}
            });
            button(kits,'× '+label,()=>{if(confirm(t('Delete local assembly?','删除本机组合器材？')))try{localStorage.removeItem(key);kits.replaceChildren();assemblies(labels)}catch{fail()}});
        }}catch{fail()}
    }
    choose(0);
    return {pause,snapshot:()=>structuredClone(c),restore(data){
        if(!validRigid(data))return false;
        c=structuredClone(data);undo.length=redo.length=0;choose(0);return true;
    }};
}
