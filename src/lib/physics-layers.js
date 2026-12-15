// All coordinates, including sampled paths, are in scene metres.
export const maxVertices=32, maxSamples=256, groupLimit=24;
export const labelLimit=n=>n.formula?160:40;
const kinds=['segment','circle','box','triangle','arc','polygon','freehand'];
const flags=['locked','hidden','dash','formula'];
const fields=['x','y','u','v','text','arrow','color','kind','follow','group','points','sweep',...flags];
const within=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
const point=p=>Array.isArray(p)&&p.length===2&&within(p[0],10)&&within(p[1],8);
export function validLayer(n){
    if(!n||typeof n!=='object'||Array.isArray(n)||!Object.keys(n).every(k=>fields.includes(k)))return false;
    if(!point([n.x,n.y])||!point([n.u,n.v])||typeof n.arrow!=='boolean'||
        typeof n.text!=='string'||n.text.length>labelLimit(n)||typeof n.color!=='string'||!/^#[a-f0-9]{6}$/i.test(n.color))return false;
    if('kind' in n&&(!kinds.includes(n.kind)||n.arrow))return false;
    if('follow' in n&&(!Number.isInteger(n.follow)||n.follow<0))return false;
    if(flags.some(k=>k in n&&typeof n[k]!=='boolean'))return false;
    if('group' in n&&(typeof n.group!=='string'||n.group.length>groupLimit||!n.group.trim()||n.group!==n.group.trim()))return false;
    if('sweep' in n&&(n.kind!=='arc'||!Number.isFinite(n.sweep)||!n.sweep||Math.abs(n.sweep)>360))return false;
    const polygon=n.kind==='polygon';
    if(!polygon&&n.kind!=='freehand')return !('points' in n);
    return Array.isArray(n.points)&&(!polygon||n.points.length>=1)&&
        n.points.length<=(polygon?maxVertices:maxSamples)-2&&n.points.every(point);
}
export function vertices(n){
    return n.arrow||n.kind?[[n.x,n.y],[n.u,n.v],...(n.points??[])]:[[n.x,n.y]];
}
export function setVertex(n,i,x,y){
    if(i===0){n.x=x;n.y=y}
    else if(i===1){n.u=x;n.v=y}
    else n.points[i-2]=[x,y];
}
// Insert rather than duplicate a corner: every new dot starts on the outline.
export function splitEdge(n){
    const path=vertices(n);
    if(path.length>=maxVertices)return;
    let longest=-1,at,mid;
    path.forEach(([x,y],i)=>{
        const [u,v]=path[(i+1)%path.length],length=Math.hypot(x-u,y-v);
        if(length>longest){longest=length;at=i+1;mid=[(x+u)/2,(y+v)/2]}
    });
    path.splice(at,0,mid);
    path.forEach(([x,y],i)=>setVertex(n,i,x,y));
}
const clamp=(v,max)=>Math.min(max,Math.max(0,v));
export function extendStroke(n,x,y){
    const [u,v]=n.points.at(-1)??[n.u,n.v];
    if(Math.hypot(x-u,y-v)<.04)return;
    if(n.x===n.u&&n.y===n.v&&!n.points.length){setVertex(n,1,x,y);return}
    // Thin long strokes progressively rather than cutting off the pen tip.
    if(n.points.length>=maxSamples-2)n.points=n.points.filter((_,i)=>i%2===1);
    n.points.push([x,y]);
}
// Freeze the drag baseline: clipping one member must never shear the group.
export function translation(notes,n,x,y){
    const members=n.group?notes.filter(m=>m.group===n.group):[n];
    if(members.some(m=>m.locked))return null;
    let left=10,right=10,bottom=8,top=8;
    const paths=members.map(m=>{
        const path=vertices(m);
        for(const [a,b] of path){
            left=Math.min(left,a);right=Math.min(right,10-a);
            bottom=Math.min(bottom,b);top=Math.min(top,8-b);
        }
        return [m,path];
    });
    return (u,v)=>{
        const dx=Math.max(-left,Math.min(right,u-x)),dy=Math.max(-bottom,Math.min(top,v-y));
        for(const [m,path] of paths)path.forEach(([a,b],i)=>setVertex(m,i,clamp(a+dx,10),clamp(b+dy,8)));
    };
}
