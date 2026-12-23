export function trackMeter(root,t,redraw){
 const button=(key,label)=>`<button type="button" data-meter="${key}">${label}</button>`;
 root.innerHTML=`<details data-track-meter><summary>${t('Measuring tools','测量仪器')}</summary>
  <div class="tr-row">${button('ruler',t('Two-point ruler','两点标尺'))}${button('erase',t('Clear ruler','清除标尺'))}<span data-distance aria-live="polite"></span></div>
  <div class="tr-row">${t('Simulation stopwatch','仿真秒表')} <span data-elapsed></span>${button('watch','')}${button('zero',t('Reset stopwatch','秒表归零'))}</div>
  <div class="tr-row">${t('Normal force','轨道法向力')} <span data-force></span>${button('record',t('Record','记录'))}${button('clear',t('Clear records','清空记录'))}</div>
  <ol data-records aria-live="polite"></ol></details>`;
 const $=s=>root.querySelector(s), btn=k=>$(`[data-meter=${k}]`);
 const panel=$('details'),distance=$('[data-distance]'),elapsed=$('[data-elapsed]'),force=$('[data-force]'),records=$('[data-records]');
 let points=[],picking=false,time=0,running=false,seconds=0;
 function ruler(){
  btn('ruler').setAttribute('aria-pressed',String(picking));
  btn('erase').disabled=!points.length;
  if(picking) distance.textContent=points.length?t('Tap the second point','点按第二点'):t('Tap two points on the track canvas','在轨道画布上点按两点');
  else if(points.length===2){
   const [[x,y],[u,v]]=points;
   distance.textContent=`d = ${Math.hypot(u-x,v-y).toFixed(3)} m · Δx ${(u-x).toFixed(3)} m · Δy ${(v-y).toFixed(3)} m`;
  }else distance.textContent='';
 }
 function watch(){
  btn('watch').textContent=running?t('Stop','停止'):t('Start','开始');
  elapsed.textContent=seconds.toFixed(3)+' s';
 }
 function reset(){
  points=[];picking=running=false;time=seconds=0;
  force.textContent='—';btn('record').disabled=btn('watch').disabled=true;
  ruler();watch();
 }
 btn('ruler').onclick=()=>{picking=!picking;points=[];ruler();redraw()};
 btn('erase').onclick=()=>{picking=false;points=[];ruler();redraw()};
 panel.ontoggle=()=>{if(!panel.open&&picking)btn('ruler').click()};
 btn('watch').onclick=()=>{running=!running;watch()};
 btn('zero').onclick=()=>{running=false;seconds=0;watch()};
 btn('record').onclick=()=>{
  const item=root.ownerDocument.createElement('li');
  item.textContent=`t = ${time.toFixed(3)} s · Δt = ${elapsed.textContent} · ${force.textContent}`+(points.length===2?' · '+distance.textContent:'');
  records.prepend(item);btn('clear').disabled=false;
 };
 btn('clear').onclick=()=>{records.replaceChildren();btn('clear').disabled=true};
 btn('clear').disabled=true;
 reset();
 function pick(point){
  if(!picking||!panel.open)return false;
  points.push(point);picking=points.length<2;ruler();redraw();return true;
 }
 function render(ctx,[ox,oy,s],runs,now){
  if(running&&runs.length)seconds+=Math.max(0,now-time);
  time=now;
  elapsed.textContent=seconds.toFixed(3)+' s';
  btn('record').disabled=btn('watch').disabled=!runs.length;
  force.textContent=runs.map(({p},i)=>`${'ABC'[i]??i+1}: ${p.N.toFixed(3)} N`).join(' · ')||'—';
  if(!points.length)return;
  const pixels=points.map(([x,y])=>[ox+x*s,oy-y*s]);
  ctx.save();ctx.strokeStyle=ctx.fillStyle='#ffdf67';ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(...pixels[0]);if(pixels.length===2)ctx.lineTo(...pixels[1]);ctx.stroke();
  for(const [x,y] of pixels){ctx.beginPath();ctx.arc(x,y,6,0,2*Math.PI);ctx.fill()}
  ctx.restore();
 }
 return {reset,render,pick};
}
