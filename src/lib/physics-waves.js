const rad=Math.PI/180;
export const ranges={speed:[1,6,.1,3],frequency:[.5,3,.1,1],amplitude:[.1,1,.1,.7],probe:[0,10,.05,3],separation:[.5,6,.1,3],phase:[0,360,1,0],angle:[0,89,.1,45],n1:[1,2.5,.01,1],n2:[1,2.5,.01,1.5]};
export const modes=['travel','standing','interference','optics'];
export function initial(mode){
    return {balls:[],mode,time:0,...Object.fromEntries(Object.entries(ranges).map(([k,v])=>[k,v[3]]))};
}
export function valid(c){
    return modes.includes(c?.mode)&&Array.isArray(c.balls)&&!c.balls.length&&Number.isFinite(c.time)&&c.time>=0&&c.time<86400&&
        Object.keys(c).length===Object.keys(ranges).length+3&&Object.entries(ranges).every(([k,[lo,hi,step]])=>{
            if(!Number.isFinite(c[k]))return false;
            const n=(c[k]-lo)/step;
            return c[k]>=lo&&c[k]<=hi&&Math.abs(n-Math.round(n))<1e-7;
        });
}
// Equal-amplitude coherent waves, without spreading or absorption. Source 2 leads by phase.
export function sample(c,x,y=0){
    const k=2*Math.PI*c.frequency/c.speed,w=2*Math.PI*c.frequency*c.time;
    if(c.mode==='interference'){
        const a=Math.hypot(x-5+c.separation/2,y),b=Math.hypot(x-5-c.separation/2,y);
        return c.amplitude*(Math.cos(w-k*a)+Math.cos(w-k*b+c.phase*rad));
    }
    return c.amplitude*(Math.sin(k*x-w)+(c.mode==='standing'?Math.sin(k*x+w):0));
}
export function refract({n1,n2,angle}){
    const s=n1*Math.sin(angle*rad)/n2;
    return {critical:n1>n2?Math.asin(n2/n1)/rad:null,transmitted:s>1+1e-12?null:Math.asin(Math.min(1,s))/rad};
}
