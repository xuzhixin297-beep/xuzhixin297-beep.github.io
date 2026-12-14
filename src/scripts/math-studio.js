import { curves, matrices, initial, validate, transform, curvePoints } from '../lib/math-studio.js';

const ink = 'var(--ink)', accent = 'var(--contrast)';
const fmt = n => String(Number(n.toPrecision(5)));
const pair = p => `(${p.map(fmt).join(', ')})`;

function draw(svg, state, points, matrix) {
    const {vx,vy,trace} = state;
    const content = document.createDocumentFragment();
    function add(tag, attrs, text='') {
        const el = document.createElementNS(svg.namespaceURI, tag);
        for (const [k,v] of Object.entries(attrs)) el.setAttribute(k, v);
        el.textContent = text;
        content.append(el);
    }
    const extent = matrix ? [[vx,vy],matrix.image,matrix.apply(2,2),matrix.apply(-2,2),[3,3]] : points.filter(Boolean);
    // Limit the influence of isolated spikes on the viewport.
    const radii = extent.map(([x,y]) => Math.max(Math.abs(x)/1.5,Math.abs(y))).sort((a,b)=>a-b);
    const radius = (matrix ? radii.at(-1) : radii[Math.floor(radii.length*.98)]) || radii.at(-1) || 1;
    const scale = 168/Math.max(radius,1e-10);
    const X = x => 300+x*scale, Y = y => 200-y*scale;
    function line([x,y],[u,v],stroke='currentColor',width=1,opacity=1,dash='none') {
        add('line',{x1:X(x),y1:Y(y),x2:X(u),y2:Y(v),stroke,'stroke-width':width,opacity,'stroke-dasharray':dash});
    }
    function dot([x,y],fill) { add('circle',{cx:X(x),cy:Y(y),r:5,fill}); }
    const unit = 10**Math.floor(Math.log10(50/scale));
    const step = [1,2,5,10].map(n=>n*unit).find(n=>n*scale>=40);
    const w = 300/scale, h = 200/scale;
    for(let i=-7;i<=7;i++) {
        const k = i*step;
        line([k,-h],[k,h],'currentColor',1,i ? .13 : .55);
        line([-w,k],[w,k],'currentColor',1,i ? .13 : .55);
    }
    const label = (x,y,text,fill='currentColor') => add('text',{x,y,fill,'font-size':18},text);
    label(578,190,'x'); label(309,19,'y'); label(X(step)+3,220,fmt(step)); label(308,Y(step)-5,fmt(step));
    if (matrix) {
        const {apply,image,eigen,scalar} = matrix;
        for (let i=-3;i<=3;i++) {
            line(apply(i,-3),apply(i,3),ink,1.6,.55);
            line(apply(-3,i),apply(3,i),ink,1.6,.55);
        }
        if (!scalar) for (const {vector:[x,y]} of eigen) {
            line([-2*w*x,-2*w*y],[2*w*x,2*w*y],'currentColor',2,.9,'7 6');
        }
        function arrow(p,color,text,dy) {
            const [x,y] = p;
            line([0,0],p,color,4);
            if (x || y) add('path',{d:'M0 0 L-14 -6 L-14 6 Z',transform:`translate(${X(x)} ${Y(y)}) rotate(${Math.atan2(-y,x)*180/Math.PI})`,fill:color});
            else dot(p,color);
            label(X(x)+5,Y(y)+dy,text,color);
        }
        arrow([vx,vy],accent,'v',-8);
        arrow(image,ink,'Av',21);
    } else {
        let path='', prev;
        for (const p of points) {
            if (!p || Math.abs(p[0])>2*w || Math.abs(p[1])>2*h) { prev=null; continue; }
            const connect = prev && Math.hypot(p[0]-prev[0],p[1]-prev[1])*scale < 100;
            path += `${connect?'L':'M'}${X(p[0]).toFixed(2)} ${Y(p[1]).toFixed(2)}`;
            prev = p;
        }
        add('path',{d:path,stroke:ink,'stroke-width':3,fill:'none','stroke-linejoin':'round'});
        if (points[trace]) {
            line([0,0],points[trace],accent,2,.85,'5 4');
            dot(points[trace],accent);
        }
    }
    svg.replaceChildren(content);
}

export function mountStudio(root, zh) {
    const $ = key => root.querySelector(`#studio-${key}`);
    const t = (en,cn) => zh ? cn : en;
    if (zh) root.querySelectorAll('[data-cn]').forEach(el => el.textContent = el.dataset.cn);
    const lessons = {
        polar:[t('Load the rose. Trace one petal from its tip to the origin.','载入玫瑰线，从花瓣尖端移动到原点。'),t('Change 5 to 4. How many petals appear?','把 5 改为 4，现在有几片花瓣？'),t('When r is negative, check which side of the origin the point lands on.','当 r 为负时，点落在原点的哪一侧？')],
        parametric:[t('Load the cycloid and move t to 2π. Where is the cusp?','载入摆线，将 t 移至 2π。尖点在哪里？'),t('Change y(t) to 2−2*cos(t). Which dimension doubles?','把 y(t) 改为 2−2*cos(t)，哪个方向变成两倍？'),t('Try x(t) = cos(t), y(t) = sin(t). How many laps span 4π?','试试 x(t) = cos(t)，y(t) = sin(t)。4π 能走几圈？')],
        matrix:[t('Set v to (1, 0). Compare Av with the first column of A.','设 v = (1, 0)，对照 Av 与 A 的第一列。'),t('Load the shear. What happens to area when det A = 1?','载入剪切。当 det A = 1 时，面积如何变化？'),t('Rotate 90°. Can any nonzero vector stay on its original line?','旋转 90°，有非零向量仍在原来的直线上吗？')]
    };
    let state;
    function guide() { $('guide').textContent = `${state.step+1}/3 · ${lessons[state.mode][state.step]}`; }
    function activeRange(s) {
        return s.mode==='parametric' ? {...s,from:s.paramFrom,to:s.paramTo} : s;
    }
    function render(next) {
        const {from,to} = activeRange(next);
        const matrix = next.mode==='matrix' ? transform(next) : null;
        const points = matrix ? null : curvePoints(activeRange(next));
        draw($('plot'),next,points,matrix);
        if (matrix) {
            const {image,det,eigen,scalar} = matrix;
            const directions = scalar ? `λ = ${fmt(next.a)} · ${t('Every nonzero vector is an eigenvector.','所有非零向量都是特征向量。')}` :
                eigen.map(({lambda,vector}) => `λ = ${fmt(lambda)} → ${pair(vector)}`).join('  ·  ') || t('No real eigenvectors.','无实特征向量。');
            $('result').textContent = `v = ${pair([next.vx,next.vy])} → Av = ${pair(image)}   ·   det A = ${fmt(det)}\n${t('Eigenvectors','特征向量')} · ${directions}`;
        } else {
            const p = points[next.trace];
            const value = from+(to-from)*next.trace/1000;
            const radial = next.mode==='polar' && p ? `r = ${fmt(p[0]*Math.cos(value*Math.PI)+p[1]*Math.sin(value*Math.PI))} · ` : '';
            $('result').textContent = `${next.mode==='polar'?'θ':'t'} = ${fmt(value)}π · ${radial}${p ? `(x, y) = ${pair(p)}` : t('Undefined here','此处无有效值')}`;
        }
        $('error').textContent = '';
        state = next;
        guide();
    }
    function sync(next) {
        for (const [key,v] of Object.entries(activeRange(next))) if ($(key)) $(key).value = v;
        for (const mode of Object.keys(lessons)) $(mode).hidden = next.mode!==mode;
        $('curves').hidden = $('scrub').hidden = next.mode==='matrix';
        $('example').value = $('transform').value = '';
        render(next);
    }
    root.snapshot = () => ({...state});
    root.restore = data => {
        try { sync(validate(data)); return true; } catch { return false; }
    };
    $('mode').onchange = () => sync({...state,mode:$('mode').value,step:0});
    $('example').onchange = () => {
        const {mode,to,...fields} = curves[$('example').value];
        const range = mode==='polar' ? {from:0,to} : {paramFrom:0,paramTo:to};
        sync({...state,...fields,...range,mode,trace:100,step:0});
    };
    $('transform').onchange = () => sync({...state,...matrices[$('transform').value]});
    $('next').onclick = () => { state.step = (state.step+1)%3; guide(); };
    root.addEventListener('input', event => {
        if (event.target.tagName!=='INPUT') return;
        const next = {...state};
        const fields = state.mode==='matrix' ? ['a','b','c','d','vx','vy'] : ['from','to','trace',...(state.mode==='polar'?['r']:['x','y'])];
        for (const key of fields) next[key] = typeof initial[key]==='number' ? $(key).valueAsNumber : $(key).value;
        if (state.mode==='parametric') {
            next.paramFrom = next.from;
            next.paramTo = next.to;
            next.from = state.from;
            next.to = state.to;
        }
        try { render(next); } catch (error) {
            $('plot').replaceChildren();
            $('result').textContent = '';
            const messages = {
                matrix:t('Use numbers from −20 to 20.','请填写 −20 到 20 之间的数字。'),
                range:t('Use −100 ≤ start < end ≤ 100.','范围需满足 −100 ≤ 起点 < 终点 ≤ 100。'),
                domain:t('No points within ±10¹⁰. Check the interval and domain.','±10¹⁰ 内无有效点，请检查区间和定义域。')
            };
            $('error').textContent = messages[error.message] || t('Check parentheses and variable names. Try cos(t).','请检查括号和变量名，例如 cos(t)。');
        }
    });
    sync({...initial});
}

const studio = document.querySelector('#studio');
if (studio) mountStudio(studio, location.pathname.startsWith('/zh-cn/'));
