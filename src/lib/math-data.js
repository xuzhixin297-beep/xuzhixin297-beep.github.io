import { formula } from './math-lab.js';

// List elements use the scalar interpreter; never evaluate arrays as mathjs code.
export function listValues(text,a,b) {
    const parts=text.slice(1,-1).split(',');
    if (parts.length>64) throw Error('length');
    return parts.map(part=>{
        if (!part.trim() || /[=\[\]{}]/.test(part)) throw Error('list');
        const v=formula(part,false,b)(NaN,0,a);
        if (!Number.isFinite(v)) throw Error('list');
        return v;
    });
}

const sum=xs=>xs.reduce((total,x)=>total+x,0);
const mean=xs=>sum(xs)/xs.length;
const squares=xs=>sum(xs.map(x=>x*x));
function median(xs) {
    const sorted=[...xs].sort((a,b)=>a-b), i=Math.floor(xs.length/2);
    return xs.length%2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
}
const stats=new Map(Object.entries({sum,mean,median,count:xs=>xs.length,
    stdev:xs=>{const m=mean(xs);return Math.sqrt(squares(xs.map(x=>x-m))/(xs.length-1));}
}));
export function dataCommand(text) {
    const call=/^(\w+)\s*\(\s*([A-Za-z]\w*)\s*(?:,\s*([A-Za-z]\w*)\s*)?\)$/.exec(text);
    return call && (stats.has(call[1]) || ['scatter','fit'].includes(call[1])) ? call : null;
}

export function calculateData(row,get) {
    const [,op,l,r]=dataCommand(row.text);
    const x=get(l)?.values, y=r && get(r)?.values;
    if (!x || (stats.has(op) ? r : !y || x.length!==y.length)) throw Error('list');
    if (stats.has(op)) {
        const value=stats.get(op)(x);
        if (!Number.isFinite(value)) throw Error('list');
        return {kind:'scalar',value};
    }
    if (op==='scatter') return {kind:'construction',trace:{type:'scatter',mode:'markers',x,y,marker:{color:row.color,size:9}}};
    const mx=mean(x),my=mean(y),dx=x.map(v=>v-mx),dy=y.map(v=>v-my);
    const slope=sum(dx.map((v,i)=>v*dy[i]))/squares(dx), intercept=my-slope*mx;
    const total=squares(dy), residual=squares(dy.map((v,i)=>v-slope*dx[i]));
    if (x.length<2 || ![slope,intercept,total,residual].every(Number.isFinite)) throw Error('fit');
    const score=y.every(v=>v===y[0]) || !total ? '—' : (1-residual/total).toFixed(4);
    const fmt=v=>Number(v.toPrecision(6));
    return {kind:'function',text:`(${slope})*x+(${intercept})`,answer:`y ≈ ${fmt(slope)}x ${intercept<0?'−':'+'} ${fmt(Math.abs(intercept))} · R² = ${score}`};
}
