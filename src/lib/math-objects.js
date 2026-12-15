import { sample } from './math-lab.js';
import { examples, planePoints } from './math-plane.js';
import { regionExamples, regionHints, regionTrace } from './math-regions.js';
import { spaceExamples, spaceHints, spaceTrace } from './math-space.js';
import { vectorResult } from './math-vectors.js';

export const samples = {...examples,...regionExamples,...spaceExamples,matrix:'mat(0,-1,1,0,g1)',point:'(2, 1)'};
export const hints = {...regionHints,...spaceHints,matrix:'mat(A,B,C,D,g1) · g1 = #1',polar:'r(θ) ; 0 ; 2*pi',point:'P = (x, y)',vector:'vec((1,2),(3,4)) · (x,y) · v1+v2 · proj(v1,v2) · dot(v1,v2) · angle(v1,v2) · mat(0,-1,1,0,v1)'};
export const names = [
    {function:['y','Function','函数'],matrix:['M','Matrix transform','矩阵变换'],point:['P','Point','坐标点'],vector:['v','Vector','向量'],complex:['z','Complex','复数'],polar:['r','Polar','极坐标'],implicit:['F','Implicit','隐函数'],parametric:['C','Parametric','参数曲线'],inequality:['D','Inequality','不等式']},
    {function:['z','Surface','函数曲面'],vector3:['v','Vector','空间向量'],line3:['L','Line','空间直线'],plane3:['Π','Plane','平面'],parametric3:['S','Parametric','参数曲面'],spherical:['ρ','Spherical','球坐标'],cylindrical:['R','Cylindrical','柱坐标']}
];

export function geometry(rows,i,a,b,r) {
    const {kind,text,color} = rows[i];
    if (rows[i].error || kind==='scalar') throw Error('graph');
    if (kind==='construction') return {trace:rows[i].trace};
    if (kind==='matrix') return mappedGraph(rows,text,a,b,r,color);
    if (Object.hasOwn(spaceExamples,kind)) return {trace:spaceTrace(kind,text,a,b,r,color)};
    if (Object.hasOwn(regionExamples,kind)) return {trace:regionTrace(kind,text,a,b,r,color,rows[i].relation)};
    if (kind==='vector') return {points:vectorResult(rows,i,a,b)};
    if (kind==='point') {
        const {x,y} = planePoints('vector',text,a,b);
        return {trace:{type:'scatter',mode:'markers',x:[x[1]],y:[y[1]],marker:{size:13,color,line:{color:'white',width:1.5}},name:'P'+(i+1),hovertemplate:'(%{x:.5g}, %{y:.5g})'}};
    }
    return {points:planePoints(kind,text,a,b)};
}

export function lessonRows(s,start) {
    const z = (x,y) => `(${x})+(${y})*i`;
    const row = (kind,text) => ({kind,text});
    switch (s.mode) {
        case 'complex': {
            const u = z(s.zr,s.zi), v = z(s.wr,s.wi);
            return [u,v,`(${u})*(${v})`].map(text=>row('complex',text));
        }
        case 'implicit': return [row('implicit',s.equation.includes('=')?s.equation:s.equation+'=0')];
        case 'polar': return [row('polar',`${s.r};${s.from}*pi;${s.to}*pi`)];
        case 'parametric': return [row('parametric',`${s.x},${s.y};${s.paramFrom}*pi;${s.paramTo}*pi`)];
        case 'matrix': return [row('vector',`(${s.vx},${s.vy})`),row('vector',`mat(${s.a},${s.b},${s.c},${s.d},v${start+1})`)];
    }
}

// gN refers to an original 2D row; transform sampled pairs together, retaining gaps.
function mappedGraph(rows,text,a,b,r,color) {
    const match = /^mat\s*\(([^,]+),([^,]+),([^,]+),([^,]+),\s*g(\d+)\s*\)$/.exec(text.trim());
    if (!match) throw Error('syntax');
    const index = Number(match[5])-1, source = rows[index];
    if (!source || source.kind==='matrix') throw Error('graph');
    const top = planePoints('vector',match[1]+','+match[2],a,b);
    const bottom = planePoints('vector',match[3]+','+match[4],a,b);
    const data = source.kind==='function' ? {points:sample(source.text,false,a,r,b)} : geometry(rows,index,a,b,r);
    const original = data.trace ?? data.points;
    if (!original.x) throw Error('graph');
    const x=[], y=[];
    original.x.forEach((u,i)=>{
        const v=original.y[i];
        const X=top.x[1]*u+top.y[1]*v, Y=bottom.x[1]*u+bottom.y[1]*v;
        if (u===null || v===null || !Number.isFinite(X) || !Number.isFinite(Y)) { x.push(null); y.push(null); }
        else { x.push(X); y.push(Y); }
    });
    const trace = {type:'scatter',x,y,mode:'lines',line:{color,width:2.5},connectgaps:false};
    if (original.fill) Object.assign(trace,{fill:original.fill,fillcolor:color,opacity:.32,line:{width:0,simplify:false},hoverinfo:'skip'});
    if (['point','vector','complex'].includes(source.kind) || original.mode?.startsWith('markers')) {
        trace.mode = ['vector','complex'].includes(source.kind)?'lines+markers':'markers';
        trace.marker = {color,size:10};
    }
    return {trace};
}
