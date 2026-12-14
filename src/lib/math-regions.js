import { contour } from './math-experiments.js';
import { roots } from './math-solver.js';
import { relation } from './math-relations.js';
import { formula, sample } from './math-lab.js';

export const regionExamples = {
    implicit:'x^2+y^2=4', inequality:'x^2+y^2<=4', parametric:'cos(t),sin(t)'
};
export const regionHints = {
    implicit:'F(x,y) = 0', inequality:'F(x,y) < 0 · ≤ · > · ≥', parametric:'x(t),y(t) ; 0 ; 2*pi'
};

function parametric(text,a,b) {
    if (/[=<>≤≥]/.test(text)) throw Error('syntax');
    const parts = text.split(';');
    const pair = parts[0].split(/[,，]/);
    if (pair.length!==2 || ![1,3].includes(parts.length)) throw Error('syntax');
    const bounds = parts.slice(1).map(s=>formula(s,false,b)(NaN,0,a));
    const [from=0,to=2*Math.PI] = bounds;
    if (!(from<to) || !Number.isFinite(to-from)) throw Error('range');
    const radius = (to-from)/2;
    const [x,y] = pair.map(s=>{
        const source = s.replace(/[a-z]+/gi,token=>{
            if (token==='x') throw Error('syntax');
            return token==='t' ? 'x' : token;
        });
        return sample(source,false,a,radius,b,from+radius).y;
    });
    for (let i=0;i<x.length;i++) if (x[i]===null || y[i]===null) x[i]=y[i]=null;
    if (!x.some(Number.isFinite)) throw Error('domain');
    return {x,y};
}

function inequality(accepts,r,color) {
    const x=[], y=[], step=r/80;
    // Match contour's 240 × 160 grid. Each continuous run is a separate filled polygon.
    for (let j=-80;j<80;j++) {
        const v=(j+.5)*step;
        let start=null;
        for (let i=-120;i<=120;i++) {
            const u=(i+.5)*step;
            if (i<120 && accepts(u,v)) {
                if (start===null) start=i*step;
            } else if (start!==null) {
                x.push(start,i*step,i*step,start,start,null);
                y.push(j*step,j*step,(j+1)*step,(j+1)*step,j*step,null);
                start=null;
            }
        }
    }
    return {x,y,fill:'toself',fillcolor:color,opacity:.32,line:{color,width:0,simplify:false},hoverinfo:'skip'};
}

export function regionTrace(kind,text,a,b,r,color,compiled) {
    if (typeof text!=='string' || text.length>160 || /[#\r\n]/.test(text)) throw Error('syntax');
    if (![a,b,r].every(Number.isFinite) || r<.1 || r>100) throw Error('range');
    const trace={type:'scatter',mode:'lines',line:{color,width:2},connectgaps:false};
    if (kind==='parametric') return {...trace,...parametric(text,a,b)};
    if (!['implicit','inequality'].includes(kind)) throw Error('syntax');
    const field=compiled ?? relation(text,kind,a,b);
    if (kind==='inequality') return {...trace,...inequality(field.accepts,r,color)};
    const x=[], y=[];
    // One-variable equations can touch zero without crossing a grid edge.
    if (field.axis) {
        const vertical=field.axis==='x';
        const values=roots(vertical?field.residual:v=>field.residual(0,v),r);
        for (const v of values) {
            x.push(v,v,null);
            y.push(-r,r,null);
        }
        return {...trace,x:vertical?x:y,y:vertical?y:x};
    }
    for (const [[u,v],[s,t]] of contour({equation:text,radius:r},a,b,field.residual)) {
        x.push(u,s,null);
        y.push(v,t,null);
    }
    return {...trace,x,y};
}
