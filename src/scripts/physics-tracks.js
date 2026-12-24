import {trackAnalysis} from './track-analysis.js';
import {makeTrack} from '../lib/physics-tracks.js';
import {renderTrack} from './track-view.js';

import {trackMeter} from './track-meter.js';
import {trackSweep} from './track-sweep.js';

import {trackGates} from './track-gates.js';

const flat=()=>({points:[[-1,0],[13,0]],bounce:.5});
const presets={
 loop:['Vertical loop','竖直圆环','5*sin(u)','5*(1-cos(u))',0,2*Math.PI,true,.5],
 oval:['Ellipse','椭圆','7*sin(u)','4*(1-cos(u))',0,2*Math.PI,true,.5],
 arc:['Circular arc','圆弧','5*sin(u)','5*cos(u)',-1.4,1.4,false,.5],
 line:['Straight','直线','u','0',-6,6,false,0],
 incline:['Slope','斜面','u','3-u/2',-6,6,false,0],
 bowl:['Parabola','抛物线','u','0.2*u^2',-6,6,false,0],
 wave:['Sine','正弦','u','2*sin(u)',-6,6,false,0],
 custom:['Control points','控制点','u','0',0,1,false,0]
};
function preset(id){
 const [,,x,y,lo,hi,closed,start]=presets[id];
 return {balls:[],x,y,lo,hi,closed,start,points:id==='custom'?[[-6,4],[-2,-1],[2,2],[6,0]]:[],mode:'contact',side:1,g:9.8,mass:1,mu:0,speeds:id==='loop'?[6,7,8]:[2],law:'7*t'};
}
const keys=Object.keys(preset('loop'));
function prepare(raw){
 const c=structuredClone(Object.fromEntries(keys.map(k=>[k,raw[k]])));
 if(!Array.isArray(c.balls)||c.balls.length||!Array.isArray(c.points)||!Array.isArray(c.speeds)||c.speeds.length>3||
    !['x','y','law'].every(k=>typeof c[k]==='string'&&c[k].length<=256)||typeof c.closed!=='boolean'||
    ![c.g,c.mass,c.mu,c.start,c.lo,c.hi,...c.speeds].every(Number.isFinite)||!c.points.every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite)))throw Error();
 if(raw.landing!==undefined){
  const {points,bounce}=raw.landing;
  c.landing=structuredClone({points,bounce});
 }
 const track=makeTrack(c),path=Array.from({length:601},(_,i)=>track.at(i/600));
 const runs=(c.mode==='drive'?[0]:c.speeds).map(v=>({p:track.spawn(v),trail:[],data:[]}));
 return {c,track,path,runs};
}
export function tracks(host,t){
 const $=s=>host.querySelector(s),field=k=>$(`[name="${k}"]`);
 const input=(key,title,type='number')=>`<label>${title}<input name="${key}" type="${type}" ${type==='number'?'step="any"':'maxlength="256"'}></label>`;
 const check=(key,title,on=false)=>`<label><input type="checkbox" name="${key}" ${on?'checked':''}> ${title}</label>`;
 const button=(key,label)=>`<button type="button" data-do="${key}">${label}</button>`;
 host.innerHTML=`<section class="tr-stage">
 <div class="tr-row">${button('loop',t('Loop · compare','圆环对照'))}${button('bottom',t('Launch from bottom','最低点出发'))}${button('jump',t('Bounce demo','反弹演示'))}<b data-clock></b></div>
 <canvas width="960" height="610" aria-label="${t('Track, forces and paths','轨道、受力与轨迹')}"></canvas>
 <div class="tr-row">${button('play','▶')}${button('step','+ 1/60 s')}${button('reset',t('Restart','回到起点'))}<select name="rate" aria-label="${t('Speed','播放倍率')}"><option value="0.1">0.1×</option><option selected value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></div>
 <div role="status"></div><div data-meter class="tr-tool"></div><div data-gates class="tr-tool"></div><div data-read></div>
 <div class="tr-row">${check('vectors',t('Vectors','矢量'),true)}${check('curve',t('Curvature center','曲率中心'))}${check('trail',t('Trails','残影'),true)}${check('auto',t('Pause on release','脱轨暂停'))}</div>
 <small>${t('Blue: velocity · gold: weight · pink: reaction · × release. Arrows show direction with capped lengths.','蓝：速度 · 金：重力 · 粉：轨道力 · × 脱轨点。箭头长度有上限。')}</small>
 <div class="tr-row"><select name="metric" aria-label="${t('Graph','绘图')}"><option value="1">N (N)</option><option value="2">v (m/s)</option><option value="3">E (J)</option><option value="4">y (m)</option></select><small>${t('vs time · last 20 s','随时间变化 · 最近 20 秒')}</small>${button('csv','↓ CSV')}</div><canvas width="960" height="180" data-plot aria-label="${t('Time series','时间曲线')}"></canvas>
 <div data-analysis class="tr-tool"></div>
 <div data-sweep class="tr-tool"></div>
 </section><aside>
 <strong>${t('01 · Motion','01 · 运动条件')}</strong>
 <label>${t('Constraint','约束')}<select name="mode"><option value="contact">${t('One-sided','单侧接触')}</option><option value="rail">${t('Two-sided','双侧导轨')}</option><option value="drive">${t('Prescribed','指定运动')}</option></select></label>
 <label>${t('Normal','支持方向')}<select name="side"><option value="1">${t('Left of increasing u','沿参数正向的左侧')}</option><option value="-1">${t('Right','右侧')}</option></select></label>
 ${input('start',t('Start · 0–1','起点比例 0–1'))}${input('speeds',t('Speeds (m/s) · up to 3','初速度 (m/s) · 逗号分隔，最多 3 个'),'text')}${input('law',t('Arc offset s(t) · m','弧长位移 s(t) · m'),'text')}
 <div class="tr-pair">${input('mass','m (kg)')}${input('g','g (m/s²)')}${input('mu','μ')}</div>
 <p data-critical></p><small>${t('Ideal point masses, independent runs. After release: gravity and optional landing surface. Edits restart time.','各质点独立对照。脱轨后做抛体运动，可另设着陆面。修改条件会重置时间。')}</small>
 <hr><strong>${t('02 · Track','02 · 轨道形状')}</strong>
 <details class="tr-tool" data-landing><summary>${t('Landing surface','着陆面')} · <span data-active></span></summary>
 <small>${t('After release only. Hit the green segments from above. No return to the original track.','仅脱轨后生效。从上方撞击绿色折线，不会重新吸附到原轨道。')}</small>
 <label>${t('2–32 points in increasing x · x,y in metres, one pair per line','2–32 点，按 x 递增 · 每行 x,y（米）')}<textarea rows="4" maxlength="2048" name="ground"></textarea></label>
 ${input('bounce',t('Restitution · 0 to 1','恢复系数 · 0 至 1'))}
 <div class="tr-row">${button('land',t('Apply & restart','应用并重置'))}${button('off',t('Disable','停用'))}</div>
 <small data-feedback role="status"></small></details>
 <details class="tr-tool" data-terrain><summary>${t('Custom terrain','自定义地形')}</summary>
 <label>${t('Height profile','高程预设')}<select name="profile">
 <option value="6,5,2,0,1,3,2,0">${t('Rolling hills','起伏山丘')}</option>
 <option value="5,3,1,0,1,3,5">${t('Valley','山谷')}</option>
 <option value="5,5,4,2,1,1,2">${t('Ski jump','跳台')}</option></select></label>
 <label>${t('Heights (m) · 2–64 values','高度 (m) · 2–64 个数')}<textarea name="heights" rows="2">6,5,2,0,1,3,2,0</textarea></label>
 <div class="tr-pair">${input('leftX',t('Left x (m)','左端 x (m)'))}${input('spacing',t('Spacing (m)','水平间距 (m)'))}</div>
 <small>${t('Smooth open track. Keeps motion settings; starts on the left. Drag points to refine.','生成平滑开放轨道，保留运动条件，从左端出发。可拖动控制点微调。')}</small>
 <div class="tr-row">${button('terrain',t('Apply terrain','应用地形'))}<span role="alert"></span></div></details>
 <label>${t('Replace with','替换为')}<select name="preset"><option value="">${t('Choose a shape','选择形状')}</option>${Object.entries(presets).map(([id,a])=>`<option value="${id}">${t(a[0],a[1])}</option>`).join('')}</select></label>
 <div data-eq>${input('x','x(u)','text')}${input('y','y(u)','text')}<div class="tr-pair">${input('lo','u min')}${input('hi','u max')}</div><small>${t('For y=f(x) set x=u. Use * for products; angles in radians.','函数轨道令 x=u，例如 y=2*sin(u)。乘法写 *，角度用弧度。')}</small></div>
 ${check('closed',t('Join ends','闭合轨道'))}
 <div class="tr-row">${button('convert',t('Edit as points','转为控制点'))}${button('clear',t('Draw new','清空重画'))}${button('undo',t('Undo edit','撤销编辑'))}</div>
 <div data-points><small>${t('Tap to extend, drag handles or draw a stroke. Each stroke continues the last.','点按延长、拖动圆点调整，或按住绘制。下一笔从上一段末端接续。')}</small><label>${t('Point','控制点')}<select name="point"></select></label><div class="tr-pair">${input('px','x')}${input('py','y')}</div><div class="tr-row">${button('add',t('Append','追加点'))}${button('remove',t('Delete point','删除点'))}</div></div>
 ${button('revert',t('Restore last valid setup','恢复上次有效设置'))}</aside>`;
 const canvas=$('canvas'),status=$('.tr-stage > [role=status]'),btn=k=>$(`[data-do=${k}]`);
 let model,draft,editing=false,valid=false,playing=false,last,credit=0,transform,drag,selected=0,steps=0,history=[];
 const analysis=trackAnalysis($('[data-analysis]'),t,pause);
 const gates=trackGates($('[data-gates]'),t,render);
 const meter=trackMeter($('[data-meter]'),t,render),sweep=trackSweep($('[data-sweep]'),t);
 field('leftX').value=-7;field('spacing').value=2;
 function pause(){playing=false;btn('play').textContent=t('▶ Play','▶ 运行')}
 function render(){
  analysis.update(valid?model.runs:[]);
  transform=renderTrack(host,t,model,draft,editing,selected,drag?.view,!valid);
  if(valid&&!drag)gates.render(canvas.getContext('2d'),transform);
  meter.render(canvas.getContext('2d'),transform,valid?model.runs:[],steps/240);
  $('[data-clock]').textContent=(steps/240).toFixed(2)+' s';
 }
 function sample(){
  for(const r of model.runs){
   const p=r.p,v=Math.hypot(p.vx,p.vy);

   r.trail.push([p.x,p.y]);if(r.trail.length>300)r.trail.shift();
   r.origin??=[p.x,p.y];
   r.data.push([p.t,p.N,v,model.c.mass*(v*v/2+model.c.g*p.y),p.y,p.x,p.vx,p.vy]);if(r.data.length>1201)r.data.shift();
  }
 }
 function fields(){
  for(const key of keys){const el=field(key);if(!el)continue;if(key==='closed')el.checked=draft.closed;else el.value=key==='speeds'?draft.speeds.join(', '):draft[key]}
  field('preset').value='';
  const surface=draft.landing??flat();
  field('ground').value=surface.points.map(pair=>pair.join(', ')).join('\n');
  field('bounce').value=surface.bounce;
  $('[data-active]').textContent=draft.landing?t('On','已启用'):t('Off','未启用');
  $('[data-feedback]').textContent='';
  btn('off').disabled=!draft.landing;
 }
 function points(){
  $('[data-eq]').hidden=editing;$('[data-points]').hidden=!editing;
  const pts=draft.points;selected=Math.max(0,Math.min(selected,pts.length-1));
  field('point').replaceChildren(...pts.map((_,i)=>new Option(String(i+1),String(i))));field('point').value=String(selected);
  [field('px').value,field('py').value]=pts[selected]??[0,0];
 }
 function install(next){
  pause();model=next;valid=true;steps=credit=0;sample();gates.sample(model.runs);status.textContent='';
  const c=model.c,a=model.track.at(c.start),k=c.side*a.k;
  const threshold=-c.side*c.g*a.tx/k;
  $('[data-critical]').textContent=c.mode==='contact'&&k>0&&threshold>0?`${t('Local contact threshold','起点接触临界速度')} ≥ ${Math.sqrt(threshold).toFixed(3)} m/s · N = 0 ${t('at equality','（临界时）')}`:'';
  render();
 }
 function apply(){
  pause();gates.reset();meter.reset();points();const drive=draft.mode==='drive';field('law').parentElement.hidden=!drive;field('speeds').parentElement.hidden=drive;field('mu').disabled=drive;
  try{if(editing&&draft.points.length<2)throw Error();install(prepare(draft))}
  catch{valid=false;$('[data-critical]').textContent='';status.textContent=editing&&draft.points.length<(draft.closed?3:2)?t('Add more points.','请继续添加控制点。'):t('Check expressions, endpoints and numbers. Playback and saving disabled.','请检查公式、端点和数值。运行与保存已停用。');render()}
  sweep.reset(valid?model.c:null);
  for(const key of ['play','step','reset','csv','convert'])btn(key).disabled=!valid;
 }
 function load(c){draft=structuredClone(c);editing=!!draft.points.length;selected=0;fields();apply()}
 function remember(){history.push(structuredClone({draft,editing,selected}));if(history.length>32)history.shift()}
 function advance(n){
  try{for(let i=0;i<n;i++){
   let released=false;
   for(const r of model.runs){const p=r.p,was=p.free;model.track.step(p,1/240);if(!was&&p.free)released=true;}
   gates.sample(model.runs);
   steps++;if(steps%4===0||released)sample();
   if(released&&field('auto').checked){pause();status.textContent=t('Released · press play for free flight','已脱轨 · 继续运行可观察抛体运动');break}
   if(steps>=240*120){pause();status.textContent=t('120 s reached. Restart to repeat.','已达到 120 秒，请重置。');break}
  }}catch{pause();status.textContent=t('Motion outside valid range. Check the law or reset.','运动超出有效范围，请检查运动方程或重置。')}
  render();
 }
 let frame;
 function tick(now){if(!playing)return;credit+=Math.min(.08,(now-last)/1000)*240*Number(field('rate').value);last=now;const n=Math.floor(credit);credit-=n;if(n)advance(n);if(playing)frame=requestAnimationFrame(tick)}
 host.onchange=e=>{
  const el=e.target,k=el.name;
  if(el.closest('[data-analysis],[data-sweep],[data-meter],[data-gates]'))return;
  if(k==='profile'){field('heights').value=el.value;return}
  if(k==='point'){selected=+el.value;points();render();return}
  if(k==='preset'&&el.value){remember();load(preset(el.value));return}
  if(!keys.includes(k)&&k!=='px'&&k!=='py'){render();return}
  remember();
  if(k==='px'||k==='py'){if(draft.points.length)draft.points[selected][k==='px'?0:1]=el.valueAsNumber;else return}
  else if(k==='speeds')draft.speeds=el.value.split(/[,，]/).map(x=>x.trim()?Number(x):NaN);
  else draft[k]=k==='closed'?el.checked:k==='side'?+el.value:el.type==='number'?el.valueAsNumber:el.value;
  apply();
 };
 host.onclick=e=>{
  const k=e.target.dataset.do;if(!k)return;
  if(k==='jump'){
   remember();return load({...preset('line'),lo:-5,hi:0,y:'4.9',speeds:[5],landing:flat()});
  }
  if(k==='land'||k==='off'){
   const error=$('[data-feedback]');
   if(!valid){error.textContent=t('Restore valid track settings first.','请先恢复有效轨道设置。');return}
   const next={...model.c};
   if(k==='off')delete next.landing;
   else {
    const points=field('ground').value.trim().split(/[\n;；]/).map(row=>row.split(/[,，]/).map(v=>v.trim()?Number(v):NaN));
    next.landing={points,bounce:field('bounce').valueAsNumber};
    try{prepare(next)}catch{
     error.textContent=t('Not applied. Check x order, coordinate pairs (±10000 m) and restitution.','未应用。请检查 x 顺序、坐标对（±10000 米）及恢复系数。');return;
    }
   }
   remember();load(next);error.textContent=t('Updated. Time reset.','已更新，时间已重置。');return;
  }
  if(k==='terrain'){
   const heights=field('heights').value.trim().split(/(?:\s*[,，]\s*|\s+)/).map(x=>x?Number(x):NaN);
   const x=field('leftX').valueAsNumber,dx=field('spacing').valueAsNumber;
   const error=$('[data-terrain] [role=alert]');
   if(!valid){error.textContent=t('Restore a valid setup first.','请先恢复有效设置。');return}
   const next={...model.c,closed:false,start:0,points:heights.map((y,i)=>[x+i*dx,y])};
   try{
    if(!(dx>0)||heights.length<2||heights.length>64)throw Error();
    prepare(next);
   }catch{error.textContent=t('Check heights, coordinates and positive spacing.','请检查高度、坐标和间距，间距须为正。');return}
   error.textContent='';remember();load(next);canvas.scrollIntoView({block:'nearest'});return;
  }
  if(k==='play'){
   if(playing)return pause();if(steps>=28800)return;
   cancelAnimationFrame(frame);playing=true;last=performance.now();status.textContent='';btn(k).textContent=t('Ⅱ Pause','Ⅱ 暂停');frame=requestAnimationFrame(tick);return;
  }
  if(k==='step'){pause();if(steps<28800)advance(4);return}
  if(k==='reset'||k==='revert')return load(model.c);
  if(k==='csv'){
   const data=['particle,t_s,N_N,v_m_s,E_J,y_m',...model.runs.flatMap((r,i)=>r.data.map(row=>[i+1,...row.slice(0,5)].join(',')))];
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data.join('\n')],{type:'text/csv'}));a.download='tracks.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;
  }
  if(k==='undo'){if(!history.length)return;({draft,editing,selected}=history.pop());fields();apply();return}
  remember();
  if(k==='loop')return load(preset('loop'));
  if(k==='bottom'){
   const loop=preset('loop'),ring=makeTrack(loop),height=ring.at(.5).y-ring.at(0).y;
   const v=Math.sqrt(loop.g*(1/ring.at(.5).k+2*height));
   return load({...loop,start:0,speeds:[v-.5,v,v+.5]});
  }
  if(k==='clear'){editing=true;draft.points=[];draft.closed=false;draft.start=0;field('closed').checked=false;field('start').value=0}
  if(k==='convert'){editing=true;draft.points=model.path.filter((_,i)=>i%30===0&&(!draft.closed||i<600)).map(p=>[p.x,p.y])}
  if(k==='remove')draft.points.splice(selected,1);
  if(k==='add'&&draft.points.length<64){const [x,y]=draft.points.at(-1)??[-1,0];selected=draft.points.push([x+1,y])-1}
  apply();
 };
 function pos(e){const b=canvas.getBoundingClientRect(),v=drag?.view??transform;return [(e.clientX-b.left)*960/b.width,(e.clientY-b.top)*610/b.height].map((a,i)=>+((a-v[i])/(i?-v[2]:v[2])).toFixed(3))}
 canvas.onpointerdown=e=>{
  if(drag||e.button!==0)return;
  const a=pos(e);
  if(valid&&meter.pick(a))return;
  if(!editing)return;
  pause();remember();const pts=draft.points;
  const i=pts.findIndex(p=>Math.hypot(p[0]-a[0],p[1]-a[1])*transform[2]<26);
  if(i<0&&pts.length>=64)return;
  drag={view:transform,draw:i<0,id:e.pointerId};selected=i<0?pts.push(a)-1:i;canvas.setPointerCapture(e.pointerId);points();render();
 };
 canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;const a=pos(e),pts=draft.points;
  if(drag.draw){const b=pts.at(-1);if(pts.length>=64||Math.hypot(b[0]-a[0],b[1]-a[1])*transform[2]<38)return;selected=pts.push(a)-1}
  else pts[selected]=a;render();
 };
 canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId){drag=null;apply()}};
 load(preset('loop'));
 return {pause,canSave:()=>valid&&!drag,snapshot:()=>structuredClone(model.c),restore(raw){try{const next=prepare(raw);history=[];load(next.c);return true}catch{return false}}};
}
