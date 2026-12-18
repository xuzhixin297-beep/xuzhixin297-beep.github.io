import { validate, shoot, turn } from '../lib/workshop-engine.js';

const root=document.getElementById('arcade');
const {subject,cn}=root.dataset, math=subject==='math';
const t=(en,zh)=>cn==='true'?zh:en;
const body=root.querySelector('#game-body'), note=root.querySelector('#game-note');
const official=root.querySelector('#official'), workshop=root.querySelector('#workshop');
const prefix=`arcade:v1:${subject}:`;
const events={target:t('Hit target','击中目标'),trap:t('Hit trap','触碰陷阱'),miss:t('No hits','完全落空'),shot:t('Each shot','每次发射')};
const actions={score:t('Score ±','分数增减'),lives:t('Shots ±','次数增减'),win:t('Win','直接获胜'),lose:t('Lose','直接失败')};
const kinds={target:t('Target','目标'),trap:t('Trap','陷阱')};
let dirty=false;
function node(parent,tag,text='',cls=''){
    const el=document.createElement(tag); el.textContent=text; el.className=cls; parent.append(el); return el;
}
const row=p=>node(p,'div','','row');
function button(p,label,fn,primary=false){
    const b=node(p,'button',label,primary?'primary':''); b.type='button'; b.onclick=fn; return b;
}
function input(p,label,value,type='number',min,max){
    const f=node(node(p,'label',label),'input'); f.type=type; f.value=value;
    if(type==='number'){f.min=min; f.max=max; f.step='any'}
    return f;
}
function select(p,label,values,current,change){
    const s=node(p,'select'); s.setAttribute('aria-label',label);
    for(const [k,v] of Object.entries(values))s.add(new Option(v,k));
    s.value=current;s.onchange=()=>change(s.value);return s;
}
function show(isWorkshop){
    body.replaceChildren(); note.textContent='';
    official.setAttribute('aria-pressed',String(!isWorkshop));workshop.setAttribute('aria-pressed',String(isWorkshop));
}
function board(parent){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','-28 -18 650 448');parent.append(svg);
    function plot(tag,attrs,text=''){
        const e=document.createElementNS(svg.namespaceURI,tag);
        for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
        e.textContent=text;svg.append(e);return e;
    }
    function draw(level,points=[],hits=[],selected=-1){
        svg.replaceChildren();
        for(let i=0;i<=12;i++){
            const axis={stroke:i?'#32475d':'#93a5b9'},label={fill:'#afc1d7','font-size':19,'text-anchor':'middle'};
            plot('path',{d:`M${i*50} 0v400`,...axis});plot('text',{x:i*50,y:424,...label},i);
            if(i<=8){plot('path',{d:`M0 ${400-i*50}h600`,...axis});if(i)plot('text',{x:-15,y:407-i*50,...label},i)}
        }
        let path='',pen=false;
        for(const point of points){if(!point){pen=false;continue}path+=`${pen?'L':'M'}${point[0]*50} ${400-point[1]*50} `;pen=true}
        if(path)plot('path',{d:path,fill:'none',stroke:'var(--accent)','stroke-width':4,pathLength:1,class:'trace'});
        level.objects.forEach(({x,y,kind},i)=>{
            const cx=x*50,cy=400-y*50,color=kind==='trap'?'#ff8990':'#6debd4';
            if(i===selected)plot('circle',{cx,cy,r:24,stroke:'white',fill:'none','stroke-dasharray':'4 4'});
            plot('circle',{cx,cy,r:17.5,stroke:color,'stroke-width':3,fill:hits.includes(i)?color:'#122334'});
            plot('text',{x:cx,y:cy+7,'text-anchor':'middle','font-size':20,fill:hits.includes(i)?'#112134':color},kind==='trap'?'×':i+1);
        });
    }
    return {draw,svg};
}
function rulesText(level){return level.rules.map(r=>`${events[r.event]} → ${actions[r.action]} ${['score','lives'].includes(r.action)?r.value:''}`).join(' · ')}
function play(level,back){
    show(true);node(body,'h2',level.name);
    const grid=node(body,'div','','studio'),scene=node(grid,'div','','scene'),panel=node(grid,'form','','panel');
    const score=node(scene,'div','','score'),{draw}=board(scene);
    const result=node(scene,'div','','result');result.role='status';
    let state;
    node(panel,'p',math?t('Pass through the numbered targets. Avoid × traps.','让函数穿过编号目标，避开 × 陷阱。'):t('Launch from (0, 0). Aim for the numbered targets.','从 (0, 0) 发射，击中编号目标。'));
    const a=math?input(panel,'y =','x','text'):input(panel,t('Speed (m/s)','速度 (m/s)'),10,'number',1,30);
    const angle=math?null:input(panel,t('Angle (°)','角度 (°)'),45,'number',1,89);
    node(panel,'p',math?'x · pi · sin(x) · cos(x) · abs(x) · sqrt(x) · + − * / ^':`g = ${level.gravity} m/s²`);
    const controls=row(panel),fire=node(controls,'button',math?t('Plot','绘制'):t('Launch','发射'),'primary');
    function update(){score.textContent=`${t('Score','分数')} ${state.score}/${level.goal}　${t('Shots','剩余次数')} ${state.lives}`}
    function reset(){state={score:0,lives:level.attempts};fire.disabled=false;result.textContent='';update();draw(level)}
    button(controls,t('Restart','重来'),reset);reset();
    panel.onsubmit=e=>{
        e.preventDefault();if(fire.disabled)return;
        try{
            const {points,hits}=shoot(level,math?a.value:{speed:a.valueAsNumber,angle:angle.valueAsNumber});
            state=turn(level,state,hits);draw(level,points,hits);update();
            fire.disabled=state.outcome!=='playing';
            result.textContent=state.outcome==='win'?t('Victory!','挑战成功！'):state.outcome==='lose'?t('Game over · Restart to retry','挑战失败 · 可重来'):t(`${hits.length} hits · Try again`,`触碰 ${hits.length} 个物体 · 继续尝试`);
        }catch{result.textContent=t('Check your input. No shot spent.','输入无效，请检查。未扣次数。')}
    };
    node(panel,'small',t('RULES · Each shot costs one attempt. Hits can repeat.','规则 · 每次消耗一次机会，可重复命中。'));
    node(panel,'p',rulesText(level));
    node(panel,'p',level.objects.map((o,i)=>`${o.kind==='trap'?'×':i+1} (${o.x}, ${o.y})`).join('　'));
    button(panel,back?t('Back to editor','返回编辑'):t('Remix','改编关卡'),back||(()=>edit(structuredClone(level))));
}
function edit(level){
    show(true);
    const bar=row(body),name=input(bar,t('Level title','关卡名称'),level.name,'text');name.maxLength=60;
    name.oninput=()=>level.name=name.value;
    const grid=node(body,'div','','studio'),left=node(grid,'div'),scene=node(left,'div','','scene'),panel=node(grid,'div','','panel');
    const {draw,svg}=board(scene);svg.classList.add('edit');
    node(scene,'p',t('Tap the grid to move the selected object, or enter coordinates below.','点击网格移动选中物体，也可在下方输入坐标。'));
    const objects=node(left,'div','','panel');let selected=0;
    function numeric(p,label,obj,key,min,max,after=()=>{}){
        const f=input(p,label,obj[key],'number',min,max);
        f.oninput=()=>{obj[key]=f.valueAsNumber;dirty=true;if(f.validity.valid&&Number.isFinite(obj[key]))after()};
    }
    function render(){
        objects.replaceChildren();draw(level,[],[],selected);
        const tabs=row(objects);
        level.objects.forEach((o,i)=>button(tabs,`${i+1} · ${kinds[o.kind]}`,()=>{selected=i;render()},i===selected));
        const o=level.objects[selected],fields=row(objects);
        if(o){
            numeric(fields,'X',o,'x',1,11,()=>draw(level,[],[],selected));numeric(fields,'Y',o,'y',1,7,()=>draw(level,[],[],selected));
            button(fields,t('Remove','移除'),()=>{level.objects.splice(selected,1);selected=0;dirty=true;render()});
        }
        const add=row(objects);
        for(const kind of Object.keys(kinds))button(add,'＋ '+kinds[kind],()=>{
            selected=level.objects.push({x:6,y:3,kind})-1;dirty=true;render();
        }).disabled=level.objects.length>=24;
    }
    svg.onclick=e=>{
        const o=level.objects[selected];if(!o)return;
        const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
        o.x=Math.min(11,Math.max(1,Math.round(point.x/5)/10));o.y=Math.min(7,Math.max(1,Math.round((400-point.y)/5)/10));dirty=true;render();
    };
    render();node(panel,'h3',t('Game variables','游戏变量'));
    const settings=row(panel);
    numeric(settings,t('Shots','初始次数'),level,'attempts',1,20);numeric(settings,t('Win score','获胜分数'),level,'goal',1,999);
    if(!math)numeric(settings,'g (m/s²)',level,'gravity',1,20);
    node(panel,'h3',t('Event → Action','事件 → 动作'));
    node(panel,'small',t('One attempt per shot. Use signed integers. Loss overrides victory.','每发消耗一次机会。增减量用正负整数；直接失败优先。'));
    const rules=node(panel,'div');
    function rebuild(){
        rules.replaceChildren();
        level.rules.forEach((r,i)=>{
            const line=node(rules,'div','','row rule');
            select(line,t('Event','事件'),events,r.event,v=>r.event=v);
            select(line,t('Action','动作'),actions,r.action,v=>{r.action=v;r.value=0;rebuild()});
            if(['score','lives'].includes(r.action)){
                const f=node(line,'input');f.type='number';f.value=r.value;f.setAttribute('aria-label',t('Amount','增减值'));f.oninput=()=>r.value=f.valueAsNumber;
            }
            button(line,'−',()=>{level.rules.splice(i,1);dirty=true;rebuild()}).setAttribute('aria-label',t('Remove rule','移除规则'));
        });
        button(rules,t('+ Add rule','＋ 添加规则'),()=>{level.rules.push({event:'miss',action:'score',value:-1});dirty=true;rebuild()}).disabled=level.rules.length>=12;
    }
    rebuild();
    function checked(fn){return ()=>{
        try{fn(validate(level,subject))}catch{note.textContent=t('Check title, objects, coordinates and rule ranges.','请检查名称、物体、坐标和规则范围。至少一个物体和一条规则。')}
    }}
    button(bar,t('Test play','试玩'),checked(data=>play(data,()=>edit(level))),true);
    button(bar,t('Save new copy','保存本机副本'),checked(data=>{
        try{localStorage.setItem(prefix+crypto.randomUUID(),JSON.stringify(data));dirty=false;note.textContent=t('Saved in this browser.','已保存到本浏览器，在创意工坊中查看。')}
        catch{note.textContent=t('Storage unavailable. Copy a link instead.','存储不可用，请复制链接保留作品。')}
    }));
    button(bar,t('Share snapshot','分享快照'),checked(async data=>{
        const url=location.origin+location.pathname+'#level='+encodeURIComponent(JSON.stringify(data));
        note.textContent=t('Anyone with this link can play and remix this copy. It cannot be revoked.','任何持链接者都能游玩和改编这个副本。快照不可撤回。');
        const f=input(note,t('Snapshot link','快照链接'),url,'text');f.readOnly=true;f.select();
        try{await navigator.clipboard.writeText(url);if(f.isConnected)node(note,'small',t('Copied','已复制'))}catch{if(f.isConnected)node(note,'small',t('Copy manually','请手动复制'))}
    }));
}
body.addEventListener('input',e=>{if(!e.target.closest('form'))dirty=true});
function home(custom){
    if(dirty&&!confirm(t('Discard unsaved edits?','放弃未保存的更改？')))return;
    dirty=false;show(custom);
    if(location.hash)history.replaceState(null,'',location.pathname);
    if(!custom){
        node(body,'p',t('No official games yet.','暂无官方游戏。'));
        return;
    }
    const controls=row(body);
    button(controls,t('+ Create game','＋ 创建游戏'),()=>edit({v:1,subject,name:t('New level','新关卡'),gravity:10,attempts:4,goal:1,objects:[],rules:[]}),true);
    node(body,'h2',t('My local games','我的本机游戏'));node(body,'p',t('Only in this browser. Share a snapshot from the editor.','仅保存在此浏览器。可在编辑器中分享独立快照。'));
    try{
        for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
            let data;try{data=validate(JSON.parse(localStorage.getItem(key)),subject)}catch{note.textContent=t('Unreadable draft retained.','无法读取的草稿已保留。');continue}
            const card=node(body,'article');node(card,'h3',data.name);node(card,'small',rulesText(data));const tools=row(card);
            button(tools,t('Play','开始游戏'),()=>play(data),true);button(tools,t('Edit copy','编辑副本'),()=>edit(data));
            button(tools,t('Delete','删除'),()=>{if(confirm(t('Delete permanently?','永久删除此本机副本？')))try{localStorage.removeItem(key);home(true)}catch{note.textContent=t('Delete failed','删除失败')}});
        }
    }catch{note.textContent=t('Storage unavailable','本机存储不可用')}
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}});
official.onclick=()=>home(false);workshop.onclick=()=>home(true);
if(location.hash.startsWith('#level=')){
    try{if(location.hash.length>16000)throw Error();play(validate(JSON.parse(decodeURIComponent(location.hash.slice(7))),subject))}
    catch{home(true);note.textContent=t('Invalid or wrong-subject snapshot.','快照无效或学科不匹配。')}
}else home(false);
