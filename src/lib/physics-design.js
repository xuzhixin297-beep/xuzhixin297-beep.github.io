import {fits,ball} from './physics-scene.js';

const numeric=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const shape=(obj,fields,extra=[])=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).every(k=>Object.hasOwn(fields,k)||extra.includes(k))&&
    Object.entries(fields).every(([k,range])=>numeric(obj[k],...range));
const scenes={free:{},fall:{},collision:{},swing:{length:[.3,3.6],angle:[-175,175]},spring:{k:[.1,100],offset:[-3.5,3.5]},incline:{mu:[0,2],slope:[0,85]}};
export function validDesign(doc){
    if(doc?.version!==1||typeof doc.scene!=='string'||!Object.hasOwn(scenes,doc.scene))return false;
    const {config:c,scene}=doc,free=scene==='free';
    if(!shape(c,{g:[0,30],e:[0,1],...scenes[scene]},['figure','balls',...(free?['links','ramp']:[])]))return false;
    if('figure' in c){
        const f=c.figure;
        if(!f||typeof f.caption!=='string'||f.caption.length>160||typeof f.control!=='string'||
            !/^(none|arrow:(?:[0-9]|1[01])|g|e|k|offset|slope|mu|length|angle|[0-5]:(m|vx|vy|fx|fy))$/.test(f.control)||
            !['grid','forces','vectors','trails'].every(k=>typeof f[k]==='boolean')||
            !Array.isArray(f.notes)||f.notes.length>12||!f.notes.every(n=>
                shape(n,{x:[0,10],y:[0,8],u:[0,10],v:[0,8]},['text','arrow','color'])&&
                typeof n.text==='string'&&n.text.length<=40&&typeof n.arrow==='boolean'&&typeof n.color==='string'&&/^#[a-f0-9]{6}$/i.test(n.color)))return false;
    }
    const {balls,links=[],ramp}=c;
    if(!Array.isArray(balls)||balls.length>6||(Object.keys(scenes[scene]).length&&balls.length!==1))return false;
    for(const b of balls){
        if(!shape(b,{x:[.3,9.7],y:[.3,7.7],vx:[-15,15],vy:[-15,15],m:[.1,20]},free?['fixed','anchor','fx','fy']:[]))return false;
        for(const key of ['fx','fy'])if(key in b&&!numeric(b[key],-50,50))return false;
        if('fixed' in b&&typeof b.fixed!=='boolean')return false;
        if('anchor' in b&&!shape(b.anchor,{ax:[0,10],ay:[0,8],rest:[.1,10],stiffness:[.1,100]}))return false;
    }
    if(!fits(balls)||!Array.isArray(links)||links.length>15)return false;
    const pairs=new Set();
    for(const link of links){
        const index=[0,balls.length-1];
        if(!shape(link,{a:index,b:index,rest:[.6,13],stiffness:[.1,100]},['type']))return false;
        const {a,b,type}=link,key=[a,b].sort().join(':');
        if(!Number.isInteger(a)||!Number.isInteger(b)||a===b||pairs.has(key)||!['rope','spring','rod'].includes(type))return false;
        pairs.add(key);
    }
    return ramp===undefined||shape(ramp,{x:[0,10],y:[0,8],length:[.5,10],angle:[-180,180],mu:[0,2]});
}
export function removeBall(c,i){
    c.balls.splice(i,1);
    if(c.figure&&/^[0-5]:/.test(c.figure.control)){
        const [j,key]=c.figure.control.split(':');
        if(+j>=i)c.figure.control=+j===i?'none':`${j-1}:${key}`;
    }
    if(c.links)c.links=c.links.filter(({a,b})=>a!==i&&b!==i).map(l=>({...l,a:l.a-Number(l.a>i),b:l.b-Number(l.b>i)}));
}
export function example(chain){
    const balls=chain?[ball(2,4),ball(5,4),ball(8,4)]:[ball(5,6),ball(7,6),ball(8,4)];
    if(chain)balls[1].vy=1;else balls[0].fixed=true;
    const links=[0,1].map(a=>({a,b:a+1,type:chain?'spring':'rod',rest:chain?2:a?Math.sqrt(5):2,stiffness:12}));
    return {balls,links,e:.8,g:chain?0:9.81};
}
export function revisions(){
    let items=[],cursor=-1;
    return {
        remember(c){
            const json=JSON.stringify(c);
            if(items[cursor]===json)return;
            items.splice(cursor+1,Infinity,json);if(items.length>60)items.shift();cursor=items.length-1;
        },
        can(n){return !!items[cursor+n]},
        move(n){if(this.can(n)){cursor+=n;return JSON.parse(items[cursor])}}
    };
}
