import { formula } from './math-lab.js';

export const experiments = {
    implicit: { equation:'x^2+y^2=4', radius:4 },
    complex: { zr:2, zi:1, wr:0, wi:1 },
    probability: { trials:10, chance:0.5, low:4, high:6 },
    ode: { slope:'y-x', x0:0, y0:1, span:4 }
};
export const defaults = Object.assign({}, ...Object.values(experiments));
const within = (n,min,max) => Number.isFinite(n) && n>=min && n<=max;
function scalar(text,b) {
    if (typeof text!=='string' || !text.trim() || text.length>160 || /[=\r\n]/.test(text) || (b===undefined && /\b[ab]\b/.test(text))) throw Error('syntax');
    return formula(text,true,b);
}
function field({equation,radius},a=0,b) {
    if (!within(radius,.1,100)) throw Error('radius');
    if (typeof equation!=='string' || equation.length>160) throw Error('syntax');
    const sides = equation.split('=');
    if (sides.length>2) throw Error('syntax');
    const left = scalar(sides[0],b), right = scalar(sides[1] ?? '0',b);
    return (x,y) => left(x,y,a)-right(x,y,a);
}

// March square edges; refine sign changes and reject jumps across poles.
export function contour(state,a=0,b,fieldFn) {
    const f = fieldFn ?? field(state,a,b), r = state.radius, step = r/80;
    const segments = [];
    function crossing([x,y,a],[u,v,b]) {
        if ((a<0)===(b<0)) return null;
        const limit = Math.max(Math.abs(a),Math.abs(b));
        for (let k=0;k<12;k++) {
            const X=(x+u)/2, Y=(y+v)/2, z=f(X,Y);
            if (!Number.isFinite(z)) return null;
            if ((a<0)===(z<0)) { x=X; y=Y; a=z; }
            else { u=X; v=Y; b=z; }
        }
        if (Math.min(Math.abs(a),Math.abs(b))>limit*.01) return null;
        return Math.abs(a)<Math.abs(b) ? [x,y] : [u,v];
    }
    const row = y => Array.from({length:241},(_,i)=>{
        const x=(i-120)*step;
        return [x,y,f(x,y)];
    });
    let prev=row(-r);
    for (let j=-79;j<=80;j++) {
        const next=row(j*step);
        for (let i=0;i<240;i++) {
            const corners=[prev[i],prev[i+1],next[i+1],next[i]];
            if (!corners.every(p=>Number.isFinite(p[2]))) continue;
            const hits=corners.map((p,k)=>crossing(p,corners[(k+1)%4])).filter(Boolean);
            if (hits.length===4) {
                const center=f((i-119.5)*step,(j-.5)*step);
                if ((center<0)!==(corners[0][2]<0)) hits.unshift(hits.pop());
                segments.push(hits.splice(2));
            }
            if (hits.length===2) segments.push(hits);
        }
        prev=next;
    }
    return segments;
}

export function multiply({zr,zi,wr,wi}) {
    if (![zr,zi,wr,wi].every(n=>within(n,-20,20))) throw Error('matrix');
    return [zr*wr-zi*wi,zr*wi+zi*wr];
}

export function binomial({trials:n,chance:p,low,high}) {
    if (![n,low,high].every(Number.isInteger) || !within(n,1,100) || !within(p,0,1) || !within(low,0,high) || high>n) throw Error('probability');
    // Convolve Bernoulli trials in reverse order, including p=0 and p=1.
    const mass=Array(n+1).fill(0);
    mass[0]=1;
    for (let i=1;i<=n;i++) for (let k=i;k>=0;k--) mass[k]=mass[k]*(1-p)+(mass[k-1]??0)*p;
    return { mass, mean:n*p, sd:Math.sqrt(n*p*(1-p)), probability:Math.min(1,mass.slice(low,high+1).reduce((a,b)=>a+b,0)) };
}

function derivative({slope,x0,y0,span}) {
    if (![x0,y0].every(n=>within(n,-100,100)) || !within(span,.1,20)) throw Error('span');
    const f=scalar(slope);
    if (!Number.isFinite(f(x0,y0,0))) throw Error('initial');
    return (x,y)=>f(x,y,0);
}
export function solve(state) {
    const {x0,y0,span}=state, f=derivative(state);
    const points=Array(1001).fill(null);
    points[500]=[x0,y0];
    for (const direction of [-1,1]) {
        const h=direction*span/500;
        let y=y0;
        for (let i=0;i<500;i++) {
            const x=x0+i*h;
            const a=f(x,y), b=f(x+h/2,y+h*a/2), c=f(x+h/2,y+h*b/2), d=f(x+h,y+h*c);
            y+=h*(a+2*b+2*c+d)/6;
            if (![a,b,c,d,y].every(Number.isFinite) || Math.abs(y-y0)>100*span) break;
            points[500+direction*(i+1)]=[x0+(i+1)*h,y];
        }
    }
    return {points,f};
}
export function validateExperiments(state) {
    field(state); multiply(state); binomial(state); derivative(state);
}
