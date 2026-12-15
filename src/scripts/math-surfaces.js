import '../styles/math-surfaces.css';
import { models, parametricSurface, sectionAt, sectionTraces, surfaceState } from '../lib/math-surfaces.js';

export function setupSurfaces({lab,t,current,update}) {
    const panel = lab.querySelector('#surface-lab');
    panel.insertAdjacentHTML('beforeend',`<div class="surface-tools">
        <label for="surface-model">${t('Surface','曲面')}</label>
        <select id="surface-model">
            <option value="rows">${t('From expressions','使用表达式')}</option>
            <option value="torus">${t('Torus','环面')}</option>
            <option value="sphere">${t('Sphere','球面')}</option>
            <option value="mobius">${t('Möbius strip','莫比乌斯带')}</option>
            <option value="helicoid">${t('Helicoid','螺旋面')}</option>
        </select>
        <small id="surface-formula" hidden></small>
        <label><input type="checkbox" id="surface-slice">${t('Horizontal slice','水平切片')}</label>
        <div id="surface-controls" hidden>
            <label for="surface-z">z =</label>
            <input type="range" id="surface-height" aria-label="${t('Slice height','切片高度')}" step="any">
            <input type="number" id="surface-z" step="any" min="-1000000" max="1000000" required>
            <svg id="surface-section" viewBox="0 0 240 240" role="img" aria-label="${t('Section in the xy plane','截面在 xy 平面的投影')}">
                <path d="M12 120H228 M120 12V228 M12 12H228V228H12Z" stroke="currentColor" opacity=".35" fill="none"/>
                <text x="230" y="115">x</text><text x="126" y="11">y</text>
                <text x="115" y="135" text-anchor="end">0</text>
                <text x="225" y="135" text-anchor="end" id="surface-scale"></text>
                <path id="surface-path" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
            </svg>
            <small id="surface-status" role="status"></small>
        </div>
    </div>`);
    const get = name=>panel.querySelector('#surface-'+name);
    const model=get('model'), slice=get('slice'), slider=get('height'), number=get('z');
    let state, preset;
    function sync() {
        model.value = state.model;
        slice.checked = state.slice;
        get('controls').hidden = !state.slice;
        const formula = get('formula');
        formula.hidden = state.model==='rows';
        formula.textContent = formula.hidden ? '' : `u, v ∈ [−π, π] · ${models[state.model]} · `+
            t('Function graphs are hidden in preset mode.','预设模式暂时隐藏函数图像。');
        number.value = state.height;
        slider.min = Math.min(-1,state.height); slider.max = Math.max(1,state.height);
        slider.value = state.height;
    }
    function restore(value) {
        state = surfaceState(value);
        sync();
        get('section').toggleAttribute('hidden',true);
        get('status').textContent = '';
    }
    restore();
    model.addEventListener('change',()=>{
        state.model = model.value; state.height = 0; sync(); update();
    });
    slice.addEventListener('change',()=>{ state.slice = slice.checked; sync(); update(); });
    slider.addEventListener('input',()=>{
        state.height = +slider.valueAsNumber.toPrecision(6);
        number.value = state.height; update();
    });
    number.addEventListener('input',()=>{
        if (!number.validity.valid) return;
        state.height = number.valueAsNumber; update();
    });
    number.addEventListener('blur',()=>{ number.value = state.height; });

    function render({radius,segments,points,coincident,low,high,height}) {
        slider.min = Math.max(-1e6,Math.min(low,0,height));
        slider.max = Math.min(1e6,Math.max(high,0,height));
        if (slider.min===slider.max) { slider.min = -1; slider.max = 1; }
        slider.value = height;
        const xy = ([x,y])=>`${(120+108*x/radius).toFixed(2)} ${(120-108*y/radius).toFixed(2)}`;
        get('path').setAttribute('d',segments.map(([a,b])=>`M${xy(a)}L${xy(b)}`).join('')+
            points.map(p=>`M${xy(p)}h.1`).join(''));
        get('scale').textContent = +radius.toPrecision(4);
        get('status').textContent = coincident ? t('Part of the surface lies in this plane.','部分曲面与切平面重合。') :
            segments.length || points.length ? t('Approximate xy section','xy 截面近似图') :
            t('No intersection sampled. Try another height.','未采到交点，请调整高度。');
    }
    function traces(series) {
        if (!current().surface) return [];
        const extras = [];
        let surfaces;
        if (state.model!=='rows') {
            for (let i=series.length-1;i>=0;i--) if (series[i].kind==='function') series.splice(i,1);
            if (preset?.model!==state.model) preset = {model:state.model,trace:parametricSurface(state.model)};
            extras.push({...preset.trace,name:model.selectedOptions[0].textContent});
            surfaces = [preset.trace];
        } else {
            surfaces = series.map(s=>s.kind==='function' ? s.points : s.trace)
                .filter(s=>Array.isArray(s?.z?.[0]) || s?.type==='isosurface');
        }
        if (!state.slice) return extras;
        get('section').toggleAttribute('hidden',!surfaces.length);
        slider.disabled = !surfaces.length;
        if (!surfaces.length) {
            get('status').textContent = t('Show a surface or choose a preset.','请显示曲面或选择预设。');
            return extras;
        }
        const section = sectionAt(surfaces,state.height);
        render(section);
        return extras.concat(sectionTraces(section));
    }
    return {traces,snapshot:()=>({...state}),restore};
}
