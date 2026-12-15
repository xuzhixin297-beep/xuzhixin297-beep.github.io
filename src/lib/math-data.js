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
    const [,op,left,right]=dataCommand(row.text);
    const x=get(left)?.values, y=right && get(right)?.values;
    if (!x || (stats.has(op) ? right : !y || x.length!==y.length)) throw Error('list');
    if (stats.has(op)) {
        const value=stats.get(op)(x);
        if (!Number.isFinite(value)) throw Error('list');
        return {kind:'scalar',value};
    }
    if (op==='scatter') return {kind:'construction',trace:{type:'scatter',mode:'markers',x,y,marker:{color:row.color,size:9}}};
    const fit=linearFit(x,y);
    const {slope,intercept,r}=fit;
    const fmt=v=>Number(v.toPrecision(6));
    const score=r===null?'—':(r*r).toFixed(4);
    return {kind:'function',text:`(${slope})*x+(${intercept})`,fit,
        answer:`y ≈ ${fmt(slope)}x ${intercept<0?'−':'+'} ${fmt(Math.abs(intercept))} · R² = ${score} · Pearson r = ${r===null?'—':r.toFixed(4)}`};
}

// Center differences from a sample first, so a large common offset does not
// erase small variations. Keep diagnostics on resolved rows, never on drafts.
function centered(values) {
    const offsets=values.map(v=>v-values[0]), shift=mean(offsets);
    return {center:values[0]+shift,delta:offsets.map(v=>v-shift)};
}
export function linearFit(x,y) {
    if (x.length<2 || x.length!==y.length) throw Error('fit');
    const {center:mx,delta:dx}=centered(x), {center:my,delta:dy}=centered(y);
    const sx=Math.max(...dx.map(Math.abs)), sy=Math.max(...dy.map(Math.abs));
    if (!sx || !Number.isFinite(sx) || !Number.isFinite(sy)) throw Error('fit');
    const u=dx.map(v=>v/sx), v=dy.map(n=>n/(sy || 1));
    const cross=sum(u.map((n,i)=>n*v[i])), xx=squares(u);
    const slope=cross/xx*sy/sx, intercept=my-slope*mx;
    const r=sy ? Math.max(-1,Math.min(1,cross/Math.sqrt(xx*squares(v)))) : null;
    const residuals=dy.map((v,i)=>v-slope*dx[i]);
    if (![slope,intercept,...residuals].every(Number.isFinite)) throw Error('fit');
    return {x,y,slope,intercept,r,residuals};
}
