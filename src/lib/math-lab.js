import { parse } from 'mathjs/number';

const functions = new Map(['sin','cos','tan','asin','acos','atan','sqrt','abs','exp','log','log10','floor','ceil'].map(k => [k, Math[k]]));
functions.set('ln', Math.log);
const operators = new Map([
    ['add', (l,r) => l+r], ['subtract', (l,r) => l-r], ['multiply', (l,r) => l*r],
    ['divide', (l,r) => l/r], ['pow', Math.pow], ['unaryMinus', n => -n], ['unaryPlus', n => n]
]);

// Interpret only scalar arithmetic. Never pass the input to a general evaluator.
function compile(source, surface, b, volume=false) {
    if (source.length > 160) throw Error('length');
    let text = source.trim().replace(surface ? /^z\s*=/ : /^y\s*=/, '').replaceAll('π','pi').replaceAll('−','-').replaceAll('×','*');
    // Translate a single brace group at a time. Never allow raw conditions or
    // assignments through the scalar interpreter. First matching branch wins.
    if (/[?:]/.test(text.replace(/\{[^{}]*\}/g,'')) || /[?=]/.test(text.replace(/<=|>=/g,''))) throw Error('syntax');
    const conditional = text.includes('{');
    if (conditional) {
        text = text.replace(/\{([^{}]+)\}/g,(_,body)=>{
            const branches=body.split(',');
            if (branches.length>12) throw Error('length');
            const fallback=branches.length>1 && !branches.at(-1).includes(':') ? branches.pop() : '0/0';
            if (!fallback.trim() || /[<>≤≥]/.test(fallback)) throw Error('syntax');
            return '('+branches.reduceRight((rest,branch)=>{
                const parts=branch.split(':');
                if (parts.length!==2 || !parts[1].trim() || !/[<>≤≥]/.test(parts[0])) throw Error('syntax');
                return `(${parts[0].replaceAll('≤','<=').replaceAll('≥','>=')})?(${parts[1]}):(${rest})`;
            },fallback)+')';
        });
    }
    const vars = { x: x => x, a: (_,y,a) => a, b: () => b, pi: () => Math.PI, e: () => Math.E };
    if (volume) vars.z = (x,y,a,z) => z;
    if (surface) vars.y = (_,y) => y;
    function visit(node) {
        if (node.isConstantNode && Number.isFinite(node.value)) return () => node.value;
        if (node.isSymbolNode && Object.hasOwn(vars,node.name)) return vars[node.name];
        if (node.isParenthesisNode) return visit(node.content);
        if (conditional && node.isConditionalNode) {
            const test=node.condition.content;
            const ops=test?.isRelationalNode ? test.conditionals : [test?.fn];
            if (ops.length>6 || !ops.every(op=>['smaller','larger','smallerEq','largerEq'].includes(op))) throw Error('syntax');
            const terms=(test.isRelationalNode?test.params:test.args).map(visit);
            const yes=visit(node.trueExpr), no=visit(node.falseExpr);
            return (x,y,a,z)=>{
                let u=terms[0](x,y,a,z);
                if (!Number.isFinite(u)) return NaN;
                for (const [i,op] of ops.entries()) {
                    const v=terms[i+1](x,y,a,z);
                    if (!Number.isFinite(v)) return NaN;
                    if (!(op==='smaller'?u<v:op==='larger'?u>v:op==='smallerEq'?u<=v:u>=v)) return no(x,y,a,z);
                    u=v;
                }
                return yes(x,y,a,z);
            };
        }
        const op = node.isOperatorNode ? operators.get(node.fn) : node.isFunctionNode && node.fn.isSymbolNode && functions.get(node.name);
        if (!op || node.args.length !== op.length) throw Error('syntax');
        const [left,right] = node.args.map(visit);
        return right ? (x,y,a,z) => op(left(x,y,a,z),right(x,y,a,z)) : (x,y,a,z) => op(left(x,y,a,z));
    }
    const tree = parse(text);
    return {tree, evaluate:visit(tree)};
}

export function implicitSurface(source,a,b,r,color) {
    const sides=source.split('=');
    if (sides.length!==2 || sides.some(v=>!v.trim() || /[<>≤≥{}]/.test(v))) throw Error('syntax');
    const [left,right]=sides.map(v=>compile(v,true,b,true).evaluate);
    const x=[],y=[],z=[],value=[];
    let min=Infinity,max=-Infinity;
    const grid=Array.from({length:33},(_,i)=>r*(i-16)/16);
    for (const u of grid) for (const v of grid) for (const w of grid) {
        const d=left(u,v,a,w)-right(u,v,a,w);
        if (!Number.isFinite(d)) throw Error('grid');
        min=Math.min(min,d); max=Math.max(max,d);
        x.push(u); y.push(v); z.push(w); value.push(d);
    }
    if (!(min<0 && max>0)) throw Error('grid');
    return {type:'isosurface',x,y,z,value,isomin:0,isomax:0,surface:{count:1},
        caps:{x:{show:false},y:{show:false},z:{show:false}},showscale:false,
        colorscale:[[0,color],[1,color]],opacity:.8,
        hovertemplate:'x=%{x:.3g}<br>y=%{y:.3g}<br>z=%{z:.3g}<extra></extra>'};
}

export function formula(source, surface, b = 0) {
    return compile(source,surface,b).evaluate;
}

export function formulaTree(source, surface) {
    return compile(source,surface,0).tree;
}

export function formulaTex(source, surface) {
    return formulaTree(source,surface).toTex({parenthesis:'auto'});
}

export function sample(source, surface, a, radius, b = 0, center = 0) {
    const f = formula(source,surface,b);
    const n = surface ? 64 : 1000;
    const x = Array.from({length:n+1}, (_,i) => center + radius * (2*i-n)/n);
    const value = (u,v) => {
        const z = f(u,v,a);
        return Number.isFinite(z) ? z : null;
    };
    if (surface) {
        const z = x.map(v => x.map(u => value(u,v)));
        if (!z.some(row => row.some(Number.isFinite))) throw Error('domain');
        return {x,y:x,z};
    }
    const y = x.map(u => value(u,0));
    if (!y.some(Number.isFinite)) throw Error('domain');
    // Break a segment across a pole even if it falls between two samples.
    for (let i=1; i<x.length; i++) {
        if (y[i-1] === null || y[i] === null) continue;
        const mid = value((x[i-1]+x[i])/2,0);
        if (mid === null || (y[i-1]*y[i]<0 && (mid < Math.min(y[i-1],y[i]) || mid > Math.max(y[i-1],y[i])))) y[i] = null;
    }
    return {x,y};
}

// Compare one-sided slopes at two scales. A symmetric difference alone
// would incorrectly report a horizontal tangent at the tip of abs(x).
export function slope(f, x) {
    const h = 1e-5 * Math.max(1, Math.abs(x));
    const y = f(x);
    const side = d => (f(x+d)-y)/d;
    const left = 2*side(-h/2)-side(-h);
    const right = 2*side(h/2)-side(h);
    if (!Number.isFinite(left+right) || Math.abs(left-right) > 1e-5*Math.max(1,Math.abs(left),Math.abs(right))) return null;
    return (left+right)/2;
}

// Composite Simpson estimates on nested grids. Reject missing samples,
// unresolved spikes and cancellation across suspected poles.
export function integral(f, from, to) {
    const n = 1024, step = (to-from)/n;
    const x = Array.from({length:n+1},(_,i)=> i===n ? to : from+i*step);
    const y = x.map(u=>f(u));
    if (!y.every(Number.isFinite)) return null;
    for (let i=1;i<=n;i++) {
        const l=y[i-1], r=y[i];
        if (l*r<0) {
            const mid=f((x[i-1]+x[i])/2);
            if (!Number.isFinite(mid) || mid<Math.min(l,r) || mid>Math.max(l,r)) return null;
        }
    }
    function estimate(stride) {
        let sum=y[0]+y[n];
        for (let i=stride;i<n;i+=stride) sum+=(i/stride%2 ? 4 : 2)*y[i];
        return sum*step*stride/3;
    }
    const value=estimate(1), coarse=estimate(2);
    if (!Number.isFinite(value+coarse) || Math.abs(value-coarse)>1e-5*Math.max(1,Math.abs(value))) return null;
    return {x,y,value};
}
