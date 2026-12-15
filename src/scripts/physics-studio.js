import {simulation,dt,preset,ball,fits,radius} from '../lib/physics-scene.js';
const root=document.querySelector('#mechanics'), get=id=>root.querySelector('#'+id);
const t=(en,zh)=>root.dataset.cn==='true'?zh:en;
const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
const scene=get('scene'),object=get('object'),play=get('play');
const drafts=new Map(),colors=['#078379','#d45a23','#5066ca','#a64684','#887026','#48772c'];
const name=i=>String.fromCharCode(65+i);
let config,world,selected=0,ticks,paths,running=false,last,debt,frame,drag;
function draw(){
    const ink=getComputedStyle(root).color;
    ctx.clearRect(0,0,1000,800);ctx.strokeStyle=ink;ctx.globalAlpha=.14;ctx.lineWidth=2;
    ctx.beginPath();
    for(let i=0;i<=1000;i+=100){ctx.moveTo(i,0);ctx.lineTo(i,800);ctx.moveTo(0,i);ctx.lineTo(1000,i)}
    ctx.stroke();ctx.globalAlpha=1;ctx.lineWidth=5;
    if(config.length){
        const b=world.bodies[0];ctx.beginPath();ctx.moveTo(500,400);ctx.lineTo(b.x*100,800-b.y*100);ctx.stroke();ctx.fillStyle=ink;ctx.fillRect(491,391,18,18);
    }
    world.bodies.forEach((b,i)=>{
        const x=b.x*100,y=800-b.y*100;
        ctx.strokeStyle=colors[i];ctx.beginPath();
        for(const [u,v] of paths[i]) ctx.lineTo(u,v);
        ctx.globalAlpha=.45;ctx.stroke();ctx.globalAlpha=1;
        ctx.fillStyle=colors[i];ctx.beginPath();ctx.arc(x,y,100*radius,0,Math.PI*2);ctx.fill();
        if(i===selected){ctx.beginPath();ctx.arc(x,y,38,0,Math.PI*2);ctx.stroke()}
        ctx.fillStyle='white';ctx.font='bold 32px system-ui';ctx.textAlign='center';ctx.fillText(name(i),x,y+11);
        const cells=root.querySelector('tbody').rows[i].cells;
        [b.x,b.y,b.vx,b.vy,b.m*(b.vx**2+b.vy**2)/2].forEach((v,j)=>cells[j+1].textContent=v.toFixed(2));
    });
    get('time').textContent=`t = ${(ticks*dt).toFixed(3)} s`;
}
function advance(count){
    for(let k=0;k<count;k++){
        world.step();ticks++;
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
    run(false);ticks=debt=0;world=simulation(config);
    paths=world.bodies.map(b=>[[100*b.x,800-100*b.y]]);
    const table=root.querySelector('tbody');table.replaceChildren();
    world.bodies.forEach((_,i)=>{const row=table.insertRow();row.insertCell().textContent=name(i);for(let j=0;j<5;j++) row.insertCell()});
    play.disabled=get('next').disabled=!world.bodies.length;
    get('notice').textContent='';draw();
}
function valid(){
    if(fits(config.balls)) return true;
    get('notice').textContent=t('Balls cannot start overlapping.','初始位置不能重叠。');return false;
}
function field(target,key,label,min,max){
    const input=document.createElement('input'),line=document.createElement('label');
    Object.assign(input,{type:'number',id:'param-'+key,min,max,step:'any',required:true,value:target[key]});
    line.append(label,input);get('fields').append(line);
    input.onchange=()=>{
        if(!input.checkValidity()){
            get('notice').textContent=`${label}: ${min} – ${max}`;input.value=target[key];return;
        }
        const old=target[key];target[key]=input.valueAsNumber;
        if(!valid()){target[key]=old;input.value=old;return}
        reset();
    };
}
function panel(){
    const balls=config.balls,b=balls[selected];
    get('objects').hidden=!!config.length;
    object.replaceChildren(...balls.map((_,i)=>new Option(t('Ball ','小球 ')+name(i),i)));
    object.selectedIndex=selected;object.disabled=get('remove').disabled=!b;get('add').disabled=balls.length>=colors.length;
    get('fields').replaceChildren();
    field(config,'g',t('Gravity','重力加速度')+' (m/s²)',0,30);
    if(config.length){
        field(config,'length',t('Length','摆长')+' (m)',.3,3.6);
        field(config,'angle',t('Release','释放角度')+' (°)',-175,175);
    }else{
        field(config,'e',t('Restitution','恢复系数'),0,1);
        if(b){
            field(b,'x','x₀ (m)',.3,9.7);field(b,'y','y₀ (m)',.3,7.7);
            field(b,'vx','vₓ₀ (m/s)',-15,15);field(b,'vy','vᵧ₀ (m/s)',-15,15);
        }
    }
    if(b) field(b,'m',t('Mass','质量')+' (kg)',.1,20);
    get('hint').textContent=config.length?t('Drag the bob to set the release angle.','拖动摆球设置释放角度。'):t('Tap empty space to add a ball (max 6). Drag a ball to reposition. Grid: 1 m.','点空白处加球（最多 6 个），拖动改初始位置。每格 1 m。');
}
function load(){
    if(!drafts.has(scene.value)) drafts.set(scene.value,preset(scene.value));
    config=drafts.get(scene.value);selected=0;drag=null;panel();reset();
}
function add(b){
    if(config.balls.length>=colors.length || config.length) return;
    config.balls.push(b);if(!valid()){config.balls.pop();return}
    selected=config.balls.length-1;panel();reset();
}
get('add').onclick=()=>{
    for(let x=1;x<=9;x++) if(fits([...config.balls,ball(x,6)])) return add(ball(x,6));
};
get('remove').onclick=()=>{config.balls.splice(selected,1);selected=Math.max(0,selected-1);panel();reset()};
object.onchange=()=>{selected=object.selectedIndex;panel();draw()};
scene.onchange=load;
get('restore').onclick=()=>{drafts.delete(scene.value);load()};
play.onclick=()=>run(!running);
get('next').onclick=()=>{run(false);advance(24)};
get('reset').onclick=reset;
document.addEventListener('visibilitychange',()=>{if(document.hidden) run(false)});
function coords(e){
    const r=canvas.getBoundingClientRect();
    const clamp=(v,max)=>Math.max(.3,Math.min(max-.3,Math.round(v*100)/100));
    return [clamp((e.clientX-r.left)*10/r.width,10),clamp((r.bottom-e.clientY)*8/r.height,8)];
}
canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    const [x,y]=coords(e),i=world.bodies.findIndex(b=>Math.hypot(x-b.x,y-b.y)<.45);
    if(i<0)return add(ball(x,y));
    run(false);selected=i;panel();draw();drag=e.pointerId;canvas.setPointerCapture(drag);
};
canvas.onpointermove=e=>{
    if(drag!==e.pointerId)return;
    const [x,y]=coords(e);
    if(config.length) config.angle=Math.max(-175,Math.min(175,Math.round(Math.atan2(x-5,4-y)*180/Math.PI)));
    else{
        const b=config.balls[selected],old={...b};Object.assign(b,{x,y});
        if(!valid()){Object.assign(b,old);return}
    }
    reset();
    for(const key of config.length?['angle']:['x','y']) get('param-'+key).value=(config.length?config:config.balls[selected])[key];
};
canvas.onlostpointercapture=()=>drag=null;
scene.value=new URLSearchParams(location.search).get('scene')||'free';
if(!scene.value)scene.value='free';load();
