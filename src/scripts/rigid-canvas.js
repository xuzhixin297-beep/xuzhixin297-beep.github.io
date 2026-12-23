const colors=['#0f766e','#4f46e5','#be185d','#0369a1','#a16207'];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function outline(b){
    const p=new Path2D();
    if(b.shape==='disk')p.arc(0,0,b.r,0,2*Math.PI);
    else if(b.shape==='box')p.rect(-b.r,-b.h/2,2*b.r,b.h);
    else{
        const n=b.shape==='triangle'?3:6;
        for(let i=0;i<n;i++)p.lineTo(b.r*Math.cos(i*2*Math.PI/n),b.r*Math.sin(i*2*Math.PI/n));
        p.closePath();
    }
    return p;
}
function rotate(x,y,a){return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]}
function forcePoint(b,s){const [x,y]=rotate(b.px,b.py,s.angle);return [s.x+x,s.y+y]}
export function rigidCanvas(canvas,{edit,measure,embedded}){
    const g=canvas.getContext('2d');canvas.width=1200;canvas.height=800;
    let cfg,index,states,tool,drag,locked;
    const line=(x,y,X,Y,color,width=.035)=>{
        g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.lineWidth=width;g.strokeStyle=color;g.stroke();
    };
    function dot(x,y,r,color){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill()}
    function draw(c,selected,read,mode,view){
        locked=view?.locked;
        cfg=c;index=selected;states=read;tool=mode;
        g.setTransform(100,0,0,-100,0,800);g.fillStyle='#f8fafc';g.fillRect(0,0,12,8);
        for(let x=0;x<=12;x++)line(x,0,x,8,'#dbe5ef',.012);
        for(let y=0;y<=8;y++)line(0,y,12,y,'#dbe5ef',.012);
        if(c.walls){g.lineWidth=.1;g.strokeStyle='#475569';g.strokeRect(0,0,12,8)}
        if(view?.seconds){
            const {frames,end,seconds,peer}=view;
            for(const id of [selected,peer]){
                if(id<0||!read[id])continue;
                g.save();g.strokeStyle=id===selected?'#087c75':'#6d4ac4';g.lineWidth=.042;
                if(id!==selected)g.setLineDash([.09,.07]);
                g.beginPath();
                for(let n=Math.max(0,end-seconds*20);n<=end;n++){
                    const b=frames[n].bodies[id];g.lineTo(b.x,b.y);
                }
                g.lineTo(read[id].x,read[id].y);g.stroke();g.restore();
            }
        }
        c.bodies.forEach((b,i)=>{
            const s=read[i],color=b.fixed?'#475569':colors[i%colors.length];
            g.save();g.translate(s.x,s.y);g.rotate(s.angle);const p=outline(b);
            g.fillStyle=color+'45';g.fill(p);g.strokeStyle=color;g.lineWidth=i===index?.085:.035;g.stroke(p);
            line(0,0,b.r,0,color);g.restore();
            g.save();g.translate(s.x,s.y);g.scale(1,-1);g.fillStyle='#0f172a';g.textAlign='center';g.font='bold 0.31px system-ui';g.fillText(String(i+1),0,-.05);g.restore();
        });
        for(const j of c.joints){
            const a=read[j.a],b=read[j.b],color='#475569';
            if(j.kind==='rod')line(a.x,a.y,b.x,b.y,color,.07);
            else if(j.kind==='rope'||j.kind==='spring'){
                const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1e-9;
                if(j.kind==='rope'){
                    const sag=Math.sqrt(Math.max(0,j.length**2-d**2))/2;
                    const x=(a.x+b.x)/2+Math.sign(dx||1)*dy*sag/d,y=(a.y+b.y)/2-Math.abs(dx)*sag/d;
                    line(a.x,a.y,x,y,'#a16207');line(x,y,b.x,b.y,'#a16207');
                }else{
                    let x=a.x,y=a.y;
                    for(let i=1;i<=18;i++){
                        const offset=i===18?0:(i%2?1:-1)*.12/d;
                        const u=a.x+dx*i/18-dy*offset,v=a.y+dy*i/18+dx*offset;
                        line(x,y,u,v,'#0d9488');x=u;y=v;
                    }
                }
            }
            else if(j.kind==='pulley'){
                const l=c.bodies[j.a].x,r=c.bodies[j.b].x;
                line(a.x,a.y,l,j.y,color);line(l,j.y,r,j.y,color);line(r,j.y,b.x,b.y,color);
                for(const x of [l,r])dot(x,j.y,.15,color);
            }else{
                const start=c.bodies[j.a], [dx,dy]=rotate(j.x-start.x,j.y-start.y,a.angle-start.angle);
                const x=j.kind==='pin'?j.x:a.x+dx,y=j.kind==='pin'?j.y:a.y+dy;
                line(a.x,a.y,x,y,color);line(b.x,b.y,x,y,color);dot(x,y,.13,color);dot(x,y,.06,'white');
            }
        }
        c.bodies.forEach((b,i)=>{
            if(b.fixed||(!b.fx&&!b.fy&&(i!==index||mode==='move')))return;
            const [x,y]=forcePoint(b,read[i]),X=x+b.fx/5,Y=y+b.fy/5,a=Math.atan2(b.fy,b.fx);
            const color='#c2410c';dot(x,y,.105,color);
            if(b.fx||b.fy){
                line(x,y,X,Y,color,.055);
                for(const sign of [-1,1])line(X,Y,X-.23*Math.cos(a+sign*.5),Y-.23*Math.sin(a+sign*.5),color,.055);
            }
        });
    }
    function position(e){const r=canvas.getBoundingClientRect();return [12*(e.clientX-r.left)/r.width,8*(r.bottom-e.clientY)/r.height]}
    canvas.onpointerdown=e=>{
        if(drag||e.button!==0)return;
        const [x,y]=position(e);let id=index;
        if(locked||embedded||tool==='move'){
            id=states.findLastIndex((s,i)=>{
                const [u,v]=rotate(x-s.x,y-s.y,-s.angle);
                g.save();g.resetTransform();const hit=g.isPointInPath(outline(cfg.bodies[i]),u,v);g.restore();return hit;
            });
            if(id<0)return;
            measure(id);
            if(locked||embedded)return;
        }
        drag={id,pointer:e.pointerId,x,y,base:structuredClone(cfg)};canvas.setPointerCapture(e.pointerId);
    };
    function change(e,final){
        if(!drag||drag.pointer!==e.pointerId)return;
        const [x,y]=position(e),next=structuredClone(drag.base),b=next.bodies[drag.id];
        if(tool==='move'){
            b.x=clamp(b.x+(x-drag.x),0,12);b.y=clamp(b.y+(y-drag.y),0,8);
        }else if(tool==='point'){
            const [u,v]=rotate(x-b.x,y-b.y,-b.angle);
            b.px=clamp(u,-2,2);b.py=clamp(v,-2,2);
        }else{
            const [u,v]=forcePoint(b,b);b.fx=clamp(5*(x-u),-100,100);b.fy=clamp(5*(y-v),-100,100);
        }
        if(final){drag=null;edit(next)}else draw(next,index,next.bodies,tool);
    }
    canvas.onpointermove=e=>change(e,false);canvas.onpointerup=e=>change(e,true);
    canvas.onlostpointercapture=()=>{if(drag){const c=drag.base;drag=null;draw(c,index,c.bodies,tool)}};
    return draw;
}
