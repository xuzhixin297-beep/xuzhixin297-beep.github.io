import {ball, fits} from './physics-scene.js';

// Local coordinates in metres. Each assembly expands into ordinary editable parts.
const pin=(x,y)=>({...ball(x,y),fixed:true});
const link=(a,b,type,rest)=>({a,b,type,rest,stiffness:18});
const kits={
    pin:()=>({balls:[pin(0,0)]}),
    pendulum:()=>({balls:[pin(0,2),ball(1.5,0)],links:[link(0,1,'rope',2.5)]}),
    oscillator:()=>({balls:[{...ball(0,0),anchor:{ax:0,ay:3,rest:1.5,stiffness:12}}]}),
    bridge:()=>({balls:[pin(0,1),ball(2,0),pin(4,1)],links:[link(0,1,'spring',1.8),link(1,2,'spring',1.8)]}),
    triangle:()=>({balls:[ball(0,0),ball(2,0),ball(1,1.5)],links:[link(0,1,'rod',2),link(1,2,'rod',Math.hypot(1,1.5)),link(2,0,'rod',Math.hypot(1,1.5))]}),
    launch:()=>({balls:[{...ball(0,0,5),vy:6},ball(0,1,5)]})
};
function clearRamp(b,r){
    if(!r)return true;
    const a=r.angle*Math.PI/180,x=b.x-r.x,y=b.y-r.y;
    const d=Math.max(-r.length/2,Math.min(r.length/2,x*Math.cos(a)+y*Math.sin(a)));
    return Math.hypot(x-d*Math.cos(a),y-d*Math.sin(a))>.35;
}
export function insertKit(config,key){
    const kit=kits[key](),offset=config.balls.length;
    if(offset+kit.balls.length>6)return 'capacity';
    const links=(kit.links??[]).map(l=>({...l,a:l.a+offset,b:l.b+offset}));
    const spots=[];
    for(let x=.5;x<=9.5;x+=.5)for(let y=.5;y<=7.5;y+=.5)spots.push({x,y});
    const width=Math.max(...kit.balls.map(b=>b.x));
    const cost=({x,y})=>Math.abs(x+width/2-(key==='launch'?1:5))+Math.abs(y-(key==='launch'?1:4));
    spots.sort((a,b)=>cost(a)-cost(b));
    for(const {x,y} of spots){
        const balls=kit.balls.map(b=>{
            const part={...b,x:x+b.x,y:y+b.y};
            if(b.anchor)part.anchor={...b.anchor,ax:x+b.anchor.ax,ay:y+b.anchor.ay};
            return part;
        });
        if(!balls.every(b=>b.x<=9.7&&b.y<=7.7&&(!b.anchor||b.anchor.ay<=8)&&clearRamp(b,config.ramp)))continue;
        if(!fits([...config.balls,...balls]))continue;
        config.balls.push(...balls);
        if(links.length)(config.links??=[]).push(...links);
        return offset+Math.max(0,balls.findIndex(b=>!b.fixed));
    }
    return 'space';
}
export function components(size,degrees){
    const a=degrees*Math.PI/180;
    return [Math.cos(a),Math.sin(a)].map(v=>Number((size*v).toFixed(8)));
}
