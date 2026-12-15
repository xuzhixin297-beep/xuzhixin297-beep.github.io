import { parameterRange } from './math-input.js';
import { outside, hasY } from './math-relations.js';
import { construct } from './math-geometry.js';
import { planePoints } from './math-plane.js';
import { formula } from './math-lab.js';

// Split only between coordinates/arguments, not inside calls or piecewise values.
function fields(text, separator=',') {
    const parts=[];
    let start=0, depth=0;
    for (let i=0;i<text.length;i++) {
        if ('({['.includes(text[i])) depth++;
        else if (')}]'.includes(text[i])) depth--;
        else if (!depth && text[i]===separator) {
            parts.push(text.slice(start,i).trim());
            start=i+1;
        }
    }
    parts.push(text.slice(start).trim());
    return parts;
}

function pair(text) {
    if (!text.startsWith('(') || !text.endsWith(')') || fields(text).length!==1) return;
    const parts=fields(text.slice(1,-1));
    if (parts.length===2 && parts.every(Boolean)) return parts;
}

// Run before x(...) becomes multiplication. Keep the sampler's x(t),y(t);lo;hi
// format and its default interval for legacy unlabelled coordinate pairs.
export function planeNotation(source,r) {
    const text=source.replaceAll('；',';')
        .replace(/^(\s*(?:[A-Za-z]\w*\s*=\s*)?)(Segment|Line|Circle)(?=\s*\()/,(_,prefix,op)=>prefix+op.toLowerCase())
        .replace(/^(x\s*(?:\(\s*t\s*\))?\s*=[^;]+);\s*(?=y\s*(?:\(\s*t\s*\))?\s*=)/,'$1,');
    const point=/^([A-Z]\d*)\s*(\(.*\))$/.exec(text);
    if (point && pair(point[2])) return `${point[1]}=${point[2]}`;
    const [head,...bounds]=fields(parameterRange(text).join(';'),';');
    const body=head.replace(/^(?:\(\s*x\s*,\s*y\s*\)|[a-wA-Z]\s*\(\s*t\s*\))\s*=\s*/, '');
    const vector=/^(\(.*\))\s*([+-])\s*t\s*\*?\s*(\(.*\))$/.exec(body);
    let coords;
    if (vector) {
        const base=pair(vector[1]), dir=pair(vector[3]);
        if (base && dir) coords=base.map((s,i)=>`(${s})${vector[2]}t*(${dir[i]})`);
    }
    if (!coords) {
        const parts=pair(body) ?? fields(body);
        if (parts.length!==2) return text;
        const x=/^x\s*(?:\(\s*t\s*\))?\s*=\s*(.+)$/.exec(parts[0]);
        const y=/^y\s*(?:\(\s*t\s*\))?\s*=\s*(.+)$/.exec(parts[1]);
        if (x && y) coords=[x[1],y[1]];
        else if (head!==body || (pair(body) && (bounds.length || /(?<![A-Za-z_])t\b/.test(body)))) coords=parts;
    }
    if (!coords) return text;
    if (bounds.length===1) {
        const range=/^(.+?)\s*<=\s*t\s*<=\s*(.+)$/.exec(bounds[0]);
        if (range) bounds.splice(0,1,range[1],range[2]);
    }
    // Use the symmetric view interval for lines; periodic pairs retain 0..2π.
    if (!bounds.length && !/\b(?:sin|cos|tan)\s*\(/.test(coords.join(','))) bounds.push(-r,r);
    return [coords.join(','),...bounds].join(';');
}

export function planeExpression(text,name) {
    const flat=outside(text);
    if (!name && /[<>≤≥]/.test(flat)) return {kind:'inequality',text};
    if (!name && /\{[^{}:]+\}/.test(text)) {
        const base=text.replace(/(?:\s*\{[^{}:]+\})+\s*$/,'');
        return {kind:'implicit',text:flat.includes('=') || hasY(base)?text:'y='+text};
    }
    if (!name && flat.includes('=')) {
        const explicit=/^y\s*=/.test(text) && !hasY(text.slice(text.indexOf('=')+1));
        return {kind:explicit?'function':'implicit',text};
    }
    if (flat.includes(',')) return {kind:!name && /(?<![A-Za-z_])t\b|;/.test(text)?'parametric':'point',text};
    return {kind:name?'scalar':hasY(text)?'implicit':'function',text};
}

// Adapt inline coordinates to construct's identifier-only API. The temporary
// references are local to this call and never enter the row symbol table.
export function planeConstruction(text,get,expand,a,b,r,color,annotate) {
    const match=/^(segment|line|circle)\s*\((.*)\)$/.exec(text);
    if (!match) return construct(text,get,r,color,annotate);
    const [,op,body]=match;
    let args=fields(body);
    if (args.length===(op==='circle'?3:4)) {
        args=[`(${args[0]},${args[1]})`,op==='circle'?args[2]:`(${args[2]},${args[3]})`];
    }
    if (args.length!==2) throw Error('syntax');
    const objects=args.map(s=>{
        if (!pair(s)) return /^[A-Za-z]\w*$/.test(s)?get(s):undefined;
        const {x,y}=planePoints('vector',expand(s),a,b);
        return {type:'point',x:x[1],y:y[1]};
    });
    if (op==='circle' && objects[0]?.type==='point' && !objects[1]) {
        const radius=formula(expand(args[1]),false,b)(NaN,0,a);
        if (!(radius>0 && Number.isFinite(radius))) throw Error('domain');
        objects[1]={type:'point',x:objects[0].x+radius,y:objects[0].y};
    }
    return construct(`${op}(P,Q)`,s=>objects[s==='P'?0:1],r,color,annotate);
}
