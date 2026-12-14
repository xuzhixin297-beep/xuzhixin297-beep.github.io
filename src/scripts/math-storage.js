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
    if (!text || text.length>16000) throw Error('size');
    const state = JSON.parse(text);
    const {version,mode,drafts,analysis,special,point,from,to} = state;
    if (version!==1 || ![0,1].includes(mode) || !Array.isArray(drafts) || drafts.length!==2 ||
        !['off','tangent','derivative','integral'].includes(analysis) || typeof special!=='boolean' ||
        ![point,from,to].every(n=>typeof n==='string' && Number.isFinite(+n))) throw Error('state');
    state.drafts = drafts.map(({rows,a,b,r},i)=>{
        if (![a,b].every(v=>typeof v==='string' && /^-?\d(\.\d)?$/.test(v) && Math.abs(+v)<=5) ||
            !['2','5','10','20'].includes(r) || !Array.isArray(rows) || !rows.length || rows.length>8) throw Error('draft');
        return {a,b,r,guide:'',rows:rows.map(({text,color,visible,kind='function'})=>{
            if (typeof kind!=='string' || !Object.hasOwn(names[i],kind)) throw Error('kind');
            if (typeof text!=='string' || text.length>160 || /[\r\n]/.test(text) || typeof color!=='string' ||
                !/^#[a-f0-9]{6}$/i.test(color) || typeof visible!=='boolean') throw Error('row');
            return {text,color,visible,kind};
        })};
    });
    state.view = viewOf(mode,state.view);
    return state;
}

export function setupStorage(lab,t,current,apply) {
    const $ = id => lab.querySelector('#'+id);
    const receipt = $('receipt'), url = $('share-url'), studio = $('studio');
    function snapshot() {
        const {mode,drafts} = current();
        const layout = $('save').disabled ? null : $('chart')._fullLayout;
        const view = mode ? layout?.scene?.camera : {x:layout?.xaxis?.range,y:layout?.yaxis?.range};
        return JSON.stringify({version:1,mode,drafts:drafts.map(({rows,a,b,r})=>({rows,a,b,r})),view:viewOf(mode,view),
            analysis:$('analysis').value,special:$('special').checked,point:$('point').value,
            from:$('from').value,to:$('to').value,studio:studio.snapshot()});
    }
    function restore(read) {
        url.hidden = true;
        try {
            const state = decode(read());
            if (!studio.restore(state.studio)) throw Error('studio');
            for (const id of ['analysis','from','to']) $(id).value = state[id];
            $('special').checked = state.special;
            apply(state);
            receipt.textContent = document.documentElement.classList.contains('lab-embed') ? '' : t('Experiment restored.','已恢复实验。');
        } catch {
            receipt.textContent = t('Missing or invalid experiment.','找不到实验或数据无效。');
        }
    }
    $('store').onclick = () => {
        url.hidden = true;
        try {
            localStorage.setItem(key,snapshot());
            receipt.textContent = t('Saved in this browser. Saving again replaces it.','已保存在此浏览器，再次保存将覆盖此记录。');
        } catch { receipt.textContent = t('Cannot save locally. Try copying a link.','无法本地保存，请尝试复制链接。'); }
    };
    $('recall').onclick = () => restore(()=>localStorage.getItem(key));
    $('share').onclick = async () => {
        const link = location.origin+location.pathname+'#lab='+encodeURIComponent(snapshot());
        url.value = link;
        try {
            await navigator.clipboard.writeText(link);
            url.hidden = true;
            receipt.textContent = t('Copied both modes and the studio. Paste the link as its own paragraph in an article or forum post to embed the graph.','已复制二维、三维及主题实验。把链接单独粘贴为文章或论坛帖子中的一段，即可嵌入图形。');
        } catch {
            url.hidden = false;
            url.select();
            receipt.textContent = t('Copy the selected link manually.','请手动复制选中的链接。');
        }
    };
    function openLink() {
        if (location.hash.startsWith('#lab=')) restore(()=>decodeURIComponent(location.hash.slice(5)));
    }
    window.addEventListener('hashchange',openLink);
    if (document.readyState==='complete') openLink();
    else window.addEventListener('load',openLink,{once:true});
}
