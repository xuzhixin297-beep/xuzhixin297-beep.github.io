import { formulaTree } from './math-lab.js';
import { polynomial, polynomialLimit } from './math-polynomial.js';

export const commands = ['solve','factor','expand','simplify','diff','integrate','limit'];
function unsupported() { throw Error('unsupported'); }

// Homogeneous coordinates: (ax + by + c)/d. Only constant divisors are valid.
function linear(node) {
    if (node.isParenthesisNode) return linear(node.content);
    if (node.isConstantNode && Number.isSafeInteger(node.value)) return [0n,0n,BigInt(node.value),1n];
    if (node.isSymbolNode && node.name==='x') return [1n,0n,0n,1n];
    if (node.isSymbolNode && node.name==='y') return [0n,1n,0n,1n];
    if (!node.isOperatorNode) unsupported();
    let [u,v]=node.args.map(linear);
    if (!v) return node.op==='-' ? [-u[0],-u[1],-u[2],u[3]] : u;
    if (node.op==='+' || node.op==='-') {
        const sign=node.op==='+' ? 1n : -1n;
        return [...u.slice(0,3).map((n,i)=>n*v[3]+sign*v[i]*u[3]),u[3]*v[3]];
    }
    if (node.op==='*' && !u[0] && !u[1]) [u,v]=[v,u];
    if (v[0] || v[1]) unsupported();
    if (node.op==='/' && v[2]) [v[2],v[3]]=[v[3],v[2]];
    else if (node.op!=='*') unsupported();
    return [...u.slice(0,3).map(n=>n*v[2]),u[3]*v[3]];
}
function fraction(n,d) {
    if (d<0n) return fraction(-n,-d);
    let a=n<0n?-n:n,b=d;
    while (b) [a,b]=[b,a%b];
    return d===a ? String(n/a) : `${n/a}/${d/a}`;
}
function system(left,right) {
    const [[a,b,c],[d,e,f]]=[left,right].map(eq=>{
        const parts=eq.split('=');
        if (parts.length!==2 || !/^[0-9xy+*/() -]+$/.test(parts.join(''))) unsupported();
        return linear(formulaTree(`(${parts[0]})-(${parts[1]})`,true));
    });
    const det=a*e-b*d, x=b*f-c*e, y=c*d-a*f;
    if (!det) return x || y || (!a&&!b&&c) || (!d&&!e&&f) ? 'none' : 'infinite';
    return `x = ${fraction(x,det)}, y = ${fraction(y,det)}`;
}

// Bounded chain/product rules on the same scalar grammar as the graph.
function derivative(node) {
    if (node.isParenthesisNode) return derivative(node.content);
    if (node.isConstantNode || node.isSymbolNode) return node.name==='x'?'1':'0';
    if (!node.isOperatorNode && !node.isFunctionNode) unsupported();
    const [u,v]=node.args.map(n=>{
        while (n.isParenthesisNode) n=n.content;
        return '('+n.toString()+')';
    });
    const [du,dv]=node.args.map(derivative);
    const times=(a,b)=>a==='0'||b==='0'?'0':a==='1'?b:b==='1'?a:`(${a})*(${b})`;
    const sum=(a,b,op)=>b==='0'?a:a==='0'&&op==='+'?b:`(${a}${op}${b})`;
    if (node.isFunctionNode) {
        const rule={sin:`cos${u}`,cos:`-sin${u}`,exp:`exp${u}`,tan:`1/cos${u}^2`,ln:`1/${u}`,log:`1/${u}`,sqrt:`1/(2*sqrt${u})`}[node.name];
        if (!rule) unsupported();
        return times(rule,du);
    }
    if (!v) return node.op==='+'?du:`-(${du})`;
    switch (node.op) {
        case '+': case '-': return sum(du,dv,node.op);
        case '*': return sum(times(du,v),times(u,dv),'+');
        case '/': return `(${sum(times(du,v),times(u,dv),'-')})/${v}^2`;
        case '^': {
            const n=node.args[1].value;
            if (!Number.isSafeInteger(n) || n<1 || n>100) unsupported();
            return n===1 ? du : times(`${n}*${u}^${n-1}`,du);
        }
        default: unsupported();
    }
}

export function symbolic(text) {
    const match=/^([a-z]+)\s*\((.+)\)$/.exec(text);
    if (!match || !commands.includes(match[1]) || text.length>160 || /[{}#;\r\n]/.test(text)) unsupported();
    if (/\d\s+\d/.test(match[2])) unsupported();
    const op=match[1], input=match[2].replace(/\s+/g,'');
    const pair=/^\[([^,\[\]]+),([^,\[\]]+)\],\[x,y\]$/.exec(input);
    if (op==='solve' && pair) return system(pair[1],pair[2]);
    const body=['diff','integrate','solve'].includes(op)?input.replace(/,x$/,''):input;
    if (op==='limit') {
        // Leading Taylor terms at zero, including scaled arguments.
        const first=/^(?:sin\((-?\d+\*?)?x\)|\(exp\((-?\d+\*?)?x\)-1\))\/x,x,0$/.exec(body);
        const second=/^\(1-cos\((-?\d+\*?)?x\)\)\/x\^2,x,0$/.exec(body);
        const coefficient=s=>BigInt((s||'1').replace('*',''));
        if (first) return String(coefficient(first[1]||first[2]));
        if (second) return fraction(coefficient(second[1])**2n,2n);
        const parts=/^([^,]+),x,([+-]?\d+)$/.exec(body);
        if (!parts) unsupported();
        return polynomialLimit(parts[1],parts[2]);
    }
    if (body.includes(',') || (op!=='solve' && body.includes('='))) unsupported();
    if (op==='simplify') {
        const identity=/^(sin|cos)\((.+)\)\^2\+(sin|cos)\(\2\)\^2$/.exec(body);
        if (identity && identity[1]!==identity[3] && /^[xab0-9+*-]+$/.test(identity[2])) {
            formulaTree(identity[2],false);
            return '1';
        }
    }
    if (op==='integrate' && ['sin(x)','cos(x)','exp(x)'].includes(body)) return {'sin(x)':'-cos(x)','cos(x)':'sin(x)','exp(x)':'exp(x)'}[body];
    if (op==='diff' && /[a-z]{2,}|\b[ab]\b/.test(body)) {
        const result=derivative(formulaTree(body,false));
        formulaTree(result,false);
        return result;
    }
    return polynomial(op,body);
}
