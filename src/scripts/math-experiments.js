import { contour, multiply, binomial, solve } from '../lib/math-experiments.js';

const ink='var(--ink)', accent='var(--contrast)';
const fmt=n=>String(Number(n.toPrecision(6)));
const pair=([x,y])=>`(${fmt(x)}, ${fmt(y)})`;

export function plotExperiment(svg,s,t) {
    const content=document.createDocumentFragment();
    function add(tag,attrs,text='') {
        const el=document.createElementNS(svg.namespaceURI,tag);
        for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
        el.textContent=text;
        content.append(el);
    }
    const label=(x,y,text,fill='currentColor')=>add('text',{x,y,fill,'font-size':20,'text-anchor':'middle'},text);
    const path=(d,stroke,width,opacity=1)=>add('path',{d,stroke,'stroke-width':width,opacity,fill:'none','stroke-linecap':'round'});
    function finish(message) { svg.replaceChildren(content); return message; }
    if (s.mode==='probability') {
        const {mass,mean,sd,probability}=binomial(s);
        const peak=Math.max(...mass), width=540/mass.length;
        path('M30 345H570','currentColor',1);
        label(300,32,`max P(X = k) ≈ ${fmt(peak)}`);
        mass.forEach((p,k)=>{
            const height=280*p/peak, x=30+k*width, selected=k>=s.low && k<=s.high;
            add('rect',{x:x+.07*width,y:345-height,width:.86*width,height,fill:selected?accent:ink,opacity:selected?1:.38});
            if (k%Math.ceil(mass.length/10)===0) label(x+width/2,372,k);
        });
        return finish(`P(${s.low} ≤ X ≤ ${s.high}) ≈ ${fmt(probability)}\nE(X) = ${fmt(mean)} · σ ≈ ${fmt(sd)}`);
    }
    const complex=s.mode==='complex', ode=s.mode==='ode';
    const z=[s.zr,s.zi], w=[s.wr,s.wi], product=complex?multiply(s):null;
    const cx=ode?s.x0:0, cy=ode?s.y0:0;
    const radius=complex?1.25*Math.max(.1,...[z,w,product].map(p=>Math.hypot(...p))) : ode?s.span*2/3:s.radius;
    const scale=200/radius, X=x=>300+(x-cx)*scale, Y=y=>200-(y-cy)*scale;
    const coord=([x,y])=>`${X(x).toFixed(2)} ${Y(y).toFixed(2)}`;
    const dot=([x,y],fill)=>add('circle',{cx:X(x),cy:Y(y),r:6,fill});
    const step=radius/4;
    for (let i=-6;i<=6;i++) {
        const x=300+50*i, y=200+50*i;
        path(`M${x} 0V400M0 ${y}H600`,'currentColor',1,.13);
    }
    path(`M0 ${Y(0)}H600M${X(0)} 0V400`,'currentColor',1.5,.6);
    label(550,388,complex?'Re':'x'); label(26,25,complex?'Im':'y');
    label(400,388,fmt(cx+2*step)); label(43,96,fmt(cy+2*step));
    if (complex) {
        for (const [p,name,color,offset] of [[z,'z','currentColor',-12],[w,'w',ink,25],[product,'zw',accent,-12]]) {
            path(`M300 200L${coord(p)}`,color,3);
            dot(p,color); label(X(p)+18,Y(p)+offset,name,color);
        }
        const angle=Math.hypot(...product) ? `${fmt(Math.atan2(product[1],product[0])*180/Math.PI)}°` : t('undefined','未定义');
        return finish(`zw = ${fmt(product[0])} ${product[1]<0?'−':'+'} ${fmt(Math.abs(product[1]))}i\n|z| · |w| ≈ ${fmt(Math.hypot(...z))} × ${fmt(Math.hypot(...w))} ≈ ${fmt(Math.hypot(...product))} · arg(zw) ≈ ${angle}`);
    }
    if (ode) {
        const {points,f}=solve(s);
        let field='';
        for (let i=-11;i<=11;i++) for (let j=-7;j<=7;j++) {
            const x=cx+i*step/2,y=cy+j*step/2,m=f(x,y);
            if (!Number.isFinite(m)) continue;
            const dx=8/scale/Math.hypot(1,m), dy=dx*m;
            field+=`M${coord([x-dx,y-dy])}L${coord([x+dx,y+dy])}`;
        }
        path(field,'currentColor',1.6,.45);
        path('M'+points.filter(Boolean).map(coord).join('L'),ink,3);
        dot([cx,cy],ink);
        const p=points[s.trace];
        if (!p) return finish(t('Integration stopped. Move toward the center or reduce the distance.','积分已停止，请向中间移动或缩短求解距离。'));
        dot(p,accent);
        return finish(`(x, y) ≈ ${pair(p)} · dy/dx ≈ ${fmt(f(...p))}`+(Math.abs(p[1]-cy)>radius?t(' · Outside view',' · 超出视野'):''));
    }
    const segments=contour(s);
    path(segments.map(([a,b])=>`M${coord(a)}L${coord(b)}`).join(''),ink,3);
    return finish(segments.length ? `x ∈ [−${fmt(1.5*radius)}, ${fmt(1.5*radius)}] · y ∈ [−${radius}, ${radius}]` : t('No sign change detected. Check the equation or adjust the radius.','未检测到符号变化，请核对方程或调整半径。'));
}
