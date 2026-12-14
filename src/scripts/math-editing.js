// Match the vector resolver's bounded evaluation budget. Allocate editors only on demand.
export const rowLimit = 64;

export function editHistory() {
    const previous=[], next=[];
    let current, group, time;
    return {
        clear() { previous.length=next.length=0; current=group=undefined; },
        record(rows,key,now=Date.now()) {
            const value=JSON.stringify(rows);
            if (current===value) return;
            if (current && (!key || key!==group || now-time>750)) {
                previous.push(current);
                if (previous.length>60) previous.shift();
            }
            next.length=0;
            current=value; group=key; time=now;
        },
        get undo() { return !!previous.length; },
        get redo() { return !!next.length; },
        step(forward) {
            const [from,to]=forward?[next,previous]:[previous,next];
            if (!from.length) return;
            group=undefined;
            to.push(current);
            current=from.pop();
            return JSON.parse(current);
        }
    };
}

export function setupEditing(lab,t,restore) {
    const histories=[editHistory(),editHistory()];
    const undo=lab.querySelector('#undo-edit'), redo=lab.querySelector('#redo-edit');
    const folders=lab.querySelector('#folders'), count=lab.querySelector('#row-count');
    let active, signature, collapsed=new Set();
    function step(forward) {
        const rows=active.step(forward);
        if (rows) { collapsed.clear(); signature=null; restore(rows); }
    }
    undo.onclick=()=>step(false);
    redo.onclick=()=>step(true);
    document.addEventListener('keydown',event=>{
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing || lab.classList.contains('experiment')) return;
        if (event.target!==document.body && !lab.contains(event.target)) return;
        if (event.target.closest('dialog,#file-menu,#graph-settings,textarea,#project-name,.row-options input')) return;
        const key=event.key.toLowerCase();
        if (key!=='z' && key!=='y') return;
        event.preventDefault(); event.stopPropagation();
        step(key==='y' || event.shiftKey);
    },true);
    return {
        clear() { histories.forEach(h=>h.clear()); signature=null; collapsed.clear(); },
        refresh(mode,list,views,key) {
            if (active!==histories[mode]) { active=histories[mode]; collapsed.clear(); signature=null; }
            active.record(list,key);
            undo.disabled=!active.undo; redo.disabled=!active.redo;
            count.textContent=list.length+' / '+rowLimit;
            const names=list.map(row=>row.folder?.trim() || '');
            const id=JSON.stringify(names);
            function fold() {
                names.forEach((name,i)=>{ views[i].el.hidden=collapsed.has(name); });
            }
            if (signature!==id) {
                signature=id;
                folders.replaceChildren();
                for (const name of collapsed) if (!names.includes(name)) collapsed.delete(name);
                for (const name of new Set(names.filter(Boolean))) {
                    const button=document.createElement('button');
                    function label() {
                        const open=!collapsed.has(name);
                        button.setAttribute('aria-expanded',String(open));
                        button.textContent=(open?'▾ ':'▸ ')+name+' · '+names.filter(n=>n===name).length;
                        button.title=t('Toggle folder','展开或收起分组');
                    }
                    button.onclick=()=>{
                        if (collapsed.has(name)) collapsed.delete(name);
                        else collapsed.add(name);
                        label(); fold();
                    };
                    label(); folders.append(button);
                }
            }
            fold();
        }
    };
}
