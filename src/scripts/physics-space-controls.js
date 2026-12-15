import {csv,dt,linkLimits,linkTypes,maxLinks,measure,preset} from '../lib/physics-space.js';

export function controls({stage,sliders,t,el,button,state,draw,reset,restore,refresh}) {
    const tag=(node,key)=>{ node.dataset.ps=key; return node; };
    const label=(b,i)=>`${i+1} · ${b.name || t('Particle','粒子')}`;
    function options(select,selected) {
        select.replaceChildren();
        state().balls.forEach((p,i)=>{ el(select,'option',label(p,i)).value=i; });
        select.selectedIndex=selected;
    }
    const sync=[];
    function toggle(parent,key,text,target=state,change=draw) {
        const wrap=el(parent,'label','','ps-check');
        const input=tag(el(wrap,'input'),key);
        input.type='checkbox'; wrap.append(text);
        input.onchange=()=>{ target()[key]=input.checked; change(); };
        sync.push(()=>{ input.checked=target()[key]; });
        return input;
    }
    const row=el(stage,'div','','ps-row');
    const auto=toggle(row,'auto',t('Auto fit','自动缩放'));
    toggle(row,'forces',t('Net force','合力'));
    toggle(row,'vectors',t('E/B vectors','电场 / 磁场箭头'));
    const zoomLabel=el(sliders,'label',t('Zoom ','缩放 '));
    const value=el(zoomLabel,'span'), zoom=tag(el(zoomLabel,'input'),'zoom');
    Object.assign(zoom,{type:'range',min:0.1,max:5,step:0.1});
    function updateZoom() { zoom.value=state().zoom; value.textContent=zoom.value+'×'; }
    sync.push(updateZoom);
    zoom.oninput=()=>{
        state().zoom=zoom.valueAsNumber;
        state().auto=auto.checked=false;
        updateZoom(); draw();
    };
    el(stage,'small',t('Drag to rotate · xy grid · Zoom locks scale to the initial scene. Pink: next-step mean force; blue: E; purple: B. Arrows show direction, not linear scale.', '拖动旋转 · xy 网格 · 手动缩放以初始场景为基准。粉：下一步平均合力；蓝：电场；紫：磁场。箭长非线性。'));
    const tools=el(stage,'div','','ps-row');
    const select=(parent,key,title)=>{
        const node=tag(el(parent,'select'),key);
        node.setAttribute('aria-label',title); return node;
    };
    const a=select(tools,'measure-a',t('Measure A','测量 A')), b=select(tools,'measure-b',t('Measure B','测量 B'));
    const readout=el(stage,'div','','ps-measure');
    let samples=[], current;
    function sample(balls,ticks) {
        const row=[ticks*dt,...measure(balls,a.selectedIndex,b.selectedIndex)];
        if (samples.at(-1)?.[0]===row[0]) return;
        samples.push(row);
        if (samples.length>1200) samples.shift();
    }
    function clear() { samples=[]; }
    a.onchange=b.onchange=()=>{ clear(); draw(); };
    tag(button(tools,t('Export CSV','导出 CSV'),()=>{
        draw();
        const series=samples.at(-1)?.[0]===current[0]?samples:[...samples,current];
        const blob=new Blob([csv(series,a.selectedIndex,b.selectedIndex)],{type:'text/csv;charset=utf-8'});
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob); link.download='space.csv'; link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }),'csv');
    el(stage,'small',t('Distance between centers · A/B speeds · CSV: latest 1,200 samples at 20 Hz plus current reading. Changing the pair starts a new series.', '球心间距 · A/B 速率 · CSV：最近 1200 个采样点（20 Hz）及当前读数。切换测量对象重新记录。'));
    function report(balls,ticks) {
        current=[ticks*dt,...measure(balls,a.selectedIndex,b.selectedIndex)];
        const [d,u,v]=current.slice(1).map(n=>n.toFixed(3));
        readout.textContent=`${t('Distance','距离')} ${d} m · A ${u} m/s · B ${v} m/s`;
        if (!samples.length) sample(balls,ticks);
    }
    function update(fresh=false) {
        const count=state().balls.length;
        options(a,fresh?0:Math.max(0,Math.min(a.selectedIndex,count-1)));
        options(b,fresh?Math.min(1,count-1):Math.max(0,Math.min(b.selectedIndex,count-1)));
        sync.forEach(fn=>fn());
    }
    function editor(panel,particle,group,status) {
        const presets=el(panel,'div','','ps-row ps-presets');
        panel.prepend(presets);
        for (const [id,text] of [['orbit',t('Load binary orbit','载入双星轨道')],['pendulum',t('Spatial pendulum','空间摆')],['spring',t('Spring','弹簧')],['collision',t('Sphere collision','球体碰撞')],['three-body',t('Three-body','三体')],['charged',t('Charged · E/B','带电粒子 · 电磁场')]]) {
            button(presets,text,()=>restore(preset(id))).dataset.preset=id;
        }
        const name=tag(el(el(panel,'label',t('Particle name','粒子名称')),'input'),'name');
        name.maxLength=32;
        name.onchange=()=>{ particle().name=name.value.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,32); refresh(); draw(); };
        sync.push(()=>{ name.value=particle().name; });
        const flags=el(panel,'div','','ps-row');
        toggle(flags,'fixed',t('Pin particle','固定粒子'),particle,reset);
        toggle(flags,'collisions',t('Sphere collisions','球体碰撞'),state,reset);
        group(t('Radius (m) · Charge (C) · Restitution','半径 (m) · 电荷 (C) · 恢复系数'),['radius','charge','restitution']);
        el(panel,'small',t('G: mutual gravity (m³/kg/s²); 0 turns it off. Softening 0.2 m. Pins ignore initial velocity.', 'G：相互引力常数 (m³/kg/s²)，0 为关闭。软化长度 0.2 m。固定时忽略初速度。'));
        group(t('Uniform electric field (N/C)','匀强电场 (N/C)'),['Ex','Ey','Ez']);
        group(t('Uniform magnetic field (T)','匀强磁场 (T)'),['Bx','By','Bz']);
        el(panel,'strong',t('Constraints','约束'));
        const pair=el(panel,'div','','ps-row');
        const from=select(pair,'link-a',t('Endpoint A','端点 A')),to=select(pair,'link-b',t('Endpoint B','端点 B'));
        const type=select(pair,'link-type',t('Constraint','约束类型'));
        const names={spring:t('Spring','弹簧'),rope:t('Rope','绳索'),rod:t('Rod','刚杆')};
        linkTypes.forEach(key=>{ el(type,'option',names[key]).value=key; });
        function numeric(key,text,initial) {
            const input=tag(el(el(pair,'label',text),'input'),'link-'+key);
            const [min,max]=linkLimits[key];
            Object.assign(input,{type:'number',min,max,step:'any',required:true,value:initial});
            return input;
        }
        const length=numeric('length',t('Length (m)','长度 (m)'),2), k=numeric('k','k (N/m)',20);
        type.onchange=()=>{ k.disabled=type.value!=='spring'; };
        const message=el(panel,'small'); message.setAttribute('role','status');
        const list=el(panel,'div','','ps-links');
        const add=tag(button(pair,t('Add link','添加约束'),()=>{
            const c=state(), a=from.selectedIndex,b=to.selectedIndex;
            if (a===b || c.links.some(l=>l.a===a&&l.b===b || l.a===b&&l.b===a)) {
                message.textContent=t('Choose two different, unlinked particles.','请选择两个尚未连接的不同粒子。'); return;
            }
            if (!length.reportValidity() || !k.reportValidity()) return;
            c.links.push({type:type.value,a,b,length:length.valueAsNumber,k:k.disabled?20:k.valueAsNumber});
            refresh(); reset();
        }),'link-add');
        sync.push(()=>{
            const c=state(); message.textContent='';
            options(from,Math.max(0,Math.min(c.balls.length-1,from.selectedIndex)));
            options(to,Math.min(c.balls.length-1,to.selectedIndex<0?1:to.selectedIndex));
            add.disabled=c.balls.length<2 || c.links.length>=maxLinks;
            list.replaceChildren();
            c.links.forEach((l,i)=>{
                const row=el(list,'div',`${l.a+1} ↔ ${l.b+1} · ${names[l.type]} ${l.length} m${l.type==='spring'?` · ${l.k} N/m`:''}`,'ps-row');
                tag(button(row,t('Remove link','移除约束'),()=>{ c.links.splice(i,1); refresh(); reset(); }),'link-remove');
            });
        });
        panel.append(status);
    }
    return {editor,update,clear,sample,report};
}
