import { formulaTree } from './math-lab.js';

const maxDegree = 20;
const limit = 1n << 192n;
function unsupported() { throw Error('unsupported'); }
function abs(n) { return n < 0n ? -n : n; }
function gcd(a,b) {
    while (b) [a,b] = [b,a%b];
    return abs(a);
}

// Reduced rationals, positive denominator. Bound intermediate growth even for
// nested powers of constants (where the polynomial degree never increases).
function rational(n,d=1n) {
    if (!d) unsupported();
    const g = gcd(n,d) * (d < 0n ? -1n : 1n);
    n /= g; d /= g;
    if (abs(n) >= limit || d >= limit) unsupported();
    return {n,d};
}
const zero = rational(0n), one = rational(1n);
const neg = a => rational(-a.n,a.d);
const add = (a,b) => rational(a.n*b.d+b.n*a.d,a.d*b.d);
const mul = (a,b) => rational(a.n*b.n,a.d*b.d);
const show = a => a.d === 1n ? String(a.n) : `${a.n}/${a.d}`;

// Dense coefficients in ascending degree, with [zero] the unique zero form.
function trim(p) {
    while (p.length > 1 && !p.at(-1).n) p.pop();
    return p;
}
function sum(p,q) {
    return trim(Array.from({length:Math.max(p.length,q.length)},(_,i)=>add(p[i] ?? zero,q[i] ?? zero)));
}
function product(p,q) {
    if (p.length+q.length-2 > maxDegree) unsupported();
    const out = Array(p.length+q.length-1).fill(zero);
    p.forEach((a,i)=>q.forEach((b,j)=>{ out[i+j] = add(out[i+j],mul(a,b)); }));
    return trim(out);
}

function parsePolynomial(text, quotient=false) {
    if (!text.trim() || /[^0-9x.()+*/^ \t-]|\b0x\d|\*\*/.test(text)) unsupported();
    const tree = formulaTree(text,false);
    // mathjs/number rounds literals. Recover their original base-10 digits in
    // tree order instead of converting the rounded values back to fractions.
    const digits = text.match(/\d+(?:\.\d*)?|\.\d+/g) ?? [];
    let index = 0;
    function visit(node,depth=0) {
        if (depth > 32) unsupported();
        if (node.isConstantNode) {
            const token = digits[index++];
            if (!token || Number(token) !== node.value) unsupported();
            const decimals = token.split('.')[1]?.length ?? 0;
            return [rational(BigInt(token.replace('.','')),10n**BigInt(decimals))];
        }
        if (node.isSymbolNode && node.name === 'x') return [zero,one];
        if (node.isParenthesisNode) return visit(node.content,depth+1);
        if (!node.isOperatorNode) unsupported();
        const [p,q] = node.args.map(arg=>visit(arg,depth+1));
        switch (node.fn) {
            case 'unaryPlus': return p;
            case 'unaryMinus': return p.map(neg);
            case 'add': return sum(p,q);
            case 'subtract': return sum(p,q.map(neg));
            case 'multiply': return product(p,q);
            case 'divide': {
                if (q.length !== 1) unsupported();
                const inverse = rational(q[0].d,q[0].n);
                return p.map(a=>mul(a,inverse));
            }
            case 'pow': {
                const {n,d} = q[0];
                if (q.length !== 1 || d !== 1n || n < 0n || n > maxDegree) unsupported();
                let out = [one];
                for (let i=0; i<n; i++) out = product(out,p);
                return out;
            }
            default: unsupported();
        }
    }
    let root = tree, depth = 0;
    while (quotient && root.isParenthesisNode) {
        root = root.content;
        depth++;
    }
    const split = quotient && root.isOperatorNode && root.fn === 'divide';
    const p = split ? visit(root.args[0],depth+1) : visit(root,depth);
    const q = split ? visit(root.args[1],depth+1) : [one];
    if (index !== digits.length) unsupported();
    return quotient ? [p,q] : p;
}

// Use the first nonzero derivative at the point, cancelling the same
// factorial on both sides. No numerical sampling or tolerance is involved.
function derivative(p) {
    return p.length === 1 ? [zero] : p.slice(1).map((a,i)=>mul(a,rational(BigInt(i+1))));
}
export function polynomialLimit(body,at) {
    try {
        if (typeof body !== 'string' || body.length > 160 ||
            !(Number.isSafeInteger(at) || (typeof at === 'string' && /^[+-]?\d{1,58}$/.test(at)))) unsupported();
        const x = rational(BigInt(at));
        const value = p => p.reduceRight((acc,a)=>add(mul(acc,x),a),zero);
        let [p,q] = parsePolynomial(body.replaceAll('−','-').replaceAll('×','*'),true);
        for (;;) {
            const a = value(p), b = value(q);
            if (b.n) return show(rational(a.n*b.d,a.d*b.n));
            if (a.n || q.length === 1) unsupported();
            p = derivative(p); q = derivative(q);
        }
    } catch {
        throw Error('unsupported');
    }
}

function format(p) {
    let out = '';
    for (let i=p.length-1; i>=0; i--) {
        const a = p[i];
        if (!a.n) continue;
        out += a.n < 0n ? '-' : out ? '+' : '';
        if (!i || abs(a.n) !== a.d) out += show(a.n < 0n ? neg(a) : a) + (i ? '*' : '');
        if (i) out += i === 1 ? 'x' : `x^${i}`;
    }
    return out || '0';
}

// Exact integer square root via Newton iteration. Trial division is only
// cosmetic: any large unextracted square factors stay inside the radical.
function radical(n) {
    let scale = 1n;
    for (let k=2n; k<=1000n && k*k<=n; k++) {
        while (n%(k*k) === 0n) { scale *= k; n /= k*k; }
    }
    let r = n;
    while (r*r > n) r = (r+n/r)/2n;
    return r*r === n ? [scale*r,1n] : [scale,n];
}

// Trial divisors and their complements only. A missed factor is safe: we
// reject any residual above degree two, never report a partial solution.
function divisors(n) {
    const small = [], large = [];
    for (let i=1n; i<=4096n && i*i<=n; i++) {
        if (n%i) continue;
        small.push(i);
        if (i*i !== n) large.push(n/i);
    }
    return small.concat(large.reverse());
}

// All nonzero rational roots of the original primitive polynomial remain
// candidates after deflation. Enumerate once, budgeting even non-coprime pairs.
function* candidates(p) {
    let d = 1n;
    for (const a of p) {
        d = d/gcd(d,a.d)*a.d;
        if (d >= limit) unsupported();
    }
    const ints = p.map(a=>a.n*(d/a.d));
    const content = ints.reduce(gcd);
    const tops = divisors(abs(ints[0])/content), bottoms = divisors(abs(ints.at(-1))/content);
    let budget = 1024;
    for (const n of tops) for (const den of bottoms) {
        if (budget-- === 0) unsupported();
        if (gcd(n,den) !== 1n || n >= limit || den >= limit) continue;
        // Test den^degree * P(±n/den) on integers first. A non-root's
        // Horner intermediates need not fit the 192-bit rational limit.
        for (const top of [n,-n]) {
            let value = ints.at(-1), scale = den;
            for (let i=ints.length-2; i>=0; i--) {
                value = value*top+ints[i]*scale;
                scale *= den;
            }
            if (!value) yield rational(top,den);
        }
    }
}

// Synthetic division by x-r, accepting only an exactly zero remainder.
function divideRoot(p,r) {
    const q = p.slice(1);
    for (let i=q.length-1; i>0; i--) q[i-1] = add(q[i-1],mul(q[i],r));
    return add(p[0],mul(q[0],r)).n ? null : q;
}

function decompose(p) {
    const values = [];
    while (p.length > 3 && !p[0].n) {
        values.push(zero);
        p = p.slice(1);
    }
    if (p.length > 3) {
        for (const r of candidates(p)) {
            let q;
            while (p.length > 3 && (q = divideRoot(p,r))) {
                values.push(r);
                p = q;
            }
            if (p.length === 3) break;
        }
        if (p.length > 3) unsupported();
    }
    const compare = (a,b) => a.n*b.d < b.n*a.d ? -1 : a.n*b.d > b.n*a.d ? 1 : 0;
    const finish = (residual=null) => ({values:values.sort(compare).map(show),residual});
    const [c,b,a] = p;
    if (!a) {
        if (b) values.push(rational(-c.n*b.d,c.d*b.n));
        return finish();
    }
    // Clear denominators and normalize sign so the minus branch comes first.
    let A = a.n*b.d*c.d, B = b.n*a.d*c.d, C = c.n*a.d*b.d;
    const g = gcd(gcd(A,B),C) * (A < 0n ? -1n : 1n);
    A /= g; B /= g; C /= g;
    const delta = B*B-4n*A*C;
    if (delta < 0n) return finish(p);
    const [k,n] = radical(delta);
    if (n === 1n) {
        values.push(rational(-B-k,2n*A),rational(-B+k,2n*A));
        return finish();
    }
    const h = gcd(gcd(B,k),2n*A), d = 2n*A/h;
    const term = (k === h ? '' : `${k/h}*`) + `sqrt(${n})`;
    const [lower,upper] = ['-','+'].map(sign=>{
        const top = B ? `${-B/h}${sign}${term}` : sign === '-' ? '-'+term : term;
        return d === 1n ? top : (B ? `(${top})` : top) + `/${d}`;
    });
    // Compare 2*A*x+B with ±sqrt(delta) by sign and squared magnitude.
    const groups = [[],[],[]];
    for (const r of values.sort(compare)) {
        const t = 2n*A*r.n+B*r.d;
        groups[t*t < delta*r.d*r.d ? 1 : t < 0n ? 0 : 2].push(show(r));
    }
    return {values:[...groups[0],lower,...groups[1],upper,...groups[2]]};
}

function factor(p) {
    if (p.length < 3) return format(p);
    const {values,residual} = decompose(p);
    if (!values.length) return format(p);
    const counts = new Map();
    for (const v of values) counts.set(v,(counts.get(v) ?? 0)+1);
    const factors = Array.from(counts,([v,count])=>{
        let term = 'x';
        if (v !== '0') {
            if (/^-?[^+\-]+$/.test(v)) term = v.startsWith('-') ? `(x+${v.slice(1)})` : `(x-${v})`;
            else term = `(x-(${v}))`;
        }
        return count === 1 ? term : `${term}^${count}`;
    });
    if (residual) return [...factors,`(${format(residual)})`].join('*');
    const a = show(p.at(-1));
    return (a === '1' ? '' : a === '-1' ? '-' : a+'*') + factors.join('*');
}

export function polynomial(op,body) {
    try {
        if (typeof body !== 'string' || body.length > 160) unsupported();
        const sides = body.replaceAll('−','-').replaceAll('×','*').split('=');
        if (sides.length > (op === 'solve' ? 2 : 1)) unsupported();
        let p = parsePolynomial(sides[0]);
        if (op === 'solve') {
            if (sides.length === 2) p = sum(p,parsePolynomial(sides[1]).map(neg));
            if (p.length === 1 && !p[0].n) return 'all';
            const values = [...new Set(decompose(p).values)];
            return values.length ? 'x = '+values.join(', ') : 'none';
        }
        let result;
        switch (op) {
            case 'factor': result = factor(p); break;
            case 'simplify': case 'expand': result = format(p); break;
            case 'diff': result = format(derivative(p)); break;
            case 'integrate': result = format([zero,...p.map((a,i)=>rational(a.n,a.d*BigInt(i+1)))]); break;
            default: unsupported();
        }
        if (result.length > 160) unsupported();
        return result;
    } catch {
        throw Error('unsupported');
    }
}
