export const shapes=['disk','box','triangle','hexagon'];
export function body(shape,x,y,props={}){
    return {shape,x,y,r:.48,h:.8,mass:1,angle:0,omega:0,vx:0,vy:0,friction:.5,bounce:.25,fixed:false,px:0,py:0,fx:0,fy:0,...props};
}
export function example(id){
    const base={balls:[],gravity:9.8,drag:0,walls:true,joints:[]};
    switch(id){
        case 'spring':return {...base,gravity:0,bodies:[body('box',2,4,{fixed:true}),body('disk',8,4)],joints:[{kind:'spring',a:0,b:1,x:0,y:0,length:4,hz:1,damping:.04}]};
        case 'rope':return {...base,bodies:[body('disk',6,7,{fixed:true,r:.2}),body('box',9,6)],joints:[{kind:'rope',a:0,b:1,x:0,y:0,length:4}]};
        case 'rolling':return {...base,bodies:[body('disk',2,.51,{vx:6,r:.5,bounce:0}),body('box',9,.4,{fixed:true})]};
        case 'pulley':return {...base,bodies:[body('box',4,4,{mass:3}),body('box',8,3,{mass:2})],joints:[{kind:'pulley',a:0,b:1,x:6,y:7}]};
        case 'lever':return {...base,bodies:[body('box',6,3,{r:2,h:.24,mass:4}),body('box',4.6,3.55,{mass:2}),body('disk',7.3,5,{mass:4})],joints:[{kind:'pin',a:0,b:0,x:6,y:3}]};
        case 'linked':return {...base,bodies:[body('box',6,5,{r:.2,h:2}),body('box',7,4,{r:1,h:.36})],joints:[{kind:'pin',a:0,b:0,x:6,y:6},{kind:'hinge',a:0,b:1,x:6,y:4}]};
        case 'push':return {...base,gravity:0,bodies:[body('box',3,6,{fx:2}),body('box',3,2,{fx:2,py:.38})]};
        default:return {...base,gravity:0,bodies:[body('disk',2,4.45,{vx:4,bounce:.85}),body('box',6,4,{r:.7,h:1.4,mass:2}),body('hexagon',9,3.4,{r:.65}),body('triangle',9,5.5,{r:.7})]};
    }
}
export function removeBody(c,index){
    c.bodies.splice(index,1);
    c.joints=c.joints.filter(j=>j.a!==index&&j.b!==index);
    for(const j of c.joints){if(j.a>index)j.a--;if(j.b>index)j.b--}
}
// Only internal joints and world pins travel with a selection.
export function extract(c,indices){
    const ids=[...new Set(indices)];
    const bodies=ids.map(i=>structuredClone(c.bodies[i]));
    const joints=c.joints.filter(j=>ids.includes(j.a)&&ids.includes(j.b))
        .map(j=>({...j,a:ids.indexOf(j.a),b:ids.indexOf(j.b)}));
    return {...c,bodies,joints};
}
export function insert(c,kit,dx,dy){
    const offset=c.bodies.length;
    for(const b of kit.bodies)c.bodies.push({...b,x:b.x+dx,y:b.y+dy});
    for(const j of kit.joints){
        const centered=['rod','rope','spring'].includes(j.kind);
        const x=centered||j.kind==='pulley'?0:j.x+dx;
        const y=centered?0:j.y+dy;
        c.joints.push({...j,a:j.a+offset,b:j.b+offset,x,y});
    }
}
