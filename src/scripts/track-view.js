const colors=['#ff9978','#53e2c3','#c0afff'];
const fmt=n=>Math.abs(n)<.005?'0.00':Math.abs(n)>9999?n.toExponential(2):n.toFixed(2);
function stroke(ctx,points,color,width=2){
 ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function chart(canvas,runs,key){
 const g=canvas.getContext('2d'),rows=runs.flatMap(r=>r.data),ys=rows.map(a=>a[key]);
 const top=Math.max(1,...ys),low=Math.min(0,...ys),end=Math.max(5,rows.at(-1)[0]),start=Math.max(0,end-20);
 const y=v=>145-120*(v-low)/(top-low),x=u=>105+825*(u-start)/(end-start);
 g.clearRect(0,0,960,180);g.font='21px system-ui';g.fillStyle='#c6dced';
 for(const v of new Set([top,0,low])){stroke(g,[[105,y(v)],[930,y(v)]],'#395066');g.fillText(fmt(v),8,y(v)+5,92)}
 g.fillText(fmt(start)+' s',105,172);g.fillText(fmt(end)+' s',834,172);
 runs.forEach((r,i)=>stroke(g,r.data.map(a=>[x(a[0]),y(a[key])]),colors[i],3));
}
export function renderTrack(host,t,model,draft,editing,selected,fixed,invalid){
 const $=s=>host.querySelector(s),checked=k=>$(`[name=${k}]`).checked;
 const canvas=$('canvas'),ctx=canvas.getContext('2d'),{path,runs,c}=model;
 $('[data-plot]').hidden=invalid;
 const pts=draft.points,fit=editing&&pts.length?pts.filter(p=>p.every(Number.isFinite)):path.map(p=>[p.x,p.y]);
 if(c.landing)fit.push(...c.landing.points);
 const xs=fit.map(p=>p[0]),ys=fit.map(p=>p[1]);
 const left=Math.min(-1,...xs),right=Math.max(1,...xs),top=Math.max(1,...ys),bottom=Math.min(-1,...ys);
 const scale=Math.min(800/(right-left),465/(top-bottom),editing?38:100);
 const [ox,oy,s]=fixed??[480-scale*(left+right)/2,305+scale*(top+bottom)/2,scale];
 const xy=(x,y)=>[ox+x*s,oy-y*s],line=(a,b,col,w)=>stroke(ctx,[a,b],col,w);
 function dot(a,r,col){ctx.beginPath();ctx.arc(...a,r,0,Math.PI*2);ctx.fillStyle=col;ctx.fill()}
 function arrow(a,dx,dy,col){
  const n=Math.hypot(dx,dy);if(n<1e-5)return;
  const l=Math.min(120,22+6*n),x=dx/n,y=-dy/n,b=[a[0]+l*x,a[1]+l*y];line(a,b,col,4);
  for(const d of [-6,6])line(b,[b[0]-11*x+d*y,b[1]-11*y-d*x],col,4);
 }
 ctx.clearRect(0,0,960,610);ctx.lineJoin='round';ctx.lineCap='round';ctx.font='bold 21px system-ui';
 canvas.style.touchAction=editing?'none':'auto';canvas.style.cursor=editing?'crosshair':'default';
 const unit=10**Math.ceil(Math.log10(36/s)),grid=unit*s;
 for(let x=ox%grid;x<960;x+=grid)line([x,0],[x,610],'#1b374b',1);
 for(let y=oy%grid;y<610;y+=grid)line([0,y],[960,y],'#1b374b',1);
 line([ox,0],[ox,610],'#39546a',2);line([0,oy],[960,oy],'#39546a',2);
 ctx.fillStyle='#bcd8ee';ctx.fillText(`${unit} m ${t('per grid','/ 格')}`,20,32);
 if(c.landing){
  const ground=c.landing.points.map(a=>xy(...a));
  stroke(ctx,ground,'#68e1ac',6);
  for(const point of ground)dot(point,5,'#aff5cc');
 }
 if(!invalid&&!fixed){
  const pixels=path.map(p=>xy(p.x,p.y));stroke(ctx,pixels,'#526879',10);stroke(ctx,pixels,'#dceaf1',3);
  runs.forEach(({p,trail},i)=>{
   const {release}=p;
   const a=xy(p.x,p.y),col=colors[i];
   if(checked('trail'))stroke(ctx,trail.map(z=>xy(...z)),col,3);
   if(release){const [x,y]=xy(release.x,release.y);line([x-13,y-13],[x+13,y+13],col,4);line([x-13,y+13],[x+13,y-13],col,4)}
   if(checked('curve')&&Math.abs(p.k)>1e-7){const center=xy(p.x-p.ty/p.k,p.y+p.tx/p.k);ctx.setLineDash([6,6]);line(a,center,col,2);ctx.setLineDash([]);dot(center,5,col)}
   if(checked('vectors')){
    arrow(a,p.vx,p.vy,'#68bdff');arrow([a[0]-7,a[1]],0,-c.mass*c.g,'#ffcb49');
    const normal=p.N*(p.grounded?1:c.side);
    arrow([a[0]+7,a[1]],-p.ty*normal,p.tx*normal,'#ff79b6');
   }
   dot(a,16-4*i,col);ctx.fillStyle=col;ctx.fillText('ABC'[i],a[0]+18,a[1]-12+i*23);
  });
 }
 if(editing){const nodes=pts.map(z=>xy(...z));stroke(ctx,nodes,'#ffc75c99',2);nodes.forEach((a,i)=>dot(a,i===selected?12:8,i===selected?'#fff':'#ffbd49'))}
 $('[data-read]').innerHTML=invalid?'':runs.map(({p},i)=>{
  const {release}=p;
  const v=Math.hypot(p.vx,p.vy),K=c.mass*v*v/2,U=c.mass*c.g*p.y;
  const state=p.grounded?t('On surface','贴地'):p.free?t('Free flight','脱轨'):`${t('On track','在轨')}`;
  return `<article style="--ink:${colors[i]}"><b>${'ABC'[i]} · ${state}</b>${c.landing?`<br>${t('Hits','碰撞次数')} ${p.hits}${p.impact?` · ${t('Last','最近')} ${p.impact.t.toFixed(3)} s`:''}`:''}<br>${c.mode==='drive'?'':`v₀ ${fmt(c.speeds[i])} m/s<br>`}v ${fmt(v)} m/s<br>N ${fmt(p.N)} N<br>aₜ ${fmt(p.at)} m/s²<br>aₙ ${fmt(p.an)} m/s²<br>ρ ${Math.abs(p.k)<1e-7?'∞':fmt(1/Math.abs(p.k))} m<br>Eₖ ${fmt(K)} J<br>Eₚ ${fmt(U)} J<br>E ${fmt(K+U)} J${release?`<br>× ${release.t.toFixed(3)} s`:''}</article>`;
 }).join('');
 chart($('[data-plot]'),runs,+$('[name=metric]').value);
 return [ox,oy,s];
}
