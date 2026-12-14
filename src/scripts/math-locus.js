// Trails belong to source rows: reorder, undo and project restore keep them together.
export const trailLimit=512;
export const validTrail=value=>Array.isArray(value) && value.length>0 && value.length<=trailLimit &&
    value.every(p=>p===null || (Array.isArray(p) && p.length===2 && p.every(n=>Number.isFinite(n) && Math.abs(n)<=1e12)));

export function recordPoint(row,point,gap=false){
    if(!point || ![point.x,point.y].every(n=>Number.isFinite(n) && Math.abs(n)<=1e12)) return false;
    const path=row.trail??=[];
    const pair=[point.x,point.y].map(n=>+n.toPrecision(9));
    if(path.at(-1)?.every((n,i)=>n===pair[i])) return true;
    if(path.length && gap) path.push(null);
    path.push(pair);
    if(path.length>trailLimit) path.splice(0,path.length-trailLimit);
    return true;
}

export function trailSeries(rows){
    return rows.flatMap((row,i)=>row.visible && row.trail ? [{
        type:'scatter',mode:'lines+markers',hoverinfo:'skip',connectgaps:false,
        x:row.trail.map(p=>p?.[0]??null),y:row.trail.map(p=>p?.[1]??null),
        line:{width:2,color:row.color},marker:{size:3,color:row.color},opacity:.65,name:`#${i+1} · locus`
    }]:[]);
}

export function setupLocus({lab,current,t},update){
    const panel=lab.querySelector('#locus-panel');
    const toggle=lab.querySelector('#locus-toggle');
    const picker=panel.querySelector('select');
    const start=panel.querySelector('#locus-record');
    const clear=panel.querySelector('#locus-clear');
    const info=panel.querySelector('small');
    let active, selected, gap=false;
    function close(){ panel.hidden=true;toggle.setAttribute('aria-expanded','false'); }
    toggle.onclick=()=>{
        if(!panel.hidden) return close();
        panel.hidden=false;toggle.setAttribute('aria-expanded','true');
    };
    lab.addEventListener('pointerdown',e=>{if(!panel.contains(e.target) && e.target!==toggle) close()},true);
    panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();toggle.focus()}};
    function refresh(){
        const {rows,resolved,surface}=current();
        const available=i=>resolved[i]?.point && resolved[i].visible && !resolved[i].error;
        const options=rows.flatMap((row,i)=>available(i)||row.trail ? [[i,resolved[i]?.name || '#'+(i+1)]]:[]);
        toggle.hidden=surface || !options.length;
        if(toggle.hidden){close();active=selected=null;return}
        if(!rows.includes(active)) active=null;
        if(!options.some(([i])=>rows[i]===selected)) selected=rows[options[0][0]];
        const signature=JSON.stringify(options);
        if(picker.dataset.options!==signature){
            picker.dataset.options=signature;
            picker.replaceChildren(...options.map(([i,name])=>new Option(name,i)));
        }
        const index=rows.indexOf(selected);
        picker.value=String(index);
        if(active){
            const i=rows.indexOf(active);
            gap=!recordPoint(active,available(i)?resolved[i].point:null,gap);
        }
        picker.disabled=!!active;
        // Reserve room for the remaining expressions under the 256 KiB snapshot ceiling.
        const full=rows.filter(row=>row.trail).length>=6 && !selected.trail;
        start.disabled=!active && (!available(index) || full);
        start.textContent=active?t('Pause','暂停'):t('Record','记录');
        toggle.setAttribute('aria-pressed',String(!!active));
        toggle.textContent=(active?'● ':'')+t('Trail','轨迹');
        clear.disabled=!selected.trail;
        info.textContent=full?t('Clear a trail first (max 6).','最多 6 条轨迹，请先清除一条。'):active?t('Move a point or play a slider.','移动点或播放参数滑块。'):t('Keeps the last 512 samples per point.','每个点保留最近 512 个采样位置。');
    }
    picker.onchange=()=>{selected=current().rows[+picker.value];refresh()};
    start.onclick=()=>{active=active?null:selected;gap=true;update()};
    clear.onclick=()=>{active=null;delete selected.trail;update()};
    return refresh;
}
