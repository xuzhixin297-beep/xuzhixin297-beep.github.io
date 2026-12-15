// Annotations live in metres, independent of the canvas backing resolution.
export function figureTools({get,t,root,embedded,state,reset,remember,draw,preview}){
    const editor=get('illustrate'), list=get('annotations'), prompt=get('prompt-text'), key=get('reader-key');
    const slider=get('reader-slider'), range=slider.querySelector('input'), output=slider.querySelector('output');
    const switches={grid:'grid-lines',forces:'forces',vectors:'vectors',trails:'trails'};
    const options=()=>Object.fromEntries(Object.entries(switches).map(([k,id])=>[k,get(id).checked]));
    const current=()=>state().figure??={caption:'',control:'none',notes:[],...options()};
    const reading=()=>root.classList.contains('reading');
    let handle=null;
    function commit(){remember();draw()}
    for(const id of Object.values(switches))get(id).onchange=()=>{Object.assign(current(),options());commit()};
    prompt.oninput=()=>{current().caption=prompt.value;get('reader-prompt').textContent=prompt.value};
    prompt.onchange=commit;
    key.onchange=()=>{current().control=key.value;commit()};
    get('preview-figure').onclick=()=>preview(true);
    get('leave-preview').onclick=()=>preview(false);
    for(const arrow of [false,true])get(arrow?'new-arrow':'new-label').onclick=()=>{
        const notes=current().notes;if(notes.length>=12)return;
        const x=arrow?5:notes.length<6?1:5,y=arrow?4+notes.length%3:7-notes.length%6;
        notes.push({x,y,u:x+3,v:y-1,arrow,text:arrow?'':t('Label','标注'),color:'#ce582e'});
        panel();commit();list.lastChild.firstChild.select();
    };
    function renderNotes(notes){
        list.replaceChildren();get('new-label').disabled=get('new-arrow').disabled=notes.length>=12;
        notes.forEach((n,i)=>{
            const row=document.createElement('div'), text=document.createElement('input'), color=document.createElement('input'), remove=document.createElement('button');
            text.maxLength=40;text.value=n.text;text.placeholder=n.arrow?t('Arrow','箭头'):t('Label','标注');
            text.setAttribute('aria-label',text.placeholder+' '+(i+1));
            color.type='color';color.value=n.color;color.setAttribute('aria-label',t('Color ','颜色 ')+(i+1));
            text.oninput=()=>{n.text=text.value;draw()};color.oninput=()=>{n.color=color.value;draw()};
            color.onchange=text.onchange=commit;
            remove.textContent='×';remove.setAttribute('aria-label',t('Remove annotation ','删除标注 ')+(i+1));
            remove.onclick=()=>{const f=current();
                if(f.control.startsWith('arrow:')){
                    const j=Number(f.control.split(':')[1]);
                    if(j>=i)f.control=j===i?'none':`arrow:${j-1}`;
                }
                notes.splice(i,1);panel();commit()};
            row.append(text,color,remove);list.append(row);
        });
    }
    function panel(){
        const c=state(),f=c.figure;
        root.classList.toggle('reading',embedded&&!!f||!get('leave-preview').hidden);
        for(const [k,id] of Object.entries(switches))get(id).checked=f?.[k]??(k!=='vectors');
        prompt.value=get('reader-prompt').textContent=f?.caption??'';
        renderNotes(f?.notes??[]);
        const fields=new Map();
        for(const el of get('fields').querySelectorAll('input[id^="param-"]')){
            const k=el.id.slice(6);
            if(['g','e','k','offset','slope','mu','length','angle'].includes(k))fields.set(k,[el.parentElement.textContent,c,k,+el.min,+el.max]);
        }
        c.balls.forEach((b,i)=>{
            const add=(k,label,min,max)=>fields.set(`${i}:${k}`,[`${String.fromCharCode(65+i)} · ${label}`,b,k,min,max]);
            add('m','m (kg)',.1,20);
            if(!c.k&&!c.length&&c.slope===undefined&&!b.fixed){
                add('vx','vₓ₀ (m/s)',-15,15);add('vy','vᵧ₀ (m/s)',-15,15);
                if(get('scene').value==='free'){add('fx','Fₓ (N)',-50,50);add('fy','Fᵧ (N)',-50,50)}
            }
        });
        f?.notes.forEach((n,i)=>{
            if(!n.arrow)return;
            const angle=Math.atan2(n.v-n.y,n.u-n.x)*180/Math.PI;
            const length=Math.hypot(n.v-n.y,n.u-n.x);
            const turn={get angle(){return angle},set angle(deg){
                const rad=deg*Math.PI/180,dx=Math.cos(rad),dy=Math.sin(rad);
                const r=Math.min(length,dx===0?Infinity:(dx>0?10-n.x:-n.x)/dx,dy===0?Infinity:(dy>0?8-n.y:-n.y)/dy);
                n.u=Math.max(0,Math.min(10,n.x+r*dx));n.v=Math.max(0,Math.min(8,n.y+r*dy));
            }};
            fields.set(`arrow:${i}`,[t('Arrow ','箭头 ')+(i+1)+' (°)',turn,'angle',-180,180]);
        });
        key.replaceChildren(new Option(t('No slider','无滑块'),'none'),...[...fields].map(([k,[label]])=>new Option(label,k)));
        const control=f?.control;
        key.value=fields.has(control)?control:'none';
        slider.hidden=!reading()||!fields.has(control);
        if(slider.hidden)return;
        const [label,obj,k,min,max]=fields.get(control);
        slider.firstElementChild.textContent=label;
        Object.assign(range,{min,max,step:.01,value:obj[k]??0});output.value=range.value;
        range.oninput=()=>{obj[k]=range.valueAsNumber;output.value=range.value;if(control.startsWith('arrow:'))draw();else reset()};
    }
    function paint(ctx){
        ctx.save();ctx.lineWidth=6;ctx.textAlign='left';ctx.font='600 34px system-ui';
        for(const n of state().figure?.notes??[]){
            const x=n.x*100,y=800-n.y*100,u=n.u*100,v=800-n.v*100;
            ctx.fillStyle=ctx.strokeStyle=n.color;
            if(n.arrow){
                ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
                ctx.save();ctx.translate(u,v);ctx.rotate(Math.atan2(v-y,u-x));ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-24,11);ctx.lineTo(-24,-11);ctx.fill();ctx.restore();
            }
            ctx.fillText(n.text,Math.min(x,990-Math.min(950,ctx.measureText(n.text).width)),Math.max(36,y-14),950);
            if(!reading()&&editor.open)for(const [a,b] of n.arrow?[[x,y],[u,v]]:[[x,y]]){ctx.beginPath();ctx.arc(a,b,12,0,2*Math.PI);ctx.fill()}
        }
        ctx.restore();
    }
    editor.ontoggle=draw;
    function start(x,y){
        if(reading()||!editor.open)return false;
        for(const n of [...(state().figure?.notes??[])].reverse())for(const [a,b] of n.arrow?[['u','v'],['x','y']]:[['x','y']]){
            if(Math.hypot(n[a]-x,n[b]-y)<.42){handle={n,a,b};return true}
        }
        return false;
    }
    function move(x,y){if(!handle)return false;const {n,a,b}=handle;n[a]=x;n[b]=y;draw();return true}
    return {panel,paint,start,move,reading,end(){handle=null}};
}
