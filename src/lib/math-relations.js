import { formula } from './math-lab.js';

// Leave piecewise literals intact while looking for top-level relations.
export const outside = text => text.replace(/\{[^{}]*\}/g, s=>' '.repeat(s.length));
const coordinate = c => new RegExp(`(?<![A-Za-z_])${c}\\b`);
export const hasY = text => coordinate('y').test(text);

function condition(text,a,b) {
    const parts=text.split(/(<=|>=|[<>≤≥])/);
    if (parts.length<3 || parts.length>13 || (parts.length>3 && !hasY(text) && !coordinate('x').test(text))) throw Error('syntax');
    const fields=parts.filter((_,i)=>!(i%2)).map(s=>{
        if (s.includes('=')) throw Error('syntax');
        return formula(s,true,b);
    });
    return (x,y)=>{
        let u=fields[0](x,y,a);
        if (!Number.isFinite(u)) return false;
        for (let i=1;i<fields.length;i++) {
            const v=fields[i](x,y,a), op=parts[2*i-1];
            if (!Number.isFinite(v) || !(op==='<'?u<v:op==='>'?u>v:op==='<='||op==='≤'?u<=v:u>=v)) return false;
            u=v;
        }
        return true;
    };
}

export function relation(text,kind,a,b) {
    const limits=[];
    const base=text.replace(/(?:\s*\{[^{}:]+\})+\s*$/,tail=>{
        for (const [,body] of tail.matchAll(/\{([^{}]+)\}/g)) limits.push(condition(body,a,b));
        return '';
    });
    if (kind==='inequality') limits.unshift(condition(base,a,b));
    const accepts=(x,y)=>limits.every(test=>test(x,y));
    if (kind==='inequality') return {accepts};
    const flat=outside(base), pos=flat.indexOf('=');
    if (pos!==flat.lastIndexOf('=')) throw Error('syntax');
    const left=formula(pos<0?base:base.slice(0,pos),true,b);
    const right=formula(pos<0?'0':base.slice(pos+1),true,b);
    const residual=(x,y)=>accepts(x,y)?left(x,y,a)-right(x,y,a):NaN;
    const axis=!hasY(text)?'x':!coordinate('x').test(text)?'y':null;
    return {residual,axis};
}
