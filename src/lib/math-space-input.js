import { parse } from 'mathjs/number';
import { natural, vectorEnds, parameterRange } from './math-input.js';
import { formula } from './math-lab.js';
import { arrow, planeTrace, polyline } from './math-space.js';

function normalize(source) {
    return natural(source).replaceAll('；',';')
        .replace(/(?<![a-zA-Z_])([Aabxyzt]+)\b/g,s=>s.replaceAll('A','a').split('').join('*'));
}

// Return [constant,x,y,z] only for structurally affine expressions. A few
// numerical probes cannot distinguish a plane from e.g. x^3-x=0.
function affine(node,a,b) {
    if (node.isParenthesisNode) return affine(node.content,a,b);
    if (node.isSymbolNode && ['x','y','z'].includes(node.name)) {
        return [0,+(node.name==='x'),+(node.name==='y'),+(node.name==='z')];
    }
    if (!node.filter(n=>n.isSymbolNode && ['x','y','z'].includes(n.name)).length) {
        const value=formula(node.toString(),true,b)(0,0,a);
        if (!Number.isFinite(value)) throw Error('domain');
        return [value,0,0,0];
    }
    if (!node.isOperatorNode) return null;
    const [l,r]=node.args.map(n=>affine(n,a,b));
    if (!l || r===null) return null;
    switch (node.fn) {
        case 'unaryPlus': return l;
        case 'unaryMinus': return l.map(v=>-v);
        case 'add': return l.map((v,i)=>v+r[i]);
        case 'subtract': return l.map((v,i)=>v-r[i]);
        case 'multiply':
            if (!l.slice(1).some(Boolean)) return r.map(v=>v*l[0]);
            if (!r.slice(1).some(Boolean)) return l.map(v=>v*r[0]);
            break;
        case 'divide':
            if (!r.slice(1).some(Boolean)) return l.map(v=>v/r[0]);
    }
    return null;
}

function coords(text) {
    if (!text.startsWith('(') || !text.endsWith(')')) throw Error('syntax');
    const parts=text.slice(1,-1).split(',');
    if (parts.length!==3 || parts.some(s=>!s.trim() || /=|(?<![a-zA-Z_])[xyz]\b/.test(s))) throw Error('syntax');
    return parts;
}

function line(p,d,[lo,hi],color) {
    if (!d.some(Boolean)) throw Error('domain');
    return polyline([lo,hi].map(t=>p.map((v,i)=>v+t*d[i])),color);
}

const pointDefinition=/^([A-Z]\w*)\s*=\s*(\(.*\))$/;
const parameter=/(?<![a-zA-Z_])t\b/;

export function resolveSpaceRows(rows,a=0,b=0,r=5) {
    const points=new Map(), constants=new Map();
    // Keep single-letter coordinate definitions local to space tuples. Sliders own a,b.
    for (const row of rows) {
        if (row.kind!=='function' || row.text.length>160) continue;
        const def=/^([c-w])\s*=\s*([^=,;{}#\r\n]+)$/.exec(natural(row.text));
        if (!def || def[1]==='t') continue;
        let value;
        try { value=formula(def[2],true,b)(NaN,NaN,a); } catch { value=NaN; }
        constants.set(def[1],constants.has(def[1])?null:value);
    }
    function scalar(name) {
        const value=constants.get(name);
        if (value===null) throw Error('duplicate');
        if (!Number.isFinite(value)) throw Error('domain');
        return value;
    }
    const substitute=s=>s.replace(/(?<![A-Za-z_])[c-w]\b/g,k=>constants.has(k)?`(${scalar(k)})`:k);
    const tuple=s=>coords(normalize(substitute(s))).map(v=>{
        const n=formula(v,true,b)(NaN,NaN,a);
        if (!Number.isFinite(n)) throw Error('domain');
        return n;
    });
    // Keep point names distinct from the scalar alias A, including forward references.
    const resolved=rows.map(row=>{
        if (row.kind!=='function') return row;
        const text=natural(row.text).replaceAll('；',';');
        const match=pointDefinition.exec(text);
        if (!match || !text.includes(',') || parameter.test(normalize(match[2]))) return {...row,text};
        const name=match[1];
        if (points.has(name)) points.set(name,null);
        else points.set(name,match[2]);
        return {...row,text,name};
    });
    function point(s) {
        s=s.trim();
        if (s.startsWith('(')) return tuple(s);
        if (!points.has(s)) throw Error('unknown');
        if (!points.get(s)) throw Error('duplicate');
        return tuple(points.get(s));
    }
    return resolved.map(row=>{
        if (!row.text) return row;
        const raw=natural(row.text);
        if (row.kind!=='function' && !(row.kind==='vector3' && vectorEnds(raw)) &&
            !(row.kind==='line3' && parameter.test(normalize(raw))) && !(row.kind==='plane3' && raw.includes('='))) return row;
        const {color}=row;
        const [text,...bounds]=parameterRange(raw);
        const direct=(kind,trace)=>({...row,kind,direct:{trace}});
        try {
            if (row.text.length>160) throw Error('length');
            if (/[#\r\n]/.test(text)) throw Error('syntax');
            if (![a,b,r].every(Number.isFinite) || r<=0) throw Error('domain');
            const def=/^([c-w])\s*=/.exec(text);
            if (def && constants.has(def[1])) return {...row,kind:'scalar',name:def[1],value:scalar(def[1])};
            const range=bounds.length ? bounds.map(s=>formula(substitute(s),false,b)(NaN,0,a)) : [-r,r];
            if (!(range[0]<range[1]) || !Number.isFinite(range[1]-range[0])) throw Error('domain');
            if (bounds.length && !parameter.test(normalize(text))) throw Error('syntax');
            const ends=vectorEnds(text);
            if (ends) return direct('vector3',arrow(point(ends[1]),color,point(ends[0])));
            const command=/^(segment|line)\s*\(\s*(\(.*\)|\w+)\s*[,;]\s*(\(.*\)|\w+)\s*\)$/i.exec(text);
            if (command) {
                const p=point(command[2]), q=point(command[3]);
                if (command[1].toLowerCase()==='line') return direct('line3',line(p,q.map((v,i)=>v-p[i]),range,color));
                return direct('segment3',{...polyline([p,q],color),mode:'lines+markers',marker:{color,size:4}});
            }
            const assignments=/^x\s*(?:\(t\))?\s*=\s*([^,;]+)[,;]\s*y\s*(?:\(t\))?\s*=\s*([^,;]+)[,;]\s*z\s*(?:\(t\))?\s*=\s*([^,;]+)$/.exec(text);
            const body=assignments ? `(${assignments.slice(1).join(',')})` :
                text.replace(/^(?:\(\s*x\s*,\s*y\s*,\s*z\s*\)|[A-Z]\w*|[a-zA-Z]\s*\(t\))\s*=\s*/,'');
            const vector=/^(\(.*\)|\w+)\s*([+-])\s*t\s*\*?\s*(\(.*\))$/.exec(body);
            if (vector) return direct('line3',line(point(vector[1]),tuple(vector[3]).map(v=>vector[2]==='-'?-v:v),range,color));
            if (body.startsWith('(') && body.includes(',') && !body.includes('{')) {
                const source=normalize(substitute(body));
                if (parameter.test(source)) {
                    const f=coords(source).map(s=>formula(s.replace(/(?<![a-zA-Z_])t\b/g,'x'),true,b));
                    return direct('line3',polyline(Array.from({length:129},(_,i)=>f.map(fn=>fn(range[0]+(range[1]-range[0])*i/128,0,a))),color));
                }
                const [x,y,z]=row.name ? point(row.name) : tuple(body);
                return direct('point3',{type:'scatter3d',mode:'markers',x:[x],y:[y],z:[z],marker:{color,size:6}});
            }
            if (bounds.length) throw Error('syntax');
            row={...row,text:normalize(text)};
            const sides=row.text.split(/(?<![<>])=/);
            if (sides.length===1 || (sides.length===2 && sides[0].trim()==='z' && !/(?<![a-zA-Z_])z\b/.test(sides[1]))) return row;
            if (sides.length!==2 || sides.some(s=>!s.trim() || /[<>?{}]/.test(s))) throw Error('syntax');
            const [l,q]=sides.map(s=>affine(parse(s),a,b));
            if (!l || !q) return {...row,kind:'implicit3'};
            return direct('plane3',planeTrace(l.slice(1).map((v,i)=>v-q[i+1]),q[0]-l[0],r,color));
        } catch (err) {
            return {...row,error:['length','domain','duplicate','unknown'].includes(err.message)?err.message:'syntax'};
        }
    });
}
