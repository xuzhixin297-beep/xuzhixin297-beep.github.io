import {dt} from '../lib/pendulum.js';

// A gate reports centre crossings, interpolated between simulation steps.
export function crossingTime(a,b,level,tick){
    if((a<level&&b>=level)||(a>level&&b<=level))return (tick-1+(level-a)/(b-a))*dt;
}
export function instruments(get,t,draw){
    const ends=['Px','Py','Qx','Qy'].map(get),points=[2,2,6,5];
    const ruler=get('ruler'),gate=get('gate'),level=get('level'),flash=get('flash');
    let handle=null,axis='off',height=4,interval=0,elapsed=0,counting=false;
    const snapshots=[],previous=[],events=[];
    function watch(){
        get('watch').textContent=counting?t('Stop watch','停止计时'):t('Start watch','开始计时');
        get('elapsed').textContent=(elapsed*dt).toFixed(3)+' s';
    }
    get('watch').onclick=()=>{counting=!counting;watch()};
    get('zero').onclick=()=>{elapsed=0;watch()};
    function clearGate(){
        previous.length=events.length=0;
        get('crossing').textContent=axis==='off'?'':t('Waiting for crossing…','等待球心通过…');
    }
    gate.onchange=()=>{
        axis=gate.value;get('gate-pos').hidden=axis==='off';level.max=axis==='x'?10:8;
        height=Math.min(height,+level.max);level.value=height;clearGate();draw();
    };
    level.onchange=()=>{
        if(level.value&&level.validity.valid)height=+level.value;
        level.value=height;clearGate();draw();
    };
    flash.onchange=()=>{interval=+flash.value;snapshots.length=0;draw()};
    get('kit').ontoggle=()=>{
        if(!get('kit').open){ruler.checked=false;ruler.onchange()}
    };
    ruler.onchange=()=>{get('ends').hidden=!ruler.checked;handle=null;draw()};
    ends.forEach((input,i)=>{
        input.value=points[i];input.onchange=()=>{
            if(input.value&&input.validity.valid)points[i]=+input.value;
            input.value=points[i];draw();
        };
    });
    function move(x,y){
        if(handle===null)return false;
        points.splice(handle,2,x,y);ends[handle].value=x;ends[handle+1].value=y;draw();return true;
    }
    function start(x,y){
        if(!ruler.checked)return false;
        const distance=i=>Math.hypot(x-points[i],y-points[i+1]);
        handle=distance(0)<distance(2)?0:2;return move(x,y);
    }
    function step(bodies,tick){
        if(counting)elapsed++;
        if(interval&&tick%interval===0){
            snapshots.push(bodies.map(b=>[b.x,b.y]));if(snapshots.length>40)snapshots.shift();
        }
        if(axis==='off')return;
        bodies.forEach((b,i)=>{
            const time=crossingTime(previous[i],b[axis],height,tick);previous[i]=b[axis];
            if(time===undefined)return;
            events.unshift(`${'ABCDEF'[i]} · ${time.toFixed(4)} s`);events.length=Math.min(3,events.length);
            get('crossing').textContent=events.join(' / ');
        });
    }
    function paint(ctx,bodies,colors){
        if(counting)get('elapsed').textContent=(elapsed*dt).toFixed(3)+' s';
        ctx.save();ctx.lineWidth=4;ctx.globalAlpha=.45;
        for(const frame of snapshots) frame.forEach(([x,y],i)=>{
            ctx.strokeStyle=colors[i];ctx.beginPath();ctx.arc(x*100,800-y*100,23,0,2*Math.PI);ctx.stroke();
        });
        ctx.globalAlpha=1;
        if(axis!=='off'){
            if(!previous.length)for(const b of bodies)previous.push(b[axis]);
            ctx.strokeStyle='#dc5621';ctx.setLineDash([14,9]);ctx.beginPath();
            if(axis==='x'){ctx.moveTo(height*100,0);ctx.lineTo(height*100,800)}
            else{ctx.moveTo(0,800-height*100);ctx.lineTo(1000,800-height*100)}
            ctx.stroke();ctx.setLineDash([]);
        }
        if(ruler.checked){
            const [x,y,u,v]=points,angle=Math.atan2(v-y,u-x),len=Math.hypot(u-x,v-y);
            get('distance').textContent=`${len.toFixed(3)} m · ${len?(angle*180/Math.PI).toFixed(1)+'°':'—'}`;
            ctx.save();ctx.translate(x*100,800-y*100);ctx.rotate(-angle);
            ctx.strokeStyle='#b57412';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len*100,0);
            for(let j=0;j<len*10;j++){ctx.moveTo(j*10,0);ctx.lineTo(j*10,j%10?10:25)}
            ctx.stroke();ctx.restore();
            ctx.font='bold 29px system-ui';ctx.textAlign='center';
            for(const [a,b,key] of [[x,y,'P'],[u,v,'Q']]){
                ctx.fillStyle='#995409';ctx.beginPath();ctx.arc(a*100,800-b*100,19,0,2*Math.PI);ctx.fill();
                ctx.fillStyle='white';ctx.fillText(key,a*100,810-b*100);
            }
        }
        ctx.restore();
    }
    return {start,move,end(){handle=null},step,paint,reset(){
        counting=false;elapsed=0;watch();clearGate();snapshots.length=0;handle=null;
    }};
}
