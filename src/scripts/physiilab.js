import {dt,pendulum} from '../lib/pendulum.js';

const root=document.querySelector('#physiilab');
const get=id=>root.querySelector('#'+id);
const cn=root.dataset.cn==='true', links=get('links'), angle=get('angle'), play=get('play');
const presets=root.querySelectorAll('[data-links]');
const ctx=root.querySelector('canvas').getContext('2d');
ctx.setTransform(2,0,0,2,480,480);
ctx.lineCap='round';
const compare=get('compare'), offset=get('offset');
let systems,ticks,previous,debt,frame;
let running=!matchMedia('(prefers-reduced-motion: reduce)').matches;
function system(degrees){
    return {model:pendulum(+links.value,degrees),trail:[]};
}
function dot(x,y,r,color){
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
}
function draw(){
    ctx.clearRect(-240,-240,480,480);
    const ink=getComputedStyle(root).color;
    ctx.strokeStyle=ink;ctx.lineWidth=1;ctx.globalAlpha=.23;
    ctx.setLineDash([4,6]);ctx.beginPath();ctx.arc(0,0,214,0,Math.PI*2);
    ctx.moveTo(0,0);ctx.lineTo(0,214);ctx.stroke();ctx.setLineDash([]);
    ctx.globalAlpha=1;
    const tips=systems.map((system,i)=>render(system,i===1,ink));
    if(tips.length===2){
        const [[x,y],[u,v]]=tips;
        const distance=Math.hypot(x-u,y-v);
        get('distance').textContent=distance<.01?`${(distance*1000).toFixed(2)} mm`:`${distance.toFixed(3)} m`;
    }
    get('clock').textContent=`t = ${(ticks*dt).toFixed(2)} s`;
}
function render({model,trail},second,ink){
    ctx.save();
    if(second) ctx.setLineDash([7,6]);
    ctx.lineWidth=3;
    for(let end=trail.length-1;end>0;end-=24){
        const age=(trail.length-1-end)/1440;
        ctx.strokeStyle=second?'#be5698':`hsl(${172+92*age} 78% 44%)`;ctx.globalAlpha=.95*(1-age);
        ctx.beginPath();ctx.moveTo(...trail[end]);
        for(let j=end-1;j>=Math.max(0,end-24);j--) ctx.lineTo(...trail[j]);
        ctx.stroke();
    }
    ctx.globalAlpha=1;ctx.strokeStyle=second?'#bc4088':ink;ctx.lineWidth=second?3:4;
    const points=model.points();
    ctx.beginPath();ctx.moveTo(0,0);
    for(const [x,y] of points) ctx.lineTo(107*x,107*y);
    ctx.stroke();dot(0,0,8,ink);dot(0,0,3,'white');
    points.forEach(([x,y],i)=>{
        const tip=i===points.length-1;
        if(second){
            ctx.beginPath();ctx.arc(x*107,y*107,tip?17:12,0,Math.PI*2);ctx.stroke();return;
        }
        dot(x*107,y*107,tip?14:10,'white');dot(x*107,y*107,tip?11:7,tip?'#ed7128':'#08766e');
    });
    ctx.restore();
    return points.at(-1);
}
function advance(now){
    debt+=Math.min(.05,(now-(previous??now))/1000);previous=now;
    while(debt>=dt){
        ticks++;debt-=dt;
        for(const {model,trail} of systems){
            model.step();
            if(ticks%4!==0) continue;
            trail.push(model.points().at(-1).map(v=>107*v));
            if(trail.length>1441) trail.shift();
        }
    }
    draw();frame=requestAnimationFrame(advance);
}
function schedule(){
    cancelAnimationFrame(frame);previous=null;
    play.textContent=running?(cn?'暂停':'Pause'):(cn?'播放':'Play');
    if(running&&!document.hidden) frame=requestAnimationFrame(advance);
}
function reset(){
    systems=[system(+angle.value)];
    if(compare.checked) systems.push(system(+angle.value + +offset.value));
    get('difference').hidden=get('legend').hidden=!compare.checked;
    offset.nextElementSibling.textContent=Number(offset.value).toFixed(2)+'°';
    ticks=debt=0;
    links.nextElementSibling.textContent=links.value;
    angle.nextElementSibling.textContent=angle.value+'°';
    for(const p of presets) p.setAttribute('aria-pressed',String(p.dataset.links===links.value&&p.dataset.angle===angle.value));
    draw();schedule();
}
for(const p of presets) p.onclick=()=>{
    links.value=p.dataset.links;angle.value=p.dataset.angle;reset();
    if(matchMedia('(max-width:760px)').matches) root.querySelector('.studio').scrollIntoView({block:'nearest'});
};
compare.onchange=offset.oninput=links.oninput=angle.oninput=get('restart').onclick=reset;
play.onclick=()=>{running=!running;schedule()};
get('clear').onclick=()=>{for(const item of systems) item.trail.length=0;draw()};
document.addEventListener('visibilitychange',schedule);
new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme']});
reset();
