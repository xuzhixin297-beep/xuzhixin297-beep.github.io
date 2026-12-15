export const limit=6001;
const quantities=['x (m)','y (m)','vx (m/s)','vy (m/s)','v (m/s)','Ek (J)','Ep (J)','E (J)','px (kg m/s)','py (kg m/s)'];
export function columns(n,spring=false){
    return ['t (s)',...Array.from({length:n},(_,i)=>(spring?[...quantities,'Es (J)']:quantities).map(q=>`${'ABCDEF'[i]} ${q}`)).flat()];
}
export function sample(time,bodies,g){
    return [time,...bodies.flatMap(({x,y,vx,vy,m,elastic})=>{
        const speed=Math.hypot(vx,vy),k=m*speed**2/2,p=m*g*y;
        return [x,y,vx,vy,speed,k,p,k+p+(elastic??0),m*vx,m*vy,...(elastic===undefined?[]:[elastic])];
    })];
}
export function csv({labels,rows}){
    return [labels.join(','),...rows.map(row=>row.join(','))].join('\r\n');
}
export function parseRecord(text){
    const [head,...lines]=text.trim().split(/\r?\n/);
    const spring=head.split(',').includes('A Es (J)');
    const n=(head.split(',').length-1)/(quantities.length+Number(spring));
    if(!Number.isInteger(n)||n<1||n>6||columns(n,spring).join(',')!==head||!lines.length||lines.length>limit) throw Error('record');
    const labels=columns(n,spring);
    let previous=-1;
    const rows=lines.map(line=>{
        const values=line.split(',');
        if(values.length!==labels.length||values.some(s=>!/^[-+]?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(s)||!(Math.abs(Number(s))<=1e15))) throw Error('record');
        const row=values.map(Number);
        if(row[0]<0||row[0]<=previous) throw Error('record');
        previous=row[0];return row;
    });
    return {labels,rows};
}
