import { parse } from 'mathjs/number';

const functions = new Map(['sin','cos','tan','asin','acos','atan','sqrt','abs','exp','log','log10','floor','ceil'].map(k => [k, Math[k]]));
functions.set('ln', Math.log);
const operators = new Map([
    ['add', (l,r) => l+r], ['subtract', (l,r) => l-r], ['multiply', (l,r) => l*r],
    ['divide', (l,r) => l/r], ['pow', Math.pow], ['unaryMinus', n => -n], ['unaryPlus', n => n]
]);

// Interpret only scalar arithmetic. Never pass the input to a general evaluator.
export function formula(source, surface, b = 0) {
    if (source.length > 160) throw Error('length');
    const text = source.trim().replace(surface ? /^z\s*=/ : /^y\s*=/, '').replaceAll('π','pi').replaceAll('−','-').replaceAll('×','*');
    const vars = { x: x => x, a: (_,y,a) => a, b: () => b, pi: () => Math.PI, e: () => Math.E };
    if (surface) vars.y = (_,y) => y;
    function visit(node) {
        if (node.isConstantNode && Number.isFinite(node.value)) return () => node.value;
        if (node.isSymbolNode && Object.hasOwn(vars,node.name)) return vars[node.name];
        if (node.isParenthesisNode) return visit(node.content);
        const op = node.isOperatorNode ? operators.get(node.fn) : node.isFunctionNode && node.fn.isSymbolNode && functions.get(node.name);
        if (!op || node.args.length !== op.length) throw Error('syntax');
        const [left,right] = node.args.map(visit);
        return right ? (x,y,a) => op(left(x,y,a),right(x,y,a)) : (x,y,a) => op(left(x,y,a));
    }
    return visit(parse(text));
}

export function sample(source, surface, a, radius, b = 0) {
    const f = formula(source,surface,b);
    const n = surface ? 64 : 1000;
    const x = Array.from({length:n+1}, (_,i) => radius * (2*i-n)/n);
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
