import {tracks} from './physics-tracks.js';
import '../styles/physics-tracks.css';
import {waves} from './physics-waves.js';
import {program} from './physics-program.js';
import {cameraTools} from './physics-camera.js';
import {space} from './physics-space.js';
import {figureTools} from './physics-figure.js';
import {builder} from './physics-builder.js';
import {review} from './physics-review.js';
import {projects} from './physics-projects.js';
import {validDesign,removeBall} from '../lib/physics-design.js';
import {instruments} from './physics-instruments.js';
import {columns,sample,csv,limit} from '../lib/physics-record.js';
import {plot} from './experiment-plot.js';
import {forcesOn,simulation,dt,preset,ball,fits,radius} from '../lib/physics-scene.js';
const root=document.querySelector('#mechanics'), get=id=>root.querySelector('#'+id);
const t=(en,zh)=>root.dataset.cn==='true'?zh:en;
const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
const scene=get('scene'),object=get('object'),play=get('play');
const kit=instruments(get,t,draw);
const drafts=new Map(),colors=['#078379','#d45a23','#5066ca','#a64684','#887026','#48772c'];
const short=i=>String.fromCharCode(65+i);
const name=i=>config?.balls[i]?.name||short(i);
let config,world,selected=0,ticks,paths,running=false,last,debt,frame,drag;
const graph=plot(get('chart'),t),record=get('record'),side=get('measure');
const replay=review(get('replay'),t,colors);
let moving=null;
function apply(){panel();reset()}
function replace(value){
    drafts.set(scene.value,value);config=value;selected=0;drag=moving=null;apply();
}
const build=builder({get,t,name,field,state:()=>({config,selected}),replace,apply,add,select:i=>{selected=i;apply()},confirmReplace:()=>files.confirmLeave()});
const embedded=document.documentElement.classList.contains('physics-embed');
const bench=root.querySelector('.bench');
const camera=cameraTools({get,state:()=>config,draw,remember:build.remember});
let original;
import {rotation} from './physics-rotation.js';
import {rigid} from './physics-rigid.js';
const mounts=new Map([['rigid',rigid],['rotation',rotation],['tracks',tracks],['space',space],['program',program],['waves',waves]]);
const editors=new Map();
function editor(key){
    if(!editors.has(key)){
        const mount=mounts.get(key);
        if(!mount)return null;
        editors.set(key,mount(get(key+'-lab'),t,embedded));
    }
    return editors.get(key);
}
let activeScene;
function dimension(key){
    activeScene=key;
    stop();run(false);
    for(const item of editors.values())item.pause();
    const custom=mounts.has(key);
    if(custom)root.classList.remove('reading');
    bench.hidden=custom;
    for(const id of mounts.keys())get(id+'-lab').hidden=id!==key;
    scene.value=key;
    root.querySelector('.workbar h1').textContent=key==='rigid'?t('2D rigid sandbox','二维刚体沙盒'):key==='rotation'?t('Rigid bodies & rotation','刚体与转动'):key==='tracks'?t('Tracks & constraints','轨道与约束运动'):key==='waves'?t('Waves & optics','波动与光学'):t('Mechanics','力学工作区');
    if(custom)editor(key);
    return custom;
}
function preview(on){
    if(on){original=config;config=structuredClone(config)}else{config=original;original=null}
    get('leave-preview').hidden=!on;apply();
}
const figure=figureTools({get,t,root,embedded,state:()=>config,reset,draw,remember:build.remember,preview});
let data,active=false,startTick;
function refresh(){
    record.disabled=!world.bodies.length;
    record.setAttribute('aria-pressed',String(active));
    record.textContent=active?t('Stop recording','停止记录'):t('Start recording','开始记录');
    get('export').disabled=active||!data;
    replay(data,active);
    if(!data)return;
    const state=active?t('Recording','记录中'):data.rows.length===limit?t('Limit reached','已达上限'):t('Stopped','已停止');
    get('capture').textContent=`${state} · ${data.title} · ${data.rows.length} · ${data.rows[0][0].toFixed(3)}–${data.rows.at(-1)[0].toFixed(3)} s`;
    if(!side.hidden)graph(data);
}
function capture(){
    data.rows.push(sample(ticks*dt,world.bodies,data.g));
    if(data.rows.length===limit)active=false;
    refresh();
}
function stop(){
    if(!active)return;
    active=false;
    if(data.rows.at(-1)[0]!==ticks*dt)capture();else refresh();
}
function show(open){
    side.hidden=!open;get('graphs').setAttribute('aria-expanded',String(open));
    get('graphs').textContent=open?t('Hide plot','隐藏绘图'):t('Plot','绘图');refresh();
}
get('graphs').onclick=()=>show(side.hidden);
get('wide').onclick=e=>{
    const wide=e.target.getAttribute('aria-pressed')!=='true';
    e.target.setAttribute('aria-pressed',String(wide));e.target.textContent=wide?t('Shrink','收起'):t('Expand','展开');
};
record.onclick=()=>{
    if(active)return stop();
    if(data&&!confirm(t('Replace the previous recording?','替换上一次记录？未导出的数据将丢失。')))return;
    data={labels:columns(world.bodies.length,world.bodies.some(b=>b.elastic!==undefined)),rows:[],title:scene.selectedOptions[0].textContent,g:config.g};
    active=true;startTick=ticks;capture();show(true);run(true);
};
get('export').onclick=()=>{
    const link=document.createElement('a');link.download=`Physiilab-${Date.now()}.csv`;
    link.href=URL.createObjectURL(new Blob([csv(data)],{type:'text/csv;charset=utf-8'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
const forceLabels={F:t('Applied','外力'),L:t('Links','连接力'),P:t('Pin','固定反力'),G:t('Weight','重力'),N:t('Normal','支持力'),T:t('Rod','摆杆力'),Fs:t('Spring','弹力'),f:t('Friction','摩擦力'),R:t('Stop','挡块力'),Σ:t('Net','合力')};
const forceColors={F:'#be3888',L:'#a855f7',P:'#64748b',G:'#d3542e',N:'#167ab5',T:'#167ab5',Fs:'#8656ca',f:'#ad7317',R:'#64748b',Σ:'#008773'};
function forceDiagram(b){
    const host=get('force-values');host.replaceChildren();
    if(!b||!get('forces').checked)return;
    const forces=forcesOn(b,config.g);
    const scale=135/Math.max(1,...Object.values(forces).map(v=>Math.hypot(...v)));
    host.append(`${name(selected)} · (Fx, Fy) N`);
    for(const [key,[fx,fy]] of Object.entries(forces)){
        const line=document.createElement('div');line.style.borderColor=forceColors[key];
        line.textContent=`${forceLabels[key]} (${fx.toFixed(2)}, ${fy.toFixed(2)})`;host.append(line);
        const len=scale*Math.hypot(fx,fy);if(len<1)continue;
        ctx.save();ctx.translate(100*b.x,800-100*b.y);ctx.rotate(Math.atan2(-fy,fx));
        ctx.strokeStyle=forceColors[key];ctx.lineWidth=key==='Σ'?5:9;
        if(key==='Σ')ctx.setLineDash([10,7]);
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.setLineDash([]);
        const h=Math.min(18,len*.45);ctx.beginPath();ctx.moveTo(len-h,h*.55);ctx.lineTo(len,0);ctx.lineTo(len-h,-h*.55);ctx.stroke();ctx.restore();
    }
    host.append(`a = (${forces.Σ.map(v=>(v/b.m).toFixed(2)).join(', ')}) m/s²`);
    if(!config.length&&!config.k&&config.slope===undefined)host.append(document.createElement('br'),t('Excludes impact impulses.','不含瞬时碰撞冲量。'));
}
function draw(){
    const ink=camera.begin(ctx,getComputedStyle(root).color);
    ctx.strokeStyle=ink;ctx.globalAlpha=.14;ctx.lineWidth=2;
    ctx.beginPath();
    if(get('grid-lines').checked)for(let i=0;i<=1000;i+=100){ctx.moveTo(i,0);ctx.lineTo(i,800);ctx.moveTo(0,i);ctx.lineTo(1000,i)}
    ctx.stroke();ctx.globalAlpha=1;camera.axes(ctx,ink);ctx.lineWidth=5;
    if(config.k){
        const end=100*world.bodies[0].x-30;
        ctx.beginPath();ctx.moveTo(35,500);
        for(let i=1;i<25;i++)ctx.lineTo(35+(end-35)*i/25,500+(i%2?18:-18));
        ctx.lineTo(end,500);ctx.moveTo(35,460);ctx.lineTo(35,530);ctx.lineTo(970,530);ctx.stroke();
    }
    if(config.slope!==undefined){
        ctx.save();ctx.translate(500,400);ctx.rotate(config.slope*Math.PI/180);
        ctx.beginPath();ctx.moveTo(-345,30);ctx.lineTo(330,30);ctx.lineTo(330,-30);ctx.stroke();ctx.restore();
    }
    if(config.length){
        const b=world.bodies[0];ctx.beginPath();ctx.moveTo(500,400);ctx.lineTo(b.x*100,800-b.y*100);ctx.stroke();ctx.fillStyle=ink;ctx.fillRect(491,391,18,18);
    }
    build.paint(ctx,world);
    for(const b of world.bodies)if(b.anchor){
        const {ax,ay}=b.anchor;
        const len=100*Math.hypot(b.x-ax,b.y-ay);
        ctx.save();ctx.translate(100*ax,800-100*ay);ctx.rotate(Math.atan2(ay-b.y,b.x-ax));
        ctx.strokeStyle=ctx.fillStyle='#8656ca';ctx.fillRect(-12,-12,24,24);
        ctx.beginPath();ctx.moveTo(0,0);
        for(let i=1;i<19;i++)ctx.lineTo(i*len/19,(i%2?1:-1)*Math.min(14,len/10));
        ctx.lineTo(len,0);ctx.stroke();ctx.restore();
    }
    world.bodies.forEach((b,i)=>{
        const x=b.x*100,y=800-b.y*100;
        ctx.strokeStyle=colors[i];ctx.beginPath();
        if(get('trails').checked)for(const [u,v] of paths[i]) ctx.lineTo(u,v);
        ctx.globalAlpha=.45;ctx.stroke();ctx.globalAlpha=1;
        ctx.fillStyle=colors[i];ctx.beginPath();ctx.arc(x,y,100*radius,0,Math.PI*2);ctx.fill();
        if(b.fixed){ctx.lineWidth=4;ctx.strokeRect(x-32,y-32,64,64)}
        if(i===selected){ctx.beginPath();ctx.arc(x,y,38,0,Math.PI*2);ctx.stroke()}
        if(get('vectors').checked && Math.hypot(b.vx,b.vy)>.01){
            const angle=Math.atan2(-b.vy,b.vx),len=Math.hypot(b.vx,b.vy)*15;
            ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.translate(30,0);
            ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);
            const tip=Math.min(14,len*.5);
            ctx.lineTo(len-tip,-tip*.6);ctx.moveTo(len,0);ctx.lineTo(len-tip,tip*.6);ctx.stroke();ctx.restore();
        }
        ctx.fillStyle='white';ctx.font='bold 32px system-ui';ctx.textAlign='center';ctx.fillText(short(i),x,y+11);
        if(config.balls[i].name){
            ctx.save();ctx.font='bold 24px system-ui';ctx.fillStyle=ink;
            const w=Math.min(244,ctx.measureText(name(i)).width)/2;
            ctx.fillText(name(i),Math.max(w,Math.min(1000-w,x)),y<68?y+60:y-42,244);ctx.restore();
        }
        const cells=bench.querySelector('.view tbody').rows[i].cells;
        [b.x,b.y,b.vx,b.vy,b.m*(b.vx**2+b.vy**2)/2].forEach((v,j)=>cells[j+1].textContent=v.toFixed(2));
    });
    forceDiagram(world.bodies[selected]);
    kit.paint(ctx,world.bodies,colors);
    figure.paint(ctx,world.bodies);ctx.restore();
    get('time').textContent=`t = ${(ticks*dt).toFixed(3)} s`;
}
function advance(count){
    for(let k=0;k<count;k++){
        world.step();ticks++;kit.step(world.bodies,ticks);
        if(active&&(ticks-startTick)%24===0)capture();
        if(ticks%8===0) world.bodies.forEach((b,i)=>{
            paths[i].push([100*b.x,800-100*b.y]);if(paths[i].length>360) paths[i].shift();
        });
    }
    draw();
}
function loop(now){
    debt+=Math.min(100,now-(last??now))/1000*Number(get('rate').value);last=now;
    const count=Math.floor(debt/dt);debt-=count*dt;advance(count);frame=requestAnimationFrame(loop);
}
function run(on){
    running=on;cancelAnimationFrame(frame);last=null;
    play.textContent=on?t('Pause','暂停'):t('Run','运行');
    if(on) frame=requestAnimationFrame(loop);
}
function reset(){
    if(drag==null&&!figure.reading())build.remember();
    stop();run(false);ticks=debt=0;kit.reset();world=simulation(config);figure.origin(world.bodies);refresh();
    paths=world.bodies.map(b=>[[100*b.x,800-100*b.y]]);
    const table=bench.querySelector('.view tbody');table.replaceChildren();
    world.bodies.forEach((_,i)=>{const row=table.insertRow();row.insertCell().textContent=name(i);for(let j=0;j<5;j++) row.insertCell()});
    play.disabled=get('next').disabled=!world.bodies.length;
    get('notice').textContent='';draw();
}
function valid(){
    if(fits(config.balls)) return true;
    get('notice').textContent=t('Balls cannot start overlapping.','初始位置不能重叠。');return false;
}
function field(target,key,label,min,max,host=get('fields'),prefix='param-'){
    const input=document.createElement('input'),line=document.createElement('label');
    Object.assign(input,{type:'number',id:prefix+key,min,max,step:'any',required:true,value:target[key]??0});
    line.append(label,input);host.append(line);
    input.onchange=()=>{
        if(!input.checkValidity()){
            get('notice').textContent=`${label}: ${min} – ${max}`;input.value=target[key];return;
        }
        const old=target[key]??0;target[key]=input.valueAsNumber;
        if(!valid()){target[key]=old;input.value=old;return}
        if(['vx','vy','fx','fy'].includes(key))build.syncVector();
        reset();
    };
}
function panel(){
    const balls=config.balls,b=balls[selected];
    camera.sync();
    get('body-name-row').hidden=!b;
    const input=get('body-name');input.value=b?.name??'';input.placeholder=short(selected);
    input.onchange=()=>{
        if(!b)return;
        const label=input.value.replace(/[\x00-\x1f]/g,'').trim();
        if(label)b.name=label;else delete b.name;
        panel();draw();build.remember();
        const row=bench.querySelector('.view tbody').rows[selected];if(row)row.cells[0].textContent=name(selected);
    };
    get('objects').hidden=!!config.length||!!config.k||config.slope!==undefined;
    object.replaceChildren(...balls.map((_,i)=>new Option(short(i)+(balls[i].name?' · '+name(i):''),i)));
    object.selectedIndex=selected;object.disabled=get('remove').disabled=!b;get('add').disabled=balls.length>=colors.length;
    get('fields').replaceChildren();
    field(config,'g',t('Gravity','重力加速度')+' (m/s²)',0,30);
    if(config.k){
        field(config,'k',t('Stiffness','劲度系数')+' (N/m)',.1,100);
        field(config,'offset',t('Extension','初始形变')+' (m)',-3.5,3.5);
    }else if(config.slope!==undefined){
        field(config,'slope',t('Incline','倾角')+' (°)',0,85);
        field(config,'mu',t('Friction','摩擦系数')+' μ',0,2);
    }else if(config.length){
        field(config,'length',t('Length','摆长')+' (m)',.3,3.6);
        field(config,'angle',t('Release','释放角度')+' (°)',-175,175);
    }else{
        field(config,'e',t('Restitution','恢复系数'),0,1);
        if(b){
            field(b,'x','x₀ (m)',.3,9.7);field(b,'y','y₀ (m)',.3,7.7);
            if(scene.value==='free'){field(b,'fx',t('Applied','外力')+' Fₓ (N)',-50,50);field(b,'fy',t('Applied','外力')+' Fᵧ (N)',-50,50)}
            field(b,'vx','vₓ₀ (m/s)',-15,15);field(b,'vy','vᵧ₀ (m/s)',-15,15);
        }
    }
    if(b) field(b,'m',t('Mass','质量')+' (kg)',.1,20);
    get('attach').hidden=scene.value!=='free'||!b;
    get('attach').textContent=b?.anchor?t('Detach spring','拆除弹簧'):t('+ Fixed spring','＋ 固定点弹簧');
    if(b?.anchor){
        field(b.anchor,'ax',t('Anchor x','锚点 x')+' (m)',0,10);
        field(b.anchor,'ay',t('Anchor y','锚点 y')+' (m)',0,8);
        field(b.anchor,'rest',t('Rest length','原长')+' (m)',.1,10);
        field(b.anchor,'stiffness',t('Stiffness','劲度系数')+' (N/m)',.1,100);
    }
    build.panel();figure.panel();
    get('hint').textContent=config.k?t('Frictionless · released from rest · Es = ½kΔx²','光滑水平面 · 静止释放 · 弹性势能 Es = ½kΔx²'):
        config.slope!==undefined?t('6 m slide · no rolling · μs = μk · stops at the end','6 m 斜面 · 只滑动不滚动 · 静、动摩擦系数相同 · 末端挡停'):
        config.length?t('Drag the bob to set the release angle.','拖动摆球设置释放角度。'):t('Tap empty space to add a ball (max 6). Drag a ball to reposition. Grid: 1 m.','点空白处加球（最多 6 个），拖动改初始位置。每格 1 m。');
}
get('attach').onclick=()=>{
    const b=config.balls[selected];
    if(b.anchor)delete b.anchor;
    else b.anchor={ax:b.x,ay:b.y>5?8:Math.min(8,b.y+3),rest:1.5,stiffness:15};
    panel();reset();
};
function load(){
    if(dimension(scene.value))return;
    if(!drafts.has(scene.value)) drafts.set(scene.value,preset(scene.value));
    config=drafts.get(scene.value);selected=0;drag=moving=null;panel();reset();
}
function add(b){
    if(config.balls.length>=colors.length || config.length) return;
    config.balls.push(b);if(!valid()){config.balls.pop();return}
    selected=config.balls.length-1;panel();reset();
}
get('add').onclick=()=>{
    for(let x=1;x<=9;x++) if(fits([...config.balls,ball(x,6)])) return add(ball(x,6));
};
get('remove').onclick=()=>{removeBall(config,selected);selected=Math.max(0,selected-1);panel();reset()};
object.onchange=()=>{selected=object.selectedIndex;panel();draw()};

scene.onchange=()=>{
    const next=scene.value;
    // The select already changed; inspect the outgoing editor before switching.
    scene.value=activeScene;
    if(next!==activeScene)files.switchScene(()=>{scene.value=next;load()});
};
get('restore').onclick=()=>{
    if(!files.confirmLeave())return;
    drafts.delete(scene.value);load();
};
play.onclick=()=>run(!running);
get('next').onclick=()=>{run(false);advance(24)};
get('reset').onclick=reset;
document.addEventListener('visibilitychange',()=>{if(document.hidden) run(false)});
function coords(e,margin=.3){
    const [x,y]=camera.pointer(e,canvas);
    const clamp=(v,max)=>Math.max(margin,Math.min(max-margin,Math.round(v*100)/100));
    return [clamp(x,10),clamp(y,8)];
}
canvas.onpointerdown=e=>{
    if(figure.reading()||!e.isPrimary||e.button!==0)return;
    const [u,v]=camera.pointer(e,canvas);
    if(u<0||u>10||v<0||v>8)return;
    moving=null;
    if(figure.start(...coords(e,0))||kit.start(...coords(e,0))){drag=e.pointerId;canvas.setPointerCapture(drag);return}
    if(config.k||config.slope!==undefined)return;
    const [x,y]=coords(e),i=world.bodies.findIndex(b=>Math.hypot(x-b.x,y-b.y)<.45);
    if(i<0){
        const j=config.balls.findIndex(b=>b.anchor&&Math.hypot(x-b.anchor.ax,y-b.anchor.ay)<.42);
        if(j>=0){selected=j;moving='anchor'}
        else if(config.ramp&&Math.hypot(x-config.ramp.x,y-config.ramp.y)<.42)moving='ramp';
        else return add(ball(x,y));
    }
    run(false);if(i>=0)selected=i;panel();draw();drag=e.pointerId;canvas.setPointerCapture(drag);
};
canvas.onpointermove=e=>{
    if(drag!==e.pointerId||figure.move(...coords(e,0))||kit.move(...coords(e,0)))return;
    const [x,y]=coords(e);
    if(moving){
        const [u,v]=coords(e,0);
        if(moving==='anchor')Object.assign(config.balls[selected].anchor,{ax:u,ay:v});
        else Object.assign(config.ramp,{x:u,y:v});
        panel();reset();return;
    }
    if(config.length) config.angle=Math.max(-175,Math.min(175,Math.round(Math.atan2(x-5,4-y)*180/Math.PI)));
    else{
        const b=config.balls[selected],old={...b};Object.assign(b,{x,y});
        if(!valid()){Object.assign(b,old);return}
    }
    reset();
    for(const key of config.length?['angle']:['x','y']) get('param-'+key).value=(config.length?config:config.balls[selected])[key];
};
canvas.onlostpointercapture=()=>{drag=moving=null;kit.end();figure.end();build.remember()};
scene.value=new URLSearchParams(location.search).get('scene')||'free';
if(!scene.value)scene.value='free';load();

const files=projects(get('phys-files'),t,{
    canSave:()=>editors.get(scene.value)?.canSave?.()??true,
    snapshot:()=>({version:1,scene:scene.value,config:editors.get(scene.value)?.snapshot()??structuredClone(original??config)}),
    restore(doc){
        if(doc?.version===1&&mounts.has(doc.scene)){
            if(!editor(doc.scene).restore(doc.config))return false;
            dimension(doc.scene);return true;
        }
        if(!validDesign(doc))return false;
        dimension(doc.scene);replace(structuredClone(doc.config));return true;
    },
    blank(){dimension('free');replace(preset('free'))}
});
scene.disabled=false;
