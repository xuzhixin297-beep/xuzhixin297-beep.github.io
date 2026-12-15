import { spaceTrace } from './math-space.js';

// Reuse the lab's parametric evaluator with both parameters in [−π, π].
export const models = {
    torus: '((2+cos(v))*cos(u), (2+cos(v))*sin(u), sin(v))',
    sphere: '(2*cos(v/2)*cos(u), 2*cos(v/2)*sin(u), 2*sin(v/2))',
    mobius: '((2+v/4*cos(u/2))*cos(u), (2+v/4*cos(u/2))*sin(u), v/4*sin(u/2))',
    helicoid: '(v*cos(u), v*sin(u), u/2)'
};

export function surfaceState(value) {
    const state = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const {model, slice, height} = state;
    return {
        model: typeof model === 'string' && Object.hasOwn(models,model) ? model : 'rows',
        slice: slice === true,
        height: Number.isFinite(height) && Math.abs(height)<=1e6 ? height : 0
    };
}

export function parametricSurface(model) {
    const trace = spaceTrace('parametric3',models[model],0,0,Math.PI,'#14746c');
    return {...trace,colorscale:'Viridis',opacity:.88};
}

// implicitSurface stores a cubic scalar field with z varying fastest. Interpolate
// adjacent layers, then contour the residual at zero just like a height field.
function implicitLayer({x,y,z,value},height) {
    const n = Math.round(Math.cbrt(value.length));
    if (height<z[0] || height>z[n-1]) return null;
    const index = (height-z[0])/(z[n-1]-z[0])*(n-1);
    const k = Math.min(n-2,Math.floor(index)), f = index-k;
    const axis = Array.from({length:n},(_,i)=>i);
    return {
        x:axis.map(i=>x[i*n*n]), y:axis.map(j=>y[j*n]),
        z:axis.map(j=>axis.map(i=>{
            const p = (i*n+j)*n+k;
            return (1-f)*value[p]+f*value[p+1];
        }))
    };
}

export function sectionAt(surfaces,height) {
    const segments = [], points = [];
    let radius = 0, low = Infinity, high = -Infinity, coincident = false;
    function triangle(a,b,c) {
        if (!a || !b || !c) return;
        const hits = [];
        function edge(p,q) {
            if (p[2]===0) hits.push(p);
            else if (q[2]!==0 && (p[2]<0)!==(q[2]<0)) {
                const f = p[2]/(p[2]-q[2]);
                hits.push([p[0]+f*(q[0]-p[0]),p[1]+f*(q[1]-p[1])]);
            }
        }
        edge(a,b); edge(b,c); edge(c,a);
        if (hits.length===2) segments.push(hits);
        else if (hits.length===1) points.push(hits[0]);
    }
    for (const surface of surfaces) {
        const implicit = surface.type==='isosurface';
        if (implicit) {
            low = Math.min(low,surface.z[0]); high = Math.max(high,surface.z.at(-1));
            radius = Math.max(radius,Math.abs(surface.x[0]));
        }
        const grid = implicit ? implicitLayer(surface,height) : surface;
        if (!grid) continue;
        const {x,y,z} = grid;
        const parametric = Array.isArray(x[0]);
        let prev;
        for (let j=0; j<z.length; j++) {
            const row = z[j].map((v,i)=>{
                if (!Number.isFinite(v)) return null;
                const u = parametric ? x[j][i] : x[i], w = parametric ? y[j][i] : y[j];
                radius = Math.max(radius,Math.abs(u),Math.abs(w));
                if (!implicit) { low = Math.min(low,v); high = Math.max(high,v); }
                const d = implicit ? v : v-height;
                return [u,w,Math.abs(d)<=1e-14*Math.max(1,Math.abs(v)) ? 0 : d];
            });
            if (prev) for (let i=1; i<row.length; i++) {
                // At a saddle, three zero vertices can be two intersecting edges,
                // not a flat patch. Split through the nonzero corner instead.
                const a=prev[i-1], b=prev[i], c=row[i], d=row[i-1];
                if (a?.[2]===0 && c?.[2]===0 && (b?.[2]===0 || d?.[2]===0)) {
                    if (b?.[2]===0 && d?.[2]===0) coincident=true;
                    else { triangle(a,b,d); triangle(b,c,d); }
                } else { triangle(a,b,c); triangle(a,c,d); }
            }
            prev = row;
        }
    }
    // Discard single-vertex contacts already represented by a segment.
    const key = p=>`${p[0]},${p[1]}`;
    const ends = new Set(segments.flat().map(key));
    const isolated = new Map(points.filter(p=>!ends.has(key(p))).map(p=>[key(p),p]));
    return {segments,points:[...isolated.values()],coincident,radius:radius||1,low,high,height};
}

export function sectionTraces({segments,points,radius,height}) {
    const axis = [-radius,radius];
    const traces = [{type:'surface',x:axis,y:axis,z:[[height,height],[height,height]],
        colorscale:[[0,'#38bdf8'],[1,'#38bdf8']],opacity:.22,showscale:false,hoverinfo:'skip'}];
    const color = '#ff672b';
    if (segments.length) {
        const x=[],y=[],z=[];
        for (const [a,b] of segments) {
            x.push(a[0],b[0],null); y.push(a[1],b[1],null); z.push(height,height,null);
        }
        traces.push({type:'scatter3d',mode:'lines',x,y,z,connectgaps:false,line:{color,width:6},hoverinfo:'skip'});
    }
    if (points.length) traces.push({type:'scatter3d',mode:'markers',x:points.map(p=>p[0]),y:points.map(p=>p[1]),
        z:points.map(()=>height),marker:{color,size:5},hoverinfo:'skip'});
    return traces;
}
