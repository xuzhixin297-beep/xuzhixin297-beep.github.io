import { integral, slope } from './math-lab.js';

const finite = Number.isFinite;
export const methods = ['left','right','midpoint','trapezoid'];
export const modes = ['off','riemann','secant','taylor'];
export const limits = { row:[1,1000], n:[1,128], order:[0,6], from:[-1e4,1e4], to:[-1e4,1e4], center:[-1e4,1e4], h:[-10,10] };

export function calculusState(value) {
    const state = { mode:'off', method:'midpoint', row:1, from:0, to:2, n:8, center:0, h:1, order:3 };
    if (!value || typeof value !== 'object' || Array.isArray(value)) return state;
    if (modes.includes(value.mode)) state.mode=value.mode;
    if (methods.includes(value.method)) state.method=value.method;
    for (const [key,[min,max]] of Object.entries(limits)) {
        const number=value[key];
        if (!finite(number) || number<min || number>max) continue;
        if (['row','n','order'].includes(key) && !Number.isInteger(number)) continue;
        state[key]=number;
    }
    return state;
}

export function riemann(f,from,to,n,method) {
    if (!Number.isInteger(n) || n<1 || n>limits.n[1] || !methods.includes(method) || !finite(to-from)) return null;
    const dx=(to-from)/n, x=[], y=[];
    const sums={left:0,right:0,midpoint:0,trapezoid:0};
    let a=from, left=f(a);
    for (let i=1;i<=n;i++) {
        const b=i===n ? to : ((n-i)*from+i*to)/n;
        const right=f(b), midpoint=f(((n-i+.5)*from+(i-.5)*to)/n);
        if (![left,right,midpoint].every(finite)) return null;
        const values={left,right,midpoint,trapezoid:(left+right)/2};
        for (const key of methods) sums[key]+=dx*values[key];
        const trap=method==='trapezoid';
        x.push(a,a,b,b,a,null);
        y.push(0,trap?left:values[method],trap?right:values[method],0,0,null);
        a=b; left=right;
    }
    if (!Object.values(sums).every(finite)) return null;
    return {x,y,sums,reference:integral(f,from,to)?.value ?? null};
}

export function secant(f,c,h) {
    const y=f(c), other=f(c+h);
    if (!finite(y) || !finite(other) || (h!==0 && c+h===c)) return null;
    const quotient=h===0 ? null : (other-y)/h;
    if (h!==0 && !finite(quotient)) return null;
    return {y,other,quotient,tangent:slope(f,c)};
}

// Interpolate on symmetric, dimensionless nodes; convert Newton differences
// to powers of (x-c) so coefficient k already includes the divisor k!.
function coefficients(f,c,h,order) {
    const nodes=[0,1,-1,2,-2,3,-3,4,-4,5,-5];
    const diff=nodes.map(i=>f(c+i*h));
    if (!diff.every(finite)) return null;
    const result=Array(order+1).fill(0), basis=[1];
    for (let i=0;i<nodes.length;i++) {
        for (let j=nodes.length-1;j>=i && i>0;j--) diff[j]=(diff[j]-diff[j-1])/(nodes[j]-nodes[j-i]);
        for (let k=0;k<basis.length;k++) result[k]+=diff[i]*basis[k];
        for (let k=Math.min(order,i+1);k>=0;k--) basis[k]=(basis[k-1]??0)-nodes[i]*(basis[k]??0);
    }
    return result.map((v,k)=>v/h**k);
}

export function taylor(f,c,order) {
    if (!Number.isInteger(order) || order<0 || order>limits.order[1] || !finite(c)) return null;
    if (!order) { const y=f(c); return finite(y)?[y]:null; }
    if (slope(f,c)===null) return null;
    // Refine for small domains or rapid variation. Reject unstable estimates.
    let previous=null;
    for (const step of [.125,.0625,.03125,.015625,.0078125,.00390625]) {
        const next=coefficients(f,c,step,order);
        if (next && previous && next.every((v,k)=>finite(v) && finite(previous[k]) && Math.abs(v-previous[k])<=1e-5*Math.max(1,Math.abs(v)))) return next;
        previous=next;
    }
    return null;
}

export function evaluateTaylor(coeffs,delta) {
    return coeffs.reduceRight((acc,v)=>acc*delta+v,0);
}
