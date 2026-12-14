import '../styles/math-probe.css';
import { features, probeAt } from '../lib/math-probe.js';
import { drawingRows } from './math-drawing.js';

const finite=Number.isFinite;
const fmt=v=>finite(v) ? String(+v.toPrecision(7)) : '—';
const pair=p=>`(${fmt(p.x)}, ${fmt(p.y)})`;

export function setupProbe({lab,chart,t,current,append}) {
    const tools=lab.querySelector('#explore-tools'), graph=chart.parentElement;
    function add(parent,tag,text='') {
        const el=document.createElement(tag);
        el.textContent=text;
        parent.append(el);
        return el;
    }
    function button(parent,text,fn) {
        const el=add(parent,'button',text);
        el.type='button'; el.onclick=fn;
        return el;
    }
    function input(parent,label,type,value) {
        const el=add(parent,'input');
        el.type=type; el.step='any'; el.value=value;
        el.setAttribute('aria-label',label);
        return el;
    }
    const toggle=button(tools,t('Probe','探针'),()=>{
        if (!open) {
            lab.querySelector('#drawing-tools [aria-pressed=true]')?.click();
            lab.querySelector('#locus-toggle[aria-expanded=true]')?.click();
        }
        open=!open; refresh();
    });
    toggle.id='function-probe'; toggle.setAttribute('aria-controls','probe-panel');
    const layer=add(graph,'div'); layer.id='probe-layer';
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('aria-hidden','true'); layer.append(svg);
    const panel=add(graph,'section'); panel.id='probe-panel';
    panel.setAttribute('aria-label',t('Function probe','函数探针'));
    const header=add(panel,'div'), select=add(header,'select');
    select.setAttribute('aria-label',t('Visible function','可见函数'));
    const fold=button(header,'−',()=>{ compact=!compact; layout(); });
    const close=button(header,'×',()=>{open=false;refresh();toggle.focus();});
    close.setAttribute('aria-label',t('Close probe','关闭探针'));
    const result=add(panel,'div'); result.className='probe-result';
    const body=add(panel,'section'), move=add(body,'div');
    const slider=input(move,t('Slide on curve','沿曲线滑动'),'range',0);
    const field=input(move,'x','number',0);
    const choices=add(body,'div');
    function check(label,checked=false) {
        const wrap=add(choices,'label'), box=add(wrap,'input');
        box.type='checkbox'; box.checked=checked; box.onchange=paint;
        wrap.append(label); return box;
    }
    const tangent=check(t('Tangent','切线'),true), normal=check(t('Normal','法线'));
    const circle=check(t('Osculating circle','曲率圆')), area=check('∫ a → x');
    const start=input(choices,t('Integral start a','积分起点 a'),'number',0);
    start.oninput=paint;
    const commands=add(body,'div');
    const pin=button(commands,t('Pin point','固定为点'),()=>{
        const {resolved}=current();
        const texts=drawingRows('point',[point],resolved);
        status.textContent=append(texts) ? t('Added a fixed point.','已追加静态点。') : t('Row limit reached.','已达到行数上限。');
    });
    const copy=button(commands,t('Copy','复制'),async()=>{
        try {
            await navigator.clipboard.writeText(`${select.selectedOptions[0].textContent}\n${result.textContent}`);
            status.textContent=t('Copied.','已复制。');
        } catch { status.textContent=t('Select the values above to copy.','请选中上方数值手动复制。'); }
    });
    const scan=button(commands,t('Features','特征点'),()=>{show=!show; search(); paint();});
    const status=add(body,'small'); status.setAttribute('role','status');
    const list=add(body,'section'); list.className='probe-list';
    add(body,'small',t('Drag on the plot or move the slider. Numerical estimates only; — means unreliable.','在图中拖动或使用滑块。数值均为近似值，— 表示无法可靠估算。'));
    const names={intercept:t('Y-intercept','纵轴交点'),zero:t('Zero','零点'),min:t('Minimum','极小'),max:t('Maximum','极大'),inflection:t('Inflection','拐点'),cross:t('Intersection','交点'),gap:t('Break / edge','间断或边界'),pole:t('Vertical asymptote','垂直渐近线'),tail:t('Asymptote','渐近线')};
    let open=false,compact=false,show=false,listening=false,curves=[],hits=[],point,view,selected,position=0;
    function layout() {
        body.hidden=compact || !view;
        fold.textContent=compact?'+':'−';
        fold.setAttribute('aria-expanded',String(!compact));
        fold.setAttribute('aria-label',compact?t('Expand','展开'):t('Collapse','折叠'));
        panel.style.top=`${tools.offsetTop+tools.offsetHeight+4}px`;
    }
    function search() {
        scan.setAttribute('aria-pressed',String(show));
        list.replaceChildren(); hits=[];
        if (!show || !view) return;
        hits=features(selected.fn,view.lo,view.hi,curves.filter(c=>c!==selected));
        add(list,'small',hits.length ? t('Approximate candidates · may miss or misidentify features.','近似候选，可能漏检或误判。') : t('No candidates detected.','未检出候选。'));
        for (const p of hits) {
            const label=names[p.kind]+(p.id ? ` #${p.id}` : '');
            if (p.kind==='tail') add(list,'span',`${label} ${p.direction<0?'−':'+'}∞ · y ≈ ${fmt(p.m)}x ${p.b<0?'−':'+'} ${fmt(Math.abs(p.b))}`);
            else if (!finite(p.y)) add(list,'span',`${label} · x ≈ ${fmt(p.x)}`);
            else button(list,`${label} ≈ ${pair(p)}`,()=>moveTo(p.x));
        }
    }
    function sync() {
        if (!open) return;
        const {xaxis:x,yaxis:y}=chart._fullLayout ?? {};
        const {r}=current();
        const lo=Math.max(-r,Math.min(...(x?.range ?? []))), hi=Math.min(r,Math.max(...(x?.range ?? [])));
        view=selected && x?._length && y?._length && chart.style.visibility!=='hidden' && lo<hi ? {x,y,lo,hi} : null;
        layer.hidden=!view; layout();
        if (!view) {
            result.textContent=selected ? t('Return to the plotted range.','请返回绘图区间。') : t('Show a function y = f(x) first.','请先显示显式函数 y = f(x)。');
            return;
        }
        Object.assign(layer.style,{left:`${x._offset}px`,top:`${y._offset}px`,width:`${x._length}px`,height:`${y._length}px`});
        for (const el of [slider,field]) {el.min=lo; el.max=hi;}
        slider.step=(hi-lo)/1000;
        search(); moveTo(position);
    }
    function refresh() {
        const {surface,resolved,rows}=current();
        toggle.hidden=!!surface;
        if (surface) open=false;
        toggle.setAttribute('aria-expanded',String(open));
        toggle.setAttribute('aria-pressed',String(open));
        panel.hidden=layer.hidden=!open;
        if (!open) return;
        curves=[];
        resolved.forEach((row,i)=>{
            if (row.visible && !row.error && row.relation?.explicit) curves.push({id:i+1,fn:row.relation.explicit,color:row.color,label:`#${i+1} ${rows[i].text}`});
        });
        selected=curves.find(c=>c.id===selected?.id) ?? curves[0];
        select.replaceChildren(...curves.map(c=>new Option(c.label,c.id)));
        select.value=selected?.id ?? ''; select.disabled=!selected;
        if (!listening && chart.on) {
            chart.on('plotly_afterplot',sync); chart.on('plotly_relayout',sync); listening=true;
        }
        sync();
    }
    function moveTo(value) {
        if (!view || !finite(value)) return;
        position=Math.max(view.lo,Math.min(view.hi,value));
        slider.value=position; field.value=+position.toPrecision(12);
        status.textContent=''; paint();
    }
    function paint() {
        if (!view || !open) return;
        start.hidden=!area.checked;
        point=probeAt(selected.fn,position,area.checked ? start.valueAsNumber : undefined);
        const {x,y,d1,d2,curvature,circle:osculating,area:sum}=point;
        pin.disabled=copy.disabled=!finite(y);
        result.textContent=`x ≈ ${fmt(x)} · y ≈ ${fmt(y)}\nf′ ≈ ${fmt(d1)} · f″ ≈ ${fmt(d2)} · κ ≈ ${fmt(curvature)}`;
        if (circle.checked) result.textContent+=`\nR ≈ ${fmt(osculating?.radius)}`;
        if (area.checked) result.textContent+=`\n∫ [${fmt(start.valueAsNumber)}, ${fmt(x)}] ≈ ${fmt(sum?.value)}`;
        const {x:X,y:Y,lo,hi}=view;
        const px=v=>X.d2p(v), py=v=>Y.d2p(v);
        svg.replaceChildren();
        function draw(tag,attrs) {
            if (Object.values(attrs).some(v=>typeof v==='number' && !finite(v))) return;
            const node=document.createElementNS(svg.namespaceURI,tag);
            for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
            svg.append(node);
        }
        function line(x1,y1,x2,y2,kind) {
            draw('line',{x1:px(x1),x2:px(x2),y1:py(y1),y2:py(y2),class:kind});
        }
        if (sum) {
            const points=[`${px(sum.x[0])},${py(0)}`];
            for (let i=0;i<sum.x.length;i+=4) points.push(`${px(sum.x[i])},${py(sum.y[i])}`);
            points.push(`${px(x)},${py(0)}`);
            draw('polygon',{points:points.join(' ')});
        }
        for (const p of hits) {
            if (p.kind==='tail') line(lo,p.m*lo+p.b,hi,p.m*hi+p.b,'candidate');
            else if (!finite(p.y)) line(p.x,Y.range[0],p.x,Y.range[1],'candidate');
            else draw('circle',{cx:px(p.x),cy:py(p.y),r:4,class:'candidate'});
        }
        if (!finite(y)) return;
        if (finite(d1)) {
            if (tangent.checked) line(lo,y+d1*(lo-x),hi,y+d1*(hi-x),'tangent');
            if (normal.checked) {
                const [a,b]=Y.range;
                line(x-d1*(a-y),a,x-d1*(b-y),b,'normal');
            }
        }
        if (circle.checked && osculating) {
            const {cx,cy,radius}=osculating;
            draw('ellipse',{cx:px(cx),cy:py(cy),rx:Math.abs(px(cx+radius)-px(cx)),ry:Math.abs(py(cy+radius)-py(cy))});
        }
        draw('circle',{cx:px(x),cy:py(y),r:6,fill:selected.color});
    }
    select.onchange=()=>{selected=curves.find(c=>c.id===+select.value); sync();};
    slider.oninput=()=>moveTo(slider.valueAsNumber);
    field.onchange=()=>moveTo(finite(field.valueAsNumber)?field.valueAsNumber:position);
    function slide(event) {
        if (!view) return;
        const rect=layer.getBoundingClientRect();
        moveTo(view.x.p2d((event.clientX-rect.left)*view.x._length/rect.width));
    }
    layer.onpointerdown=event=>{
        if (!event.isPrimary || event.button!==0) return;
        layer.setPointerCapture(event.pointerId); slide(event);
    };
    layer.onpointermove=event=>{if (layer.hasPointerCapture(event.pointerId)) slide(event);};
    lab.addEventListener('keydown',event=>{if (open && event.key==='Escape') close.click();});
    lab.addEventListener('change',event=>{
        if (open && event.target.id==='drawing-advanced') {open=false; refresh();}
    },true);
    lab.addEventListener('click',event=>{
        if (open && event.target!==toggle && event.target.closest('#drawing-tools button,#explore-tools button')) {open=false; refresh();}
    },true);
    refresh.reset=()=>{
        open=compact=show=false; position=0; selected=undefined;
        normal.checked=circle.checked=area.checked=false; tangent.checked=true; start.value=0;
        refresh();
    };
    panel.hidden=layer.hidden=true;
    return refresh;
}
