// Bounded searches for isolated zeros, not symbolic solutions. Keep the sampling
// and refinement budgets independent of the viewport size and expression cost.
const finite = Number.isFinite;
const abs = Math.abs;
const limit = 64;
const clamp = (x,r) => Math.max(-r,Math.min(r,x));

// A sign flip alone may be a pole or jump. Require a small residual relative
// to nearby values, so multiplying an equation by a small constant is harmless.
function zero(value,neighbors) {
    const scale = Math.max(0,...neighbors.filter(finite).map(abs));
    return finite(value) && abs(value)<=scale*1e-8;
}

// Locate the last representable in-domain coordinate. A square-root zero
// needs much finer position accuracy than an ordinary residual minimum.
function domainEdge(at,inside,outside) {
    for (let i=0;i<60;i++) {
        const mid=(inside+outside)/2;
        if (mid===inside || mid===outside) break;
        if (finite(at(mid))) inside=mid; else outside=mid;
    }
    return inside;
}

export function roots(f,r) {
    if (!finite(r) || r<0) return [];
    if (!r) return f(0,0)===0 ? [0] : [];
    const n = 512, step = r/(n/2), result = [];
    const at = x => f(x,0);
    const values = Array.from({length:n+1},(_,i)=>at((i-n/2)*step));
    let budget = 96;
    function add(x) {
        const near = [at(clamp(x-step/4,r)),at(clamp(x+step/4,r))];
        const value=at(x);
        // Approaching an excluded endpoint is not evidence of a root.
        if (value!==0 && (!finite(at(x-r*1e-9)) || !finite(at(x+r*1e-9)))) return;
        if (!zero(value,near) || near.every(v=>v===0)) return;
        if (!result.some(u=>abs(x-u)<r*1e-7)) result.push(x);
    }
    for (let i=0; i<=n && result.length<limit && budget>0; i++) {
        const x = (i-n/2)*step, v = values[i], a = values[i-1], b = values[i+1];
        if (!finite(v)) continue;
        if (v===0) {
            if (a!==0 && b!==0) add(x);
            continue;
        }
        for (const offset of [-1,1]) {
            const j=i+offset;
            if (j>=0 && j<=n && !finite(values[j]) && budget>0) {
                budget--;
                add(domainEdge(at,x,(j-n/2)*step));
            }
        }
        if (finite(b) && b!==0 && (v<0)!==(b<0)) {
            budget--;
            let lo=x, hi=clamp(x+step,r);
            for (let k=0;k<50;k++) {
                const mid=(lo+hi)/2, m=at(mid);
                if (!finite(m) || m===0) { lo=hi=mid; break; }
                if ((m<0)===(v<0)) lo=mid; else hi=mid;
            }
            add((lo+hi)/2);
        }
        // Even multiplicity roots have no sign change. Minimize |f| in a
        // sampled valley, including one-sided valleys at the domain edges.
        if (finite(a) && (abs(a)<=abs(v) || (a<0)!==(v<0))) continue;
        if (finite(b) && (abs(b)<abs(v) || (b<0)!==(v<0))) continue;
        if (!finite(a) && !finite(b)) continue;
        budget--;
        let lo=clamp(x-step,r), hi=clamp(x+step,r);
        for (let k=0;k<56;k++) {
            const t=(hi-lo)/3, left=abs(at(lo+t)), right=abs(at(hi-t));
            if (!finite(left) && !finite(right)) break;
            if (!finite(right) || left<=right) hi-=t; else lo+=t;
        }
        add((lo+hi)/2);
    }
    return result.sort((a,b)=>a-b);
}

// One-sided differences at the box or function domain boundary.
function gradient(f,x,y,v,h,r) {
    function slope(a,b) {
        if (finite(a) && finite(b)) return (b-a)/(2*h);
        return finite(b) ? (b-v)/h : (v-a)/h;
    }
    return [slope(x-h>=-r ? f(x-h,y) : NaN,x+h<=r ? f(x+h,y) : NaN),
            slope(y-h>=-r ? f(x,y-h) : NaN,y+h<=r ? f(x,y+h) : NaN)];
}

function valid(f,x,y,h,r) {
    const v=f(x,y), d=r*1e-9;
    if (v!==0 && ![f(clamp(x-d,r),y),f(clamp(x+d,r),y),f(x,clamp(y-d,r)),f(x,clamp(y+d,r))].every(finite)) return false;
    return zero(v,[f(clamp(x-h,r),y),f(clamp(x+h,r),y),
                        f(x,clamp(y-h,r)),f(x,clamp(y+h,r))]);
}

// A singular Jacobian occurs both at tangencies and on shared curves. Probe
// along the tangent and project back onto one curve along its normal. If the
// second equation still vanishes there, do not emit samples of a continuum.
function isolated(f,g,x,y,r) {
    for (const curve of [f,g]) {
        const [a,b]=gradient(curve,x,y,curve(x,y),r*1e-6,r);
        const norm=Math.hypot(a,b);
        if (!norm || !finite(norm)) {
            // Squared residuals can have no normal anywhere on their zero set.
            // Probe coordinate and diagonal neighbors before accepting the hit.
            const h=r*0.001;
            for (const dx of [-h,0,h]) for (const dy of [-h,0,h]) {
                const u=x+dx, v=y+dy;
                if ((dx || dy) && abs(u)<=r && abs(v)<=r && valid(f,u,v,h,r) && valid(g,u,v,h,r)) return false;
            }
            continue;
        }
        const nx=a/norm, ny=b/norm;
        for (const t of [-r*0.001,r*0.001]) {
            let u=x-ny*t, v=y+nx*t;
            for (let i=0;i<6;i++) {
                if (abs(u)>r || abs(v)>r) break;
                const d=curve(u,v)/norm;
                if (!finite(d) || abs(d)>abs(t)) break;
                if (abs(d)<r*1e-12) {
                    if (valid(f,u,v,r*0.001,r) && valid(g,u,v,r*0.001,r)) return false;
                    break;
                }
                u-=nx*d; v-=ny*d;
            }
        }
    }
    return true;
}

function refine(f,g,x,y,r,step) {
    let clipped=false;
    for (let i=0;i<32;i++) {
        const p=f(x,y), q=g(x,y);
        if (!finite(p) || !finite(q)) return;
        if (!p && !q) break;
        const [a,b]=gradient(f,x,y,p,r*1e-6,r);
        const [c,d]=gradient(g,x,y,q,r*1e-6,r);
        const det=a*d-b*c;
        if (!det) break;
        const dx=(b*q-d*p)/det, dy=(c*p-a*q)/det;
        const scale=Math.max(1,abs(dx)/(2*step),abs(dy)/(2*step));
        let u=clamp(x+dx/scale,r), v=clamp(y+dy/scale,r);
        // Keep the in-domain component of a Newton step (e.g. y=0) while
        // clipping the other coordinate to the edge of a square-root domain.
        const outside=[f,g].find(curve=>!finite(curve(u,v)));
        if (outside) {
            if (clipped) break;
            clipped=true;
            if (finite(outside(x,v))) u=domainEdge(t=>outside(t,v),x,u);
            else if (finite(outside(u,y))) v=domainEdge(t=>outside(u,t),y,v);
            else return;
        }
        if (Math.max(abs(u-x),abs(v-y))<r*1e-12) { x=u; y=v; break; }
        x=u; y=v;
    }
    if (valid(f,x,y,step/4,r) && valid(g,x,y,step/4,r) && isolated(f,g,x,y,r)) return {x,y};
}

// Local normals are unreliable at cusps, endpoints and repeated factors.
// Compare the entire sampled domain before refining individual candidates.
// Normalize by the largest pair to avoid overflow in cross-products.
function proportional(grid) {
    let a=0, b=0;
    for (const row of grid) for (const [p,q] of row) {
        if (finite(p)!==finite(q)) return false;
        if (!finite(p)) continue;
        if ((p===0)!==(q===0)) return false;
        if (abs(p)>abs(a)) { a=p; b=q; }
    }
    if (!a) return true;
    for (const row of grid) for (const [p,q] of row) {
        if (!finite(p)) continue;
        const u=p/a, v=q/b;
        if (!finite(v) || abs(u-v)>32*Number.EPSILON*Math.max(abs(u),abs(v))) return false;
    }
    return true;
}

export function intersections(f,g,r) {
    if (!finite(r) || r<0) return [];
    if (!r) return f(0,0)===0 && g(0,0)===0 ? [{x:0,y:0}] : [];
    const n=32, step=r/(n/2), result=[];
    const axis=Array.from({length:n+1},(_,i)=>(i-n/2)*step);
    const grid=axis.map(y=>axis.map(x=>[f(x,y),g(x,y)]));
    if ([0,1].some(k=>grid.every(row=>row.every(pair=>!finite(pair[k]) || pair[k]===0)))) return [];
    if (proportional(grid)) return [];
    const seeds=[];
    // Newton steps can leave the domain at a one-sided zero (e.g. sqrt).
    // Reuse exact hits before trying interior seeds, under the same budget.
    for (let j=0;j<=n;j++) for (let i=0;i<=n;i++) {
        const [p,q]=grid[j][i];
        if (p===0 && q===0) seeds.push({x:axis[i],y:axis[j],score:-1});
    }
    for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
        const corners=[grid[j][i],grid[j][i+1],grid[j+1][i],grid[j+1][i+1]];
        // Prefer cells crossed by both contours, then nearby cells to catch
        // tangencies just outside a sampled contour or on a grid line.
        let score=0;
        for (let k=0;k<2;k++) {
            const v=corners.map(pair=>pair[k]).filter(finite);
            const lo=Math.min(...v), hi=Math.max(...v);
            if (lo===hi || !v.length) { score=Infinity; break; }
            score+=Math.max(0,lo,-hi)/(hi-lo);
        }
        if (score<=0.5) seeds.push({x:axis[i]+step/2,y:axis[j]+step/2,score});
    }
    seeds.sort((a,b)=>a.score-b.score);
    for (const seed of seeds.slice(0,80)) {
        const p=refine(f,g,seed.x,seed.y,r,step);
        if (p && !result.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<r*1e-6)) result.push(p);
        if (result.length===limit) break;
    }
    return result.sort((a,b)=>a.x-b.x || a.y-b.y);
}
