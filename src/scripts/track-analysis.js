import {interval,measurementError} from '../lib/experiment-analysis.js';

// Orthogonalize t² against 1 and t after centering to keep short, late intervals stable.
export function fitTime(rows,degree){
 if(rows.length<=degree)return null;
 const mean=f=>rows.reduce((sum,[x,y])=>sum+f(x,y),0)/rows.length;
 const mid=mean(x=>x),base=mean((x,y)=>y),variance=mean(x=>(x-mid)**2);
 if(!variance)return null;
 const slope=mean((x,y)=>(x-mid)*(y-base))/variance;
 const skew=mean(x=>(x-mid)**3)/variance;
 const q=x=>(x-mid)**2-variance-skew*(x-mid);
 const denom=mean(x=>q(x)**2);
 if(degree===2&&!denom)return null;
 const a=degree===2?mean((x,y)=>q(x)*(y-base-slope*(x-mid)))/denom:0;
 const predict=x=>base+slope*(x-mid)+a*q(x);
 const b=slope-a*(2*mid+skew);
 return {a,b,c:predict(0),predict,rmse:Math.sqrt(mean((x,y)=>(y-predict(x))**2))};
}
const fmt=x=>x==null?'—':String(+x.toPrecision(6));
export function trackAnalysis(root,t,pause){
 const labels=['Δx (m)','Δy (m)','vₓ (m/s)','vᵧ (m/s)','aₓ (m/s²)','aᵧ (m/s²)','|v| (m/s)','N (N)','E (J)'];
 const colors=['#86efff','#ffb37c','#c0afff','#53e2c3'];
 const $=k=>root.querySelector(`[data-ana=${k}]`);
 root.innerHTML=`<details><summary>${t('Analyze & compare runs','图像分析与实验叠加')}</summary>
 <small>${t('Pause and copy up to four traces (latest ~20 s). Displacement starts at launch. Acceleration is estimated from velocity samples; impacts are averaged. Copies last until reload.','暂停并截取最近约 20 秒，最多四条。位移相对起点，加速度由速度差分估算，碰撞处为平均值。刷新后清空副本。')}</small>
 <div class="tr-row"><select data-ana=body aria-label="${t('Particle','质点')}"></select><button data-ana=copy>${t('Pause & capture','暂停并截取')}</button><select data-ana=metric aria-label="${t('Quantity','物理量')}">${labels.map((l,i)=>`<option value="${i+1}">${l}</option>`).join('')}</select></div>
 <small data-ana=hint role=status></small><div data-ana=list></div>
 <div data-ana=panel hidden><canvas data-ana=graph width=960 height=340 style="touch-action:pan-y" aria-label="${t('Drag to read the selected curve','拖动读取所选曲线')}"></canvas>
 <div class="tr-pair"><label>${t('Start','起点')}<input data-ana=start type=range min=0></label><label>${t('Cursor','游标')}<input data-ana=end type=range min=0></label></div>
 <div class="tr-row"><select data-ana=degree aria-label="${t('Fit','拟合')}"><option value=1>${t('Linear','线性拟合')}</option><option value=2>${t('Quadratic','二次拟合')}</option></select><label>${t('Expected cursor value','游标理论值')}<input type=number step=any data-ana=theory></label></div>
 <output data-ana=report style="white-space:pre-line"></output></div></details>`;
 let runs=[],active,serial=0,seek;
 const copies=[];
 function update(next){
  if(next!==runs){
   runs=next;
   $('body').replaceChildren(...runs.map((_,i)=>new Option('ABC'[i],String(i))));
  }
  const full=copies.length===4,ready=runs[0]?.data.length>=2;
  $('copy').disabled=full||!ready;
  const hint=full?t('Remove a trace to capture another.','移除一条曲线后可继续截取。'):ready?'':t('Run or step first.','请先运行或单步推进。');
  if($('hint').textContent!==hint)$('hint').textContent=hint;
 }
 function select(c){
  active=c;$('panel').hidden=!c;
  if(c){
   c.visible=true;
   const n=c.rows.length-1;
   $('start').max=$('end').max=n;$('start').value=0;$('end').value=n;
  }
  list();draw();update(runs);
 }
 function list(){
  $('list').replaceChildren();
  for(const c of copies){
   const row=document.createElement('div');row.className='tr-row';
   row.innerHTML=`<button data-pick aria-pressed="${c===active}">${t('Analyze','分析')}</button><input type=color style="width:3em" aria-label="${t('Color','颜色')}"><input type=text maxlength=32 style="width:10em" aria-label="${t('Name','名称')}"><button data-show ${c===active?'disabled':''}>${c.visible?t('Hide','隐藏'):t('Show','显示')}</button><button data-remove>${t('Remove','移除')}</button>`;
   const [color,name]=row.querySelectorAll('input');color.value=c.color;name.value=c.name;
   color.oninput=()=>{c.color=color.value;draw()};name.oninput=()=>{c.name=name.value};
   row.querySelector('[data-pick]').onclick=()=>select(c);
   row.querySelector('[data-show]').onclick=()=>{c.visible=!c.visible;list();draw()};
   row.querySelector('[data-remove]').onclick=()=>{copies.splice(copies.indexOf(c),1);if(c===active)select(copies[0]);else{list();draw();update(runs)}};
   $('list').append(row);
  }
 }
 $('copy').onclick=()=>{
  const r=runs[+$('body').value];if(!r||r.data.length<2||copies.length>=4)return;
  pause();
  const rows=r.data.map(([time,N,v,E,y,x,vx,vy],i,data)=>{
   const l=data[Math.max(0,i-1)],h=data[Math.min(data.length-1,i+1)];
   const diff=k=>(h[k]-l[k])/(h[0]-l[0]);
   return [time,x-r.origin[0],y-r.origin[1],vx,vy,diff(6),diff(7),v,N,E];
  });
  const c={rows,name:`${t('Run','实验')} ${++serial} · ${$('body').selectedOptions[0].text}`,color:colors.find(v=>!copies.some(c=>c.color===v))};
  copies.push(c);select(c);
 };
 function draw(){
  if(!active)return;
  const key=+$('metric').value,rows=active.rows,i=+$('start').value,j=+$('end').value;
  const a=rows[i],b=rows[j],{slope,area}=interval(rows,0,key,i,j);
  const lo=Math.min(i,j),hi=Math.max(i,j),segment=rows.slice(lo,hi+1).map(r=>[r[0],r[key]]);
  const fit=fitTime(segment,+$('degree').value);
  const l=rows[Math.max(0,j-1)],h=rows[Math.min(rows.length-1,j+1)],derivative=(h[key]-l[key])/(h[0]-l[0]);
  const visible=copies.filter(c=>c.visible),all=visible.flatMap(c=>c.rows),ys=all.map(r=>r[key]);
  const min=Math.min(...all.map(r=>r[0])),max=Math.max(...all.map(r=>r[0]));
  const bottom=Math.min(0,...ys),top=Math.max(0,...ys)|| (bottom===0?1:0);
  const x=v=>115+810*(v-min)/(max-min),y=v=>286-250*(v-bottom)/(top-bottom);
  const g=$('graph').getContext('2d');g.clearRect(0,0,960,340);g.font='22px system-ui';g.fillStyle='#c6dced';
  function line(points,color,width=2){g.beginPath();for(const p of points)g.lineTo(...p);g.strokeStyle=color;g.lineWidth=width;g.stroke()}
  for(const v of new Set([top,0,bottom])){line([[115,y(v)],[925,y(v)]],'#395066');g.fillText(fmt(v),5,y(v)+6,105)}
  g.fillText(`${fmt(min)} s`,115,323);g.fillText(`${fmt(max)} s`,780,323);g.fillText(labels[key-1],420,323);
  g.save();g.beginPath();g.rect(115,25,810,270);g.clip();
  for(const c of visible)line(c.rows.map(r=>[x(r[0]),y(r[key])]),c.color,c===active?5:3);
  for(const p of [a,b])line([[x(p[0]),25],[x(p[0]),295]],'#cedcea');
  g.setLineDash([9,6]);if(fit)line(segment.map(([v])=>[x(v),y(fit.predict(v))]),'#fff',3);
  line([min,max].map(v=>[x(v),y(b[key]+derivative*(v-b[0]))]),'#ffd057',3);g.restore();
  const text=[`${labels[key-1]} · ${fmt(a[0])} s: ${fmt(a[key])} → ${fmt(b[0])} s: ${fmt(b[key])}`,
   `${t('Slope','割线斜率')} ${fmt(slope)} · ${t('Tangent (gold)','切线斜率（金）')} ${fmt(derivative)} · ∫ dt ${fmt(area)}`,
   fit?`${t('Fit (white)','拟合（白）')}: ${fit.a?`(${fmt(fit.a)})t² + `:''}(${fmt(fit.b)})t + (${fmt(fit.c)}) · RMSE ${fmt(fit.rmse)}`:t('Select more samples.','请扩大采样区间。')];
  const theory=$('theory').valueAsNumber;
  if(Number.isFinite(theory)){const e=measurementError(b[key],theory);text.push(`${t('Absolute error','绝对误差')} ${fmt(e.absolute)} · ${t('Relative error','相对误差')} ${e.percent==null?'—':fmt(e.percent)+'%'}`)}
  $('report').textContent=text.join('\n');
  seek=px=>{let nearest=0;rows.forEach((r,k)=>{if(Math.abs(x(r[0])-px)<Math.abs(x(rows[nearest][0])-px))nearest=k});$('end').value=nearest;draw()};
 }
 for(const key of ['degree','start','end','theory','metric'])$(key).oninput=()=>{if(key==='metric')$('theory').value='';draw()};
 const graph=$('graph');graph.onpointerdown=e=>{graph.setPointerCapture(e.pointerId);seek(e.offsetX*960/graph.clientWidth)};
 graph.onpointermove=e=>{if(graph.hasPointerCapture(e.pointerId))seek(e.offsetX*960/graph.clientWidth)};
 return {update};
}
