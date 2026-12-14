import { slope, integral } from './math-lab.js';
import { roots } from './math-solver.js';

const finite = Number.isFinite;
const {abs,max,min} = Math;

// Compare independent one-sided estimates: a symmetric stencil alone would
// report zero second derivative at the join of x*abs(x).
function second(f,x,y) {
    const h = 0.001*max(1,abs(x));
    const side = d => (f(x+2*d)-2*f(x+d)+y)/(d*d);
    const estimate = d => 2*side(d/2)-side(d);
    const l=estimate(-h), r=estimate(h), fine=(estimate(-h/2)+estimate(h/2))/2;
    const tolerance=0.0001*max(1,abs(l),abs(r));
    if (![l,r,fine].every(finite) || max(abs(l-r),abs(fine-(l+r)/2))>tolerance) return null;
    // Do not draw huge circles from roundoff in a straight line.
    const noise=64*Number.EPSILON*max(abs(y),abs(f(x-h)),abs(f(x+h)))/(h*h);
    return abs(fine)<=noise ? (noise<0.0001 ? 0 : null) : fine;
}

export function probeAt(f,x,from) {
    const y=f(x), d1=finite(y) ? slope(f,x) : null;
    const d2=finite(d1) ? second(f,x,y) : null;
    const curvature=finite(d2) ? abs(d2)/Math.hypot(1,d1)**3 : null;
    let circle=null;
    if (curvature) {
        const k=(1+d1*d1)/d2, cx=x-d1*k, cy=y+k, radius=1/curvature;
        if ([cx,cy,radius].every(finite)) circle={cx,cy,radius};
    }
    const area=finite(from) && finite(y) ? integral(f,from,x) : null;
    return {x,y,d1,d2,curvature,circle,area};
}

// Bisect only suspicious intervals. A genuine jump retains its size as the
// interval shrinks; a steep continuous segment normally does not.
function gap(f,l,r) {
    const size=(a,b)=>finite(a) && finite(b) ? abs(a-b) : Infinity;
    let a=f(l), b=f(r);
    const original=size(a,b), scale=max(1,finite(a)?abs(a):0,finite(b)?abs(b):0);
    for (let i=0;i<32;i++) {
        const m=(l+r)/2, v=f(m);
        if ((!finite(a) && finite(v)) || (finite(a) && (!finite(v) || size(a,v)>size(v,b)))) { r=m; b=v; }
        else { l=m; a=v; }
    }
    if (max(finite(a)?abs(a):0,finite(b)?abs(b):0)>scale*100) return {kind:'pole',x:(l+r)/2};
    if (!finite(a) || !finite(b) || size(a,b)>original*0.1) return {kind:'gap',x:(l+r)/2};
}

// Extrapolation only. Require shrinking residuals and rule out an already
// coincident line. Inspect both tails independently, outside the sample box.
function tail(f,d) {
    const ys=[1,2,4,8,16,32].map(i=>f(d*i));
    if (!ys.every(finite)) return;
    const slopes=ys.slice(1).map((v,i)=>(v-ys[i])/(d*2**i));
    const m=abs(slopes[4])<abs(slopes[2])*0.4 ? 0 : slopes[4];
    const intercepts=ys.map((y,i)=>y-m*d*2**i);
    const changes=intercepts.slice(1).map((b,i)=>abs(b-intercepts[i]));
    if (!(changes[0]>1e-10 && changes[1]<changes[0]*0.8 && changes[2]<changes[1]*0.8 && changes[3]<changes[2]*0.8)) return;
    const b=intercepts[5];
    if (changes[3]<0.002*max(1,abs(b))) return {kind:'tail',direction:Math.sign(d),m,b};
}

export function features(f,lo,hi,others=[]) {
    if (!finite(hi-lo) || hi<=lo) return [];
    const n=512, h=(hi-lo)/n, center=(lo+hi)/2, radius=(hi-lo)/2;
    const xs=Array.from({length:n+1},(_,i)=>lo+i*h), ys=xs.map(x=>f(x));
    const found=[];
    function add(item) {
        if (!item || found.length>=160) return;
        if (item.kind!=='tail' && found.some(p=>p.kind===item.kind && p.id===item.id && abs(p.x-item.x)<h*0.01)) return;
        found.push(item);
    }
    function zeros(g,kind,id) {
        for (const u of roots(v=>g(center+v),radius)) {
            const x=center+u, y=f(x);
            if (finite(y)) add({kind,id,x,y});
        }
    }
    zeros(f,'zero');
    if (lo<=0 && hi>=0 && finite(f(0)) && f(0)!==0) add({kind:'intercept',x:0,y:f(0)});
    const bend=x=>f(x+h)-2*f(x)+f(x-h);
    let budget=128;
    for (let i=0;i<n && budget>0;i++) {
        const x=xs[i], a=ys[i-1], b=ys[i], c=ys[i+1], d=ys[i+2];
        if (!finite(b) && !finite(c)) continue;
        const jump=abs(b-c);
        if (!finite(b) || !finite(c) || (jump>0 && (jump>3*min(abs(a-b),abs(c-d)) || b*c<0))) {
            budget--;
            add(gap(f,x,x+h));
        }
        if (![a,b,c].every(finite)) continue;
        const sign=b<=a && b<c ? 1 : b>=a && b>c ? -1 : 0;
        if (sign) {
            budget--;
            let l=x-h,r=x+h;
            for (let k=0;k<52;k++) {
                const t=(r-l)/3;
                if (sign*f(l+t)<sign*f(r-t)) r-=t; else l+=t;
            }
            const u=(l+r)/2, y=f(u), near=[f(u-h/8),f(u+h/8)];
            if (near.every(finite) && abs(y)>100*max(1,...near.map(abs)) && abs(f(u+h*1e-4))>10*max(1,...near.map(abs))) {
                add({kind:'pole',x:u});
            } else if (finite(y) && near.every(v=>finite(v) && sign*(v-y)>0) &&
                abs(f(u+h*1e-6)-f(u-h*1e-6))<max(...near.map(v=>abs(v-y)))) {
                add({kind:sign>0?'min':'max',x:u,y});
            }
        }
        const left=a-2*b+c, right=b-2*c+d;
        if (!finite(right) || !(left*right<0 || (left===0 && right*bend(x-h)<0))) continue;
        if (max(abs(left),abs(right))<1e-12*max(abs(a),abs(b),abs(c))) continue;
        budget--;
        let l=x,r=x+h;
        for (let k=0;k<32;k++) {
            const mid=(l+r)/2;
            if (bend(mid)*left>0) l=mid; else r=mid;
        }
        const u=(l+r)/2, {y,d2}=probeAt(f,u);
        if (finite(d2) && abs(d2)<0.05*max(abs(left),abs(right))/(h*h) && bend(u-h)*bend(u+h)<0) add({kind:'inflection',x:u,y});
    }
    const far=max(32,abs(lo),abs(hi))*4;
    add(tail(f,-far)); add(tail(f,far));
    for (const {id,fn} of others) {
        if (found.length>=160) break;
        zeros(x=>f(x)-fn(x),'cross',id);
    }
    return found.filter(p=>!finite(p.y) || !found.some(q=>(q.kind==='pole' || q.kind==='gap') && abs(q.x-p.x)<h*0.001 && p.kind!=='zero' && p.kind!=='cross'));
}
