import {forcesOn} from '../lib/physics-scene.js';

const colors={F:'#ac4779',L:'#8054ae',P:'#64748b',G:'#bc522c',N:'#226fa4',T:'#226fa4',Fs:'#7652af',f:'#976415',R:'#64748b',Σ:'#14665c'};
const number=v=>Math.abs(v)<.005?'0.00':v.toFixed(2);

// Keep labels in canvas pixels when the camera zooms. Each box is [centre x, centre y, half width, half height].
function label(ctx,{key,x,y,u,v},boxes){
    const w=key==='Fs'?24:18,h=19;
    for(const [dx,dy] of [[u,v],[-v,u],[v,-u],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
        const cx=x+dx*(w+11),cy=y+dy*(h+11);
        if(cx<w||cy<h||cx>1000-w||cy>800-h)continue;
        if(boxes.some(([a,b,r,s])=>Math.abs(cx-a)<w+r+3&&Math.abs(cy-b)<h+s+3))continue;
        boxes.push([cx,cy,w,h]);
        ctx.fillStyle=colors[key];ctx.beginPath();ctx.roundRect(cx-w,cy-h,w*2,h*2,4);ctx.fill();
        ctx.fillStyle='white';ctx.fillText(key,cx,cy);return;
    }
}

function arrows(ctx,b,entries,occupied){
    const {a,e,f}=ctx.getTransform(),x0=b.x*100*a+e,y0=(800-b.y*100)*a+f;
    const boxes=occupied.map(([x,y,w,h])=>[x*a+e,y*a+f,w*a,h*a]);
    const scale=150/Math.max(1,...entries.map(([,v])=>Math.hypot(...v)));
    const drawn=[];
    ctx.save();ctx.resetTransform();ctx.font='bold 26px ui-monospace,monospace';ctx.textAlign='center';ctx.textBaseline='middle';
    for(const [key,[fx,fy]] of entries){
        const size=Math.hypot(fx,fy),len=size*scale;if(len<1)continue;
        const u=fx/size,v=-fy/size,net=key==='Σ';
        // Parallel shafts use separate lanes, including when weight equals the net force.
        const lane=drawn.filter(d=>d.u*u+d.v*v>.988).length*20;
        const start=42*a,end=start+len,head=Math.min(17,len*.5);
        ctx.save();ctx.translate(x0,y0);ctx.rotate(Math.atan2(v,u));ctx.translate(0,lane);
        ctx.lineWidth=net?7:5;ctx.strokeStyle=colors[key];
        if(net)ctx.setLineDash([13,8]);
        ctx.beginPath();ctx.moveTo(start,0);ctx.lineTo(end,0);ctx.stroke();ctx.setLineDash([]);
        ctx.beginPath();ctx.moveTo(end-head,-head*.5);ctx.lineTo(end,0);ctx.lineTo(end-head,head*.5);ctx.stroke();ctx.restore();
        const x=x0+end*u-lane*v,y=y0+end*v+lane*u;
        drawn.push({key,x,y,u,v});
        for(let d=0;d<len;d+=14)boxes.push([x-d*u,y-d*v,8,8]);
    }
    for(const arrow of drawn)label(ctx,arrow,boxes);
    ctx.restore();
}

export function forceDisplay(get,t){
    const labels={F:t('Applied','外力'),L:t('Links','连接力'),P:t('Pin','固定反力'),G:t('Weight','重力'),N:t('Normal','支持力'),T:t('Rod','摆杆力'),Fs:t('Spring','弹力'),f:t('Friction','摩擦力'),R:t('Stop','挡块力'),Σ:t('Net','合力')};
    const host=get('force-values'),rows=get('force-rows'),enabled=get('forces');
    let keys='';
    return (ctx,b,config,name,occupied)=>{
        host.hidden=!b||!enabled.checked;if(host.hidden)return;
        const forces=forcesOn(b,config.g),entries=Object.entries(forces),next=Object.keys(forces).join(',');
        if(keys!==next){
            rows.replaceChildren();keys=next;
            for(const [key] of entries){
                const row=rows.insertRow(),title=document.createElement('th');
                title.scope='row';title.textContent=`${key} · ${labels[key]}`;title.style.setProperty('--force',colors[key]);
                row.append(title);row.insertCell();row.insertCell();row.insertCell();
            }
        }
        get('force-body').textContent=name;
        entries.forEach(([,v],i)=>[Math.hypot(...v),...v].forEach((value,j)=>{
            const cell=rows.rows[i].cells[j+1],text=number(value);if(cell.textContent!==text)cell.textContent=text;
        }));
        get('acceleration').textContent=`a = (${forces.Σ.map(v=>number(v/b.m)).join(', ')}) m/s²`;
        get('impact-note').hidden=!!config.length||!!config.k||config.slope!==undefined;
        arrows(ctx,b,entries,occupied);
    };
}
