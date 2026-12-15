import { natural, vectorEnds } from './math-input.js';
import { formula } from './math-lab.js';

export const spaceExamples = {
    vector3: '(3, a, 2)',
    line3: '(0, a, 1); (1, 1, -0.5)',
    plane3: '1, 2, 3, a',
    parametric3: '(u, v, sin(u+a)*cos(v+b))',
    spherical: '3+sin(3*θ+a)*sin(φ)^2',
    cylindrical: '2+0.5*cos(4*θ+z+b)'
};

export const spaceHints = {
    vector3: 'vec((1,2,0),(3,a,2)) · (x,y,z)',
    line3: '(1+t,2-t,3t) · (x₀,y₀,z₀); (dx,dy,dz)',
    plane3: 'A,B,C,D · Ax+By+Cz=D',
    parametric3: '(x(u,v), y(u,v), z(u,v)) · u,v ∈ [−r,r]',
    spherical: 'ρ(θ,φ) · θ ∈ [0,2π], φ ∈ [0,π]',
    cylindrical: 'ρ(θ,z) · θ ∈ [0,2π], z ∈ [−r,r]'
};

function tuple(text, count) {
    let source = text.trim();
    // Strip a tuple wrapper, but keep separate parentheses in (a+b),2,(a-b).
    let depth = 0;
    if (source.startsWith('(')) {
        for (let i=0; i<source.length; i++) {
            if (source[i]==='(') depth++;
            if (source[i]===')' && --depth===0) {
                if (i===source.length-1) source = source.slice(1,-1);
                break;
            }
        }
    }
    const parts = source.split(/[,，]/);
    if (parts.length!==count || parts.some(p=>!p.trim())) throw Error('syntax');
    return parts;
}

export function polyline(points, color) {
    if (!points.every(p=>p.every(Number.isFinite))) throw Error('domain');
    const [x,y,z] = [0,1,2].map(i=>points.map(p=>p[i]));
    return {type:'scatter3d', mode:'lines', x,y,z, line:{color,width:6}};
}

export function arrow(tip, color, start=[0,0,0]) {
    const delta=tip.map((v,i)=>v-start[i]);
    const [x,y,z] = delta;
    const length = Math.hypot(x,y,z);
    if (!length || !Number.isFinite(length)) throw Error('domain');
    // Choose a perpendicular that stays nonzero even for a vertical arrow.
    const side = Math.abs(z)<0.9*length ? [-y,x,0] : [0,-z,y];
    const scale = 0.07*length/Math.hypot(...side);
    const wing = sign => tip.map((v,i)=>v-0.18*delta[i]+sign*scale*side[i]);
    return polyline([start,tip,wing(1),tip,wing(-1)],color);
}

function surface(point, color, steps=64) {
    const x=[], y=[], z=[];
    let valid = false;
    for (let j=0; j<=steps; j++) {
        x.push([]); y.push([]); z.push([]);
        for (let i=0; i<=steps; i++) {
            const p = point(i/steps,j/steps);
            const ok = p.every(Number.isFinite);
            valid ||= ok;
            x[j].push(ok ? p[0] : null);
            y[j].push(ok ? p[1] : null);
            z[j].push(ok ? p[2] : null);
        }
    }
    if (!valid) throw Error('domain');
    return {type:'surface', x,y,z, colorscale:[[0,color],[1,color]], showscale:false, connectgaps:false};
}

export function planeTrace(normal, offset, r, color) {
    // Solve for the largest coefficient to cover vertical planes as well.
    const magnitude = normal.map(Math.abs);
    const k = magnitude.indexOf(Math.max(...magnitude));
    if (!normal[k] || ![...normal,offset].every(Number.isFinite)) throw Error('domain');
    const i=(k+1)%3, j=(k+2)%3;
    return surface((u,v)=>{
        const p=[];
        p[i]=r*(2*u-1); p[j]=r*(2*v-1);
        p[k]=(offset-normal[i]*p[i]-normal[j]*p[j])/normal[k];
        return p;
    },color,1);
}

export function spaceTrace(kind, text, a, b, r, color) {
    if (typeof text!=='string' || text.length>160 || /[=#\r\n]/.test(text)) throw Error('syntax');
    if (![a,b,r].every(Number.isFinite) || r<=0) throw Error('domain');
    const constants = (source,n=3) => {
        const values = tuple(source,n).map(s=>compile(s,{})(NaN,NaN,a));
        if (!values.every(Number.isFinite)) throw Error('domain');
        return values;
    };
    const span = t=>r*(2*t-1);
    if (kind==='vector3') {
        const ends=vectorEnds(natural(text));
        return ends ? arrow(constants(ends[1]),color,constants(ends[0])) : arrow(constants(text),color);
    }
    if (kind==='line3') {
        const parts = text.split(/[;；]/);
        if (parts.length!==2) throw Error('syntax');
        const p = constants(parts[0]), d = constants(parts[1]);
        if (!d.some(Boolean)) throw Error('domain');
        return polyline([-r,r].map(t=>p.map((v,i)=>v+t*d[i])),color);
    }
    if (kind==='plane3') {
        const normal = constants(text,4), offset = normal.pop();
        return planeTrace(normal,offset,r,color);
    }
    // Map only the advertised parameter names to formula's two scalar slots.
    function compile(s, names) {
        return formula(s.replace(/[a-zA-Z_θφ]+/g, name=>{
            if (name==='x' || name==='y') throw Error('syntax');
            return Object.hasOwn(names,name) ? names[name] : name;
        }),true,b);
    }
    if (kind==='parametric3') {
        const coords = tuple(text,3).map(s=>compile(s,{u:'x',v:'y'}));
        return surface((u,v)=>coords.map(f=>f(span(u),span(v),a)),color);
    }
    if (kind!=='spherical' && kind!=='cylindrical') throw Error('syntax');
    const sphere = kind==='spherical';
    const radius = compile(text,{θ:'x', theta:'x', ...(sphere ? {φ:'y',phi:'y'} : {z:'y'})});
    return surface((u,v)=>{
        const theta=2*Math.PI*u, second=sphere ? Math.PI*v : span(v);
        const rho=radius(theta,second,a);
        const radial=sphere ? rho*Math.sin(second) : rho;
        return [radial*Math.cos(theta),radial*Math.sin(theta),sphere ? rho*Math.cos(second) : second];
    },color);
}
