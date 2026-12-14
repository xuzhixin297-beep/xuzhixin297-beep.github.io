import { parse } from 'mathjs/number';
import { formula, sample } from './math-lab.js';

export const examples = {vector:'(3, a)', complex:'a + 2i', polar:'3*cos(3*θ+b)'};

// Interpret complex arithmetic as pairs. Scalar subtrees use the calculator whitelist.
function complex(text, scalar) {
    function visit(node) {
        if (node.isSymbolNode && node.name==='i') return [0,1];
        if (node.isParenthesisNode) return visit(node.content);
        if (!node.isOperatorNode) return [scalar(node.toString()),0];
        const [x,y] = visit(node.args[0]);
        if (node.fn==='unaryMinus') return [-x,-y];
        if (node.fn==='unaryPlus') return [x,y];
        const [u,v] = visit(node.args[1]);
        switch (node.fn) {
            case 'add': return [x+u,y+v];
            case 'subtract': return [x-u,y-v];
            case 'multiply': return [x*u-y*v,x*v+y*u];
            case 'divide': return [(x*u+y*v)/(u*u+v*v),(y*u-x*v)/(u*u+v*v)];
            case 'pow': if (!y && !v) return [x**u,0];
        }
        throw Error('syntax');
    }
    return visit(parse(text.replaceAll('−','-').replaceAll('×','*').replaceAll('π','pi')));
}

export function planePoints(kind,text,a,b) {
    if (text.length>160 || /[=#\n]/.test(text)) throw Error('syntax');
    if (kind==='polar') {
        const [source,...bounds] = text.split(';');
        if (bounds.length && bounds.length!==2) throw Error('range');
        const [lo,hi] = bounds.length ? bounds.map(s=>formula(s,false,b)(NaN,0,a)) : [0,2*Math.PI];
        if (!(lo<hi && lo>=-100*Math.PI && hi<=100*Math.PI)) throw Error('range');
        const {x:t,y:r} = sample(source.replaceAll('θ','x').replace(/\b(theta|t)\b/g,'x'),false,a,(hi-lo)/2,b,(hi+lo)/2);
        return {x:t.map((u,i)=>r[i]===null?null:r[i]*Math.cos(u)),y:t.map((u,i)=>r[i]===null?null:r[i]*Math.sin(u)),customdata:t};
    }
    const scalar = s => formula(s,false,b)(NaN,0,a);
    if (/\bx\b/.test(text)) throw Error('syntax');
    const pair = kind==='complex' ? complex(text,scalar) : vector(text.trim(),scalar);
    if (pair.length!==2 || !pair.every(Number.isFinite)) throw Error('syntax');
    return {x:[0,pair[0]],y:[0,pair[1]]};
}

function vector(text,scalar) {
    const parts = text.split(/[,，]/);
    if (parts.length!==2) throw Error('syntax');
    try { return parts.map(scalar); }
    catch {
        if (!text.startsWith('(') || !text.endsWith(')')) throw Error('syntax');
        return text.slice(1,-1).split(/[,，]/).map(scalar);
    }
}
