import {controls,setControls,moveLayer} from '../lib/physics-design.js';
// Annotations live in metres, independent of the canvas backing resolution.
export function figureTools({get,t,root,embedded,state,reset,remember,draw,preview}){
    const editor=get('illustrate'), list=get('annotations'), prompt=get('prompt-text'), key=get('reader-key');
    const slider=get('reader-slider');
    const switches={grid:'grid-lines',forces:'forces',vectors:'vectors',trails:'trails'};
    const options=()=>Object.fromEntries(Object.entries(switches).map(([k,id])=>[k,get(id).checked]));
    const current=()=>state().figure??={caption:'',control:'none',notes:[],...options()};
    const reading=()=>root.classList.contains('reading');
    let handle=null;
    function commit(){remember();draw()}
    for(const id of Object.values(switches))get(id).onchange=()=>{Object.assign(current(),options());commit()};
    prompt.oninput=()=>{current().caption=prompt.value;get('reader-prompt').textContent=prompt.value};
    prompt.onchange=commit;

    get('preview-figure').onclick=()=>preview(true);
    get('leave-preview').onclick=()=>preview(false);
    for(const button of [get('new-arrow'),get('new-label'),...get('shapes').children])button.onclick=()=>{
        const arrow=button.id==='new-arrow',kind=button.dataset.kind;
        const notes=current().notes;if(notes.length>=12)return;
        const x=arrow||kind?5:notes.length<6?1:5,y=arrow||kind?4+notes.length%3:7-notes.length%6;
        notes.push({x,y,u:x+(kind?2:3),v:y-1,arrow,...(kind?{kind}:{}),text:arrow||kind?'':t('Label','标注'),color:'#ce582e'});
        panel();commit();list.lastChild.firstChild.select();
    };
    function renderNotes(notes){
        list.replaceChildren();get('new-label').disabled=get('new-arrow').disabled=notes.length>=12;
        for(const button of get('shapes').children)button.disabled=notes.length>=12;
        notes.forEach((n,i)=>{
            const row=document.createElement('div'), text=document.createElement('input'), color=document.createElement('input'), remove=document.createElement('button');
            text.maxLength=40;text.value=n.text;text.placeholder=n.arrow?t('Arrow','箭头'):t('Label','标注');
            text.setAttribute('aria-label',text.placeholder+' '+(i+1));
            color.type='color';color.value=n.color;color.setAttribute('aria-label',t('Color ','颜色 ')+(i+1));
            text.oninput=()=>{n.text=text.value;draw()};color.oninput=()=>{n.color=color.value;draw()};
            color.onchange=text.onchange=commit;
            remove.textContent='×';remove.setAttribute('aria-label',t('Remove annotation ','删除标注 ')+(i+1));
            const refresh=()=>{panel();commit()};
            remove.onclick=()=>{moveLayer(current(),i,null);refresh()};
            const tools=document.createElement('div');tools.className='layer-tools';
            const action=(label,fn,disabled=false)=>{
                const btn=document.createElement('button');btn.textContent=label;btn.disabled=disabled;
                btn.onclick=()=>{fn();refresh()};tools.append(btn);
            };
            action(n.hidden?t('Show','显示'):t('Hide','隐藏'),()=>n.hidden=!n.hidden);
            action(n.locked?t('Unlock','解锁'):t('Lock','锁定'),()=>n.locked=!n.locked);
            action(t('To front','置顶'),()=>moveLayer(current(),i,notes.length-1),i===notes.length-1||n.locked);
            if(n.arrow||n.kind)action(n.dash?t('Solid','实线'):t('Dash','虚线'),()=>n.dash=!n.dash,n.locked);
            const follow=document.createElement('select');follow.setAttribute('aria-label',t('Follow ','跟随 ')+(i+1));
            follow.add(new Option(t('Stationary','不跟随'),''));
            state().balls.forEach((_,j)=>follow.add(new Option(t('Follow ','跟随 ')+String.fromCharCode(65+j),j)));
            follow.value=n.follow??'';follow.onchange=()=>{if(follow.value==='')delete n.follow;else n.follow=Number(follow.value);refresh()};
            if(state().balls.length)tools.append(follow);
            text.disabled=color.disabled=remove.disabled=follow.disabled=!!n.locked;
            row.append(text,color,remove,tools);list.append(row);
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
            if(!n.arrow||n.hidden)return;
            const angle=Math.atan2(n.v-n.y,n.u-n.x)*180/Math.PI;
            const length=Math.hypot(n.v-n.y,n.u-n.x);
            const turn={get angle(){return angle},set angle(deg){
                const rad=deg*Math.PI/180,dx=Math.cos(rad),dy=Math.sin(rad);
                const r=Math.min(length,dx===0?Infinity:(dx>0?10-n.x:-n.x)/dx,dy===0?Infinity:(dy>0?8-n.y:-n.y)/dy);
                n.u=Math.max(0,Math.min(10,n.x+r*dx));n.v=Math.max(0,Math.min(8,n.y+r*dy));
            }};
            fields.set(`arrow:${i}`,[t('Arrow ','箭头 ')+(i+1)+' (°)',turn,'angle',-180,180]);
        });
        const chosen=controls(f).filter(id=>fields.has(id));
        const more=get('more-keys');more.replaceChildren();
        function configure(select,i){
            select.replaceChildren(new Option(t('No slider','无滑块'),'none'));
            for(const [id,[label]] of fields)if(!chosen.includes(id)||chosen[i]===id)select.add(new Option(label,id));
            select.value=chosen[i]??'none';
            select.onchange=()=>{chosen[i]=select.value;setControls(current(),chosen);panel();commit()};
        }
        configure(key,0);
        for(let i=1;i<chosen.length;i++){
            const select=document.createElement('select');select.setAttribute('aria-label',t('Slider ','滑块 ')+(i+1));
            configure(select,i);more.append(select);
        }
        get('add-key').disabled=chosen.length>=4||chosen.length>=fields.size;
        get('add-key').onclick=()=>{
            setControls(current(),[...chosen,[...fields.keys()].find(k=>!chosen.includes(k))]);panel();commit();
            (more.lastElementChild??key).focus();
        };
        slider.replaceChildren();slider.hidden=!reading()||!chosen.length;
        if(slider.hidden)return;
        for(const id of chosen){
            const [label,obj,k,min,max]=fields.get(id);
            const wrap=document.createElement('label'),range=document.createElement('input'),output=document.createElement('output');
            Object.assign(range,{type:'range',min,max,step:.01,value:obj[k]??0});output.value=range.value;
            range.oninput=()=>{obj[k]=range.valueAsNumber;output.value=range.value;if(id.startsWith('arrow:'))draw();else reset()};
            wrap.append(label,range,output);slider.append(wrap);
        }
    }
    let origins=[],offsets=[];
    function origin(bodies){origins=bodies.map(b=>[b.x,b.y])}
    function paint(ctx,bodies){
        offsets=bodies.map((b,i)=>[b.x-origins[i][0],b.y-origins[i][1]]);
        ctx.save();ctx.lineWidth=6;ctx.textAlign='left';ctx.font='600 34px system-ui';
        for(const n of state().figure?.notes??[]){
            if(n.hidden)continue;
            const [dx,dy]=offsets[n.follow]??[0,0];
            const x=(n.x+dx)*100,y=800-(n.y+dy)*100,u=(n.u+dx)*100,v=800-(n.v+dy)*100;
            ctx.fillStyle=ctx.strokeStyle=n.color;
            if(n.arrow||n.kind){
                ctx.setLineDash(n.dash?[18,12]:[]);ctx.beginPath();
                switch(n.kind){
                    case 'circle':case 'arc':{
                        const a=Math.atan2(v-y,u-x);
                        ctx.arc(x,y,Math.hypot(u-x,v-y),a,a+(n.kind==='arc'?Math.PI:2*Math.PI));break;
                    }
                    case 'box':ctx.rect(x,y,u-x,v-y);break;
                    case 'triangle':ctx.moveTo(x,y);ctx.lineTo(u,y);ctx.lineTo(u,v);ctx.closePath();break;
                    default:ctx.moveTo(x,y);ctx.lineTo(u,v);
                }
                ctx.stroke();ctx.setLineDash([]);
                if(n.arrow){
                    ctx.save();ctx.translate(u,v);ctx.rotate(Math.atan2(v-y,u-x));ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-24,11);ctx.lineTo(-24,-11);ctx.fill();ctx.restore();
                }
            }
            ctx.fillText(n.text,Math.min(x,990-Math.min(950,ctx.measureText(n.text).width)),Math.max(36,y-14),950);
            if(!reading()&&editor.open&&!n.locked)for(const [a,b] of n.arrow||n.kind?[[x,y],[u,v]]:[[x,y]]){ctx.beginPath();ctx.arc(a,b,12,0,2*Math.PI);ctx.fill()}
        }
        ctx.restore();
    }
    editor.ontoggle=draw;
    function start(x,y){
        if(reading()||!editor.open)return false;
        for(const n of [...(state().figure?.notes??[])].reverse())for(const [a,b] of n.arrow||n.kind?[['u','v'],['x','y']]:[['x','y']]){
            if(n.hidden||n.locked)continue;
            const [dx,dy]=offsets[n.follow]??[0,0];
            if(Math.hypot(n[a]+dx-x,n[b]+dy-y)<.42){handle={n,a,b};return true}
        }
        return false;
    }
    function move(x,y){if(!handle)return false;const {n,a,b}=handle;
        const [dx,dy]=offsets[n.follow]??[0,0];
        n[a]=Math.max(0,Math.min(10,x-dx));n[b]=Math.max(0,Math.min(8,y-dy));draw();return true}
    return {origin,panel,paint,start,move,reading,end(){handle=null}};
}
