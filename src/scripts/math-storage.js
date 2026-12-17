import { validTrail } from './math-locus.js';
import { rowLimit } from './math-editing.js';
import { rowOptions } from '../lib/math-row-options.js';
import { experiments } from '../lib/math-experiments.js';
import { setupProjects } from './math-projects.js';
import { names } from '../lib/math-objects.js';
const key = 'antemundane:math-lab:1';
const finite = n => Number.isFinite(n) && Math.abs(n)<=1e15;
const range = pair => Array.isArray(pair) && pair.length===2 && pair.every(finite) && pair[0]<pair[1];
function viewOf(mode,view) {
    if (!view) return null;
    if (!mode) return range(view.x) && range(view.y) ? {x:view.x,y:view.y} : null;
    const camera = {};
    for (const name of ['eye','center','up']) {
        const {x,y,z} = view[name] ?? {};
        if (![x,y,z].every(finite)) return null;
        camera[name] = {x,y,z};
    }
    return camera;
}

function decode(text) {
    if (!text || text.length>262144) throw Error('size');
    const state = JSON.parse(text);
    const {version,mode,drafts,analysis,special,point,from,to} = state;
    if (version!==1 || ![0,1].includes(mode) || !Array.isArray(drafts) || drafts.length!==2 ||
        !['off','tangent','derivative','integral'].includes(analysis) || typeof special!=='boolean' ||
        ![point,from,to].every(n=>typeof n==='string' && Number.isFinite(+n))) throw Error('state');
    state.drafts = drafts.map(({rows,a,b,r},i)=>{
        if (![a,b].every(v=>typeof v==='string' && /^-?\d(\.\d)?$/.test(v) && Math.abs(+v)<=5) ||
            !['2','5','10','20'].includes(r) || !Array.isArray(rows) || !rows.length || rows.length>rowLimit) throw Error('draft');
        return {a,b,r,guide:'',rows:rows.map(({text,color,visible,kind='function',...options})=>{
            if (typeof kind!=='string' || !Object.hasOwn(names[i],kind)) throw Error('kind');
            if (typeof text!=='string' || text.length>160 || /[\r\n]/.test(text) || typeof color!=='string' ||
                !/^#[a-f0-9]{6}$/i.test(color) || typeof visible!=='boolean') throw Error('row');
            const row={text,color,visible,kind,...rowOptions(options)};
            if (!i && validTrail(options.trail)) row.trail=options.trail;
            return row;
        })};
    });
    if (!mode || !Number.isFinite(state.world) || state.world<.01 || state.world>1000) delete state.world;
    state.view = viewOf(mode,state.view);
    return state;
}

export function setupStorage(lab,t,current,apply,thumbnail) {
    const $ = id => lab.querySelector('#'+id);
    const receipt = $('receipt'), url = $('share-url'), studio = $('studio');
    const blankStudio=studio.snapshot();
    const blankDrafts=structuredClone(current().drafts);
    function activeTopic() {
        const state=studio.snapshot();
        const fields={polar:['r','from','to'],parametric:['x','y','paramFrom','paramTo'],matrix:['a','b','c','d','vx','vy']};
        const keys=fields[state.mode] ?? Object.keys(experiments[state.mode]);
        const topic={...blankStudio};
        for (const field of ['mode','step','trace',...keys]) topic[field]=state[field];
        return topic;
    }
    function snapshot(project=false) {
        const {mode,drafts,tool,calculus,surfaces,world} = current();
        const experiment = ['matrix','experiments'].includes(tool);
        const selected=drafts.map((draft,i)=>project && (experiment || i!==mode)?blankDrafts[i]:draft);
        const layout = $('save').disabled ? null : $('chart')._fullLayout;
        const view = mode ? layout?.scene?.camera : {x:layout?.xaxis?.range,y:layout?.yaxis?.range};
        if (project && experiment) return JSON.stringify({version:1,mode:0,tool,drafts:selected,view:null,
            analysis:'off',special:false,point:'0',from:'0',to:'1',studio:activeTopic()});
        return JSON.stringify({version:1,mode,tool,world:mode?world:undefined,grid:$('grid').checked,axes:$('axes').checked,drafts:selected.map(({rows,a,b,r})=>({rows,a,b,r})),view:viewOf(mode,view),
            calculus:project && mode ? undefined : calculus, surfaces:project && !mode ? undefined : surfaces,
            analysis:$('analysis').value,special:$('special').checked,point:$('point').value,
            from:$('from').value,to:$('to').value,studio:project?blankStudio:studio.snapshot()});
    }
    function restore(read) {
        url.hidden = true;
        try {
            const state = decode(read());
            if (!studio.restore(state.studio)) throw Error('studio');
            for (const id of ['analysis','from','to']) $(id).value = state[id];
            $('special').checked = state.special;
            for (const key of ['grid','axes']) $(key).checked=state[key]!==false;
            apply(state);
            receipt.textContent = document.documentElement.classList.contains('lab-embed') ? '' : t('Experiment restored.','已恢复实验。');
            return true;
        } catch {
            receipt.textContent = t('Missing or invalid experiment.','找不到实验或数据无效。');
            return false;
        }
    }
    $('store').onclick = () => {
        url.hidden = true;
        try {
            const text=snapshot();
            decode(text);
            localStorage.setItem(key,text);
            receipt.textContent = t('Saved in this browser. Saving again replaces it.','已保存在此浏览器，再次保存将覆盖此记录。');
        } catch { receipt.textContent = t('Cannot save locally. Try copying a link.','无法本地保存，请尝试复制链接。'); }
    };
    $('recall').onclick = () => restore(()=>localStorage.getItem(key));
    const params=new URLSearchParams(location.search);
    setupProjects({t,snapshot:()=>snapshot(true),restore:async text=>{
        const data=JSON.parse(text);
        if (data?.version!==2) return restore(()=>text);
        const {mount}=await import('./desmos-2d.js');
        return mount(document.getElementById('desmos-panel'),import.meta.env.PUBLIC_DESMOS_API_KEY,data);
    },thumbnail});
    if (params.has('project') || params.has('shared')) return;
    function openLink() {
        if (location.hash.startsWith('#lab=')) restore(()=>decodeURIComponent(location.hash.slice(5)));
    }
    window.addEventListener('hashchange',openLink);
    if (document.readyState==='complete') openLink();
    else window.addEventListener('load',openLink,{once:true});
}
