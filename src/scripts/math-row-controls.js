import { moveRow, sliderScale, validScale } from '../lib/math-row-options.js';

export function rowControls(el,i,t,current,redraw,rebuild) {
    const get=selector=>el.querySelector(selector);
    const more=get('.row-more'), panel=get('.row-options'), range=get('.coefficient');
    const message=get('[role=status]'), fields=[...panel.querySelectorAll('input')];
    const dash=get('.dash'), width=get('.width');
    more.title=t('Row options','行设置')+' '+(i+1);
    more.setAttribute('aria-label',more.title);
    function close() {
        panel.hidden=true;
        more.setAttribute('aria-expanded','false');
        message.textContent='';
    }
    more.onclick=()=>{
        if (!panel.hidden) return close();
        panel.hidden=false;
        more.setAttribute('aria-expanded','true');
        fields.forEach((field,j)=>field.value=[range.min,range.max,range.step][j]);
        panel.scrollIntoView({block:'nearest'});
    };
    panel.onkeydown=e=>{if(e.key==='Escape'){ close(); more.focus(); }};
    for (const [button,delta] of [['.up',-1],['.down',1]]) get(button).onclick=()=>{
        moveRow(current().list,i,i+delta);
        rebuild(i+delta);
    };
    get('.copy-row').onclick=()=>{
        const {list,field,limit}=current();
        if (list.length>=limit) return;
        const copy=structuredClone(list[i]);
        if (field.name) {
            let j=2;
            while (list.some(row=>row.text.includes(field.name+j))) j++;
            copy.text=copy.text.replace(field.name,field.name+j);
            if (copy.text.length>160) {
                message.textContent=t('Shorten the definition before copying.','请缩短定义后再复制。');
                return;
            }
        }
        list.push(copy);
        rebuild(list.length-1);
    };
    dash.onchange=width.onchange=()=>{
        current().list[i].stroke=[dash.value,+width.value];
        redraw();
    };
    get('.apply-scale').onclick=()=>{
        const scale=fields.map(field=>field.valueAsNumber);
        const {field,list}=current();
        if (!validScale(scale) || field.value<scale[0] || field.value>scale[1]) {
            message.textContent=t('Include the current value, within ±1000000. Use a positive step no larger than the span, up to 6 decimals.','范围须包含当前值，限 ±1000000。步长须为正且不超过跨度，最多六位小数。');
            return;
        }
        list[i].scale=scale;
        message.textContent=t('Applied','已应用');
        redraw();
    };
    range.oninput=()=>{
        const {list,field}=current();
        list[i].scale=[+range.min,+range.max,+range.step];
        list[i].text=get('[type=text]').value=field.name+'='+Number(Number(range.value).toFixed(6));
        redraw();
    };
    function refresh() {
        const {list,field,limit,surface}=current(), item=list[i];
        get('.up').disabled=i===0;
        get('.down').disabled=i===list.length-1;
        get('.copy-row').disabled=list.length>=limit;
        const scale=sliderScale(item,field);
        range.hidden=get('.scale').hidden=!scale;
        if (scale) {
            [range.min,range.max,range.step]=scale;
            range.value=field.value;
            range.setAttribute('aria-label',field.name);
        }
        get('.stroke').hidden=!!surface || !(field.trace ? field.trace.mode?.includes('lines') : ['function','vector','complex','polar','parametric','matrix','implicit'].includes(field.kind));
        [dash.value,width.value]=item.stroke ?? [field.kind==='complex'?'dot':'solid',3];
    }
    return {refresh,close};
}
