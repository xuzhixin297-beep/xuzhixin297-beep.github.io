import { moveRow, rowOptions, rowTextLimits, sliderScale, validScale } from '../lib/math-row-options.js';

function annotations(panel,t,current,i,redraw) {
    const editors=document.createElement('div'), summary=document.createElement('div');
    editors.className='row-annotations';
    summary.className='row-summary';
    panel.append(editors);
    panel.before(summary);
    const refreshers=[];
    for (const [key,title] of [['folder',t('Folder','文件夹')],['note',t('Note','注释')]]) {
        const label=document.createElement('label'), input=document.createElement('input');
        const display=document.createElement('span');
        input.className='row-'+key;
        input.maxLength=rowTextLimits[key];
        input.autocomplete='off';
        display.className=input.className+'-display';
        display.title=title;
        label.append(title,input);
        editors.append(label);
        summary.append(display);
        function commit() {
            const item=current().list[i], value=rowOptions({[key]:input.value})[key];
            if (value===item[key]) return;
            if (value) item[key]=value;
            else delete item[key];
            redraw();
        }
        // A partial folder name could immediately filter away the row being edited.
        if (key==='note') input.oninput=e=>{if (!e.isComposing) commit();};
        input.onchange=commit;
        input.onkeydown=e=>{
            if (e.key==='Enter' && !e.isComposing) {
                e.preventDefault();
                commit();
                input.blur();
            }
        };
        input.onblur=()=>{input.value=current().list[i]?.[key] ?? '';};
        refreshers.push(item=>{
            const value=item[key] ?? '';
            if (document.activeElement!==input) input.value=value;
            if (display.textContent!==value) display.textContent=value;
        });
    }
    return item=>{
        summary.hidden=!item.folder && !item.note;
        for (const refresh of refreshers) refresh(item);
    };
}

function playback(el,range,t,write) {
    const bar=document.createElement('div'), play=document.createElement('button');
    bar.className='slider-controls';
    play.type='button';
    play.className='slider-play';
    bar.append(play);
    range.after(bar);
    function select(key,title,options) {
        const control=document.createElement('select');
        control.className='slider-'+key;
        control.setAttribute('aria-label',title);
        control.title=title;
        for (const [value,label] of options) control.add(new Option(label,value));
        bar.append(control);
        return control;
    }
    const speed=select('speed',t('Playback speed','播放速度'),[0.25,0.5,1,2,4].map(n=>[n,n+'×']));
    speed.value='1';
    const mode=select('mode',t('Playback mode','播放模式'),[['loop',t('Loop','循环')],['bounce',t('Bounce','往返')]]);
    let timer, direction=1;
    function label() {
        play.textContent=timer ? t('Pause','暂停') : t('Play','播放');
        play.setAttribute('aria-label',play.textContent+' '+range.getAttribute('aria-label'));
    }
    function stop() {
        if (!timer) return;
        clearInterval(timer);
        timer=undefined;
        el.classList.remove('animating');
        label();
    }
    play.onclick=()=>{
        if (timer) return stop();
        const min=+range.min, step=+range.step;
        // Count whole steps in millionths so decimal endpoints stay reachable.
        const last=Math.floor(Math.round((range.max-min)*1e6)/Math.round(step*1e6));
        let position=Math.round((range.value-min)/step), previous=performance.now();
        el.classList.add('animating');
        timer=setInterval(()=>{
            if (!el.isConnected || el.hidden || range.hidden) return stop();
            const now=performance.now(), elapsed=Math.min(now-previous,200);
            previous=now;
            const delta=last*elapsed*speed.value/6000;
            if (mode.value==='loop') {
                direction=1;
                position=position>=last ? 0 : Math.min(last,position+delta);
            } else {
                if (position>=last) direction=-1;
                if (position<=0) direction=1;
                position=Math.max(0,Math.min(last,position+direction*delta));
            }
            const value=Number((min+Math.round(position)*step).toFixed(6));
            if (value!==+range.value) write(value);
        },80);
        label();
    };
    return {stop,refresh(){
        bar.hidden=range.hidden;
        if (range.hidden) stop();
        else label();
    }};
}

export function rowControls(el,i,t,current,redraw,rebuild) {
    const get=selector=>el.querySelector(selector);
    const more=get('.row-more'), panel=get('.row-options'), range=get('.coefficient');
    const message=get('[role=status]'), fields=[...panel.querySelectorAll('input')];
    const dash=get('.dash'), width=get('.width'), expression=get('.equation [type=text]');
    const showAnnotations=annotations(panel,t,current,i,redraw);
    const player=playback(el,range,t,write);
    expression.addEventListener('focus',player.stop);
    get('math-field')?.addEventListener('focus',player.stop);
    range.addEventListener('pointerdown',player.stop);
    panel.addEventListener('focusin',player.stop);
    more.title=t('Row options','行设置')+' '+(i+1);
    more.setAttribute('aria-label',more.title);
    function close() {
        player.stop();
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
        // A new point has no motion history of its own.
        delete copy.trail;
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
        player.stop();
        list[i].scale=scale;
        message.textContent=t('Applied','已应用');
        redraw();
    };
    function write(value) {
        const {list,field}=current();
        list[i].scale=[+range.min,+range.max,+range.step];
        list[i].text=expression.value=field.name+'='+Number(value.toFixed(6));
        redraw();
    }
    range.oninput=()=>{player.stop(); write(+range.value);};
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
        player.refresh();
        showAnnotations(item);
        get('.stroke').hidden=!!surface || !(field.trace ? field.trace.mode?.includes('lines') : ['function','vector','complex','polar','parametric','matrix','implicit'].includes(field.kind));
        [dash.value,width.value]=item.stroke ?? [field.kind==='complex'?'dot':'solid',3];
    }
    return {refresh,close,stop:player.stop};
}
