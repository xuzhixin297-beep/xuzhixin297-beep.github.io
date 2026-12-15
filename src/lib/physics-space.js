import {advanceSpace} from './physics-space-solver.js';

export const dt = 1 / 240;
export const maxBalls = 12, maxLinks = 24;
const initial = {
    x: [-100, 100], y: [-100, 100], z: [-100, 100],
    vx: [-100, 100], vy: [-100, 100], vz: [-100, 100], mass: [0.01, 100]
};
export const limits = {...initial, radius:[0.05,5], charge:[-10,10]};
const view = {gravity: [-30, 30], G: [0, 10], speed: [0.1, 3], yaw: [-180, 180], pitch: [-90, 90]};
const field = [-10,10];
export const settings = {...view, zoom:[0.1,5], restitution:[0,1], Ex:field,Ey:field,Ez:field,Bx:field,By:field,Bz:field};
export const linkLimits = {length:[0.01,350], k:[0.01,500]};
const defaults = {zoom:1, auto:true, collisions:false, restitution:1, forces:false, vectors:false,
    Ex:0,Ey:0,Ez:0,Bx:0,By:0,Bz:0};
const particle = {name:'', fixed:false, radius:0.16, charge:0};
export const linkTypes = ['spring','rope','rod'];

function ball(x,y,z,vx,vy,vz,mass,extra) {
    return {...particle,x,y,z,vx,vy,vz,mass,...extra};
}
export function orbit() {
    return {...defaults, gravity:0, G:1, speed:1, yaw:30, pitch:28, links:[], balls:[
        ball(-2,0,0,0,-0.8,-0.6,8), ball(2,0,0,0,0.8,0.6,8)
    ]};
}
export function preset(id) {
    const base = {...orbit(), G:0, forces:true};
    switch (id) {
        case 'orbit': return orbit();
        case 'pendulum': return {...base, gravity:9.81, links:[{type:'rope',a:0,b:1,length:2.5,k:20}],
            balls:[ball(0,0,2,0,0,0,1,{fixed:true}),ball(1.5,0,0,0,2,0,1)]};
        case 'spring': return {...base, links:[{type:'spring',a:0,b:1,length:2,k:12}],
            balls:[ball(-1.5,0,0,0,0,0,1),ball(1.5,0,0,0,0,0,1)]};
        case 'collision': return {...base, collisions:true, restitution:0.9,
            balls:[ball(-2,0,0,1,0,0,1,{radius:0.32}),ball(2,0.2,0.1,-1,0,0,2,{radius:0.4})]};
        case 'charged': return {...base, Bz:2, Ez:0.25, vectors:true,
            balls:[ball(-0.8,0,0,0,1.6,0.4,1,{charge:1}),ball(0.8,0,0,0,1.6,-0.4,1,{charge:-1})]};
        case 'three-body': {
            // Equilateral rotating solution for the softened pair potential.
            const omega = Math.sqrt(3*8/(12+0.04)**1.5);
            return {...base,G:1,balls:[0,1,2].map(i => {
                const x=2*Math.cos(i*2*Math.PI/3), y=2*Math.sin(i*2*Math.PI/3);
                return ball(x,0.8*y,0.6*y,0-omega*y,0.8*omega*x,0.6*omega*x,8);
            })};
        }
        default: return null;
    }
}

// Only absent optional properties inherit v1 defaults. Never coerce imported values.
function fields(input,bounds,optional={}) {
    if (!input || typeof input!=='object' || Array.isArray(input)) return null;
    const result = {...optional};
    for (const key of new Set([...Object.keys(bounds),...Object.keys(optional)])) {
        if (!Object.hasOwn(input,key)) {
            if (!Object.hasOwn(optional,key)) return null;
            continue;
        }
        const value = input[key];
        if (Object.hasOwn(bounds,key)) {
            const [min,max] = bounds[key];
            if (!Number.isFinite(value) || value<min || value>max) return null;
        } else if (typeof value!==typeof optional[key]) return null;
        result[key] = value;
    }
    return result;
}
export function readSpace(value) {
    try {
        const result = fields(value,settings,defaults);
        if (!result || !Object.hasOwn(value,'balls')) return null;
        const balls = value.balls;
        if (!Array.isArray(balls) || !balls.length || balls.length>maxBalls) return null;
        result.balls = [];
        const count = balls.length;
        for (let i=0;i<count;i++) {
            const b = fields(balls[i],limits,particle);
            if (!b || b.name.length>32 || /[\u0000-\u001f\u007f]/.test(b.name)) return null;
            result.balls.push(b);
        }
        const links = Object.hasOwn(value,'links') ? value.links : [];
        if (!Array.isArray(links) || links.length>maxLinks) return null;
        const pairs = new Set();
        result.links = [];
        const index = [0,count-1], size = links.length;
        for (let i=0;i<size;i++) {
            const link = fields(links[i],{...linkLimits,a:index,b:index},{k:20});
            if (!link || !Object.hasOwn(links[i],'type')) return null;
            const {a,b} = link, type = links[i].type;
            const pair = `${Math.min(a,b)}:${Math.max(a,b)}`;
            if (!linkTypes.includes(type) || !Number.isInteger(a) || !Number.isInteger(b) || a===b || pairs.has(pair)) return null;
            pairs.add(pair);
            result.links.push({...link,type});
        }
        return result;
    } catch { return null; }
}

export function step(balls,config) {
    advanceSpace(balls,config,dt);
}
export function measure(balls,a,b) {
    const p=balls[a], q=balls[b];
    const speed = o => o.fixed ? 0 : Math.hypot(o.vx,o.vy,o.vz);
    return [Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z),speed(p),speed(q)];
}
export function csv(rows,a,b) {
    return [`time_s,distance_${a+1}_${b+1}_m,speed_A${a+1}_m_s,speed_B${b+1}_m_s`,
        ...rows.map(row=>row.join(','))].join('\r\n');
}

// Orthographic camera: right, up, depth toward viewer.
export function camera({yaw, pitch}) {
    const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a), u = Math.cos(b), v = Math.sin(b);
    return ({x, y, z}) => {
        const d = x*s + y*c;
        return [x*c - y*s, z*u + d*v, z*v - d*u];
    };
}
