import { contour } from './math-experiments.js';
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

function inequality(text,a,b,r,color) {
    const parts = text.split(/(<=|>=|<|>|≤|≥)/);
    const [lhs,op,rhs] = parts;
    if (parts.length!==3 || lhs.includes('=') || rhs.includes('=')) throw Error('syntax');
    const left = formula(lhs,true,b), right = formula(rhs,true,b);
    const sign = ['<','<=','≤'].includes(op) ? 1 : -1;
    const strict = op==='<' || op==='>';
    const x=[], y=[], step=r/80;
    // Match contour's 240 × 160 grid. Each continuous run is a separate filled polygon.
    for (let j=-80;j<80;j++) {
        const v=(j+.5)*step;
        let start=null;
        for (let i=-120;i<=120;i++) {
            const u=(i+.5)*step;
            const d=sign*(left(u,v,a)-right(u,v,a));
            if (i<120 && Number.isFinite(d) && (strict ? d<0 : d<=0)) {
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

export function regionTrace(kind,text,a,b,r,color) {
    if (typeof text!=='string' || text.length>160 || /[#\r\n]/.test(text)) throw Error('syntax');
    if (![a,b,r].every(Number.isFinite) || r<.1 || r>100) throw Error('range');
    const trace={type:'scatter',mode:'lines',line:{color,width:2},connectgaps:false};
    if (kind==='parametric') return {...trace,...parametric(text,a,b)};
    if (kind==='inequality') return {...trace,...inequality(text,a,b,r,color)};
    if (kind!=='implicit') throw Error('syntax');
    const x=[], y=[];
    for (const [[u,v],[s,t]] of contour({equation:text,radius:r},a,b)) {
        x.push(u,s,null);
        y.push(v,t,null);
    }
    return {...trace,x,y};
}
