import { defaults, experiments, validateExperiments } from './math-experiments.js';
import { formula } from './math-lab.js';

export const curves = {
    rose: {mode:'polar', r:'3*cos(5*θ)', to:2},
    spiral: {mode:'polar', r:'0.25*θ', to:6},
    heart: {mode:'parametric', x:'16*sin(t)^3', y:'13*cos(t)-5*cos(2*t)-2*cos(3*t)-cos(4*t)', to:2},
    cycloid: {mode:'parametric', x:'t-sin(t)', y:'1-cos(t)', to:4}
};
export const matrices = {
    stretch: {a:2,b:0,c:0,d:1}, shear: {a:1,b:1,c:0,d:1},
    turn: {a:0,b:-1,c:1,d:0}, project: {a:1,b:0,c:0,d:0}
};
export const initial = {...defaults, ...curves.heart, ...curves.rose, ...matrices.stretch, vx:1, vy:2, from:0, paramFrom:0, paramTo:2, trace:100, step:0};

function expression(source) {
    if (typeof source !== 'string' || source.length > 160 || /[=\r\n]/.test(source)) throw Error('syntax');
    const text = source.replace(/θ|[a-z]+/gi, token => {
        if (['a','b','x'].includes(token)) throw Error('syntax');
        return ['θ','t','theta'].includes(token) ? 'x' : token;
    });
    const f = formula(text, false);
    return t => f(t,0,0);
}

export function curvePoints(state) {
    const {mode,from,to} = state;
    if (![from,to].every(n => Number.isFinite(n) && Math.abs(n)<=100) || from>=to) throw Error('range');
    const f = expression(mode==='polar' ? state.r : state.x);
    const g = mode==='parametric' ? expression(state.y) : null;
    const points = Array.from({length:1001}, (_,i) => {
        const t = Math.PI*(from+(to-from)*i/1000);
        const u = f(t);
        const [x,y] = g ? [u,g(t)] : [u*Math.cos(t),u*Math.sin(t)];
        return Math.max(Math.abs(x),Math.abs(y)) <= 1e10 ? [x,y] : null;
    });
    if (!points.some(Boolean)) throw Error('domain');
    return points;
}

export function transform({a,b,c,d,vx,vy}) {
    if (![a,b,c,d,vx,vy].every(n => Number.isFinite(n) && Math.abs(n)<=20)) throw Error('matrix');
    const apply = (x,y) => [a*x+b*y,c*x+d*y];
    const det = a*d-b*c;
    const delta = (a-d)**2+4*b*c;
    const scalar = a===d && b===0 && c===0;
    const values = delta<0 ? [] : delta===0 ? [(a+d)/2] : [(a+d+Math.sqrt(delta))/2,(a+d-Math.sqrt(delta))/2];
    const eigen = values.map(lambda => {
        // Perpendicular to the longer row of A − λI, avoiding a zero row.
        let [x,y] = Math.hypot(a-lambda,b) >= Math.hypot(c,d-lambda) ? [b,lambda-a] : [lambda-d,c];
        if (scalar) [x,y] = [1,0];
        const length = Math.hypot(x,y);
        return {lambda, vector:[x/length,y/length]};
    });
    return {apply,det,scalar,eigen,image:apply(vx,vy)};
}

export function validate(data) {
    if (!data || typeof data!=='object' || Array.isArray(data)) throw Error('state');
    const state = Object.fromEntries(Object.keys(initial).map(key => [key,Object.hasOwn(data,key) ? data[key] : defaults[key]]));
    validateExperiments(state);
    if (!['polar','parametric','matrix',...Object.keys(experiments)].includes(state.mode) || !Number.isInteger(state.trace) || state.trace<0 || state.trace>1000 || ![0,1,2].includes(state.step)) throw Error('state');
    transform(state);
    curvePoints({...state,mode:'polar'});
    curvePoints({...state,mode:'parametric',from:state.paramFrom,to:state.paramTo});
    return state;
}
