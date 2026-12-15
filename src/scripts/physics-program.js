import {compileProgram,dt,maxSource} from '../lib/physics-program.js';

const vectors = `A=point(2,3)
B=point(5,6)
v=vec(A,B)
θ=slider(0,360,30)
F=vec(A,(2+3cos(θ),3+3sin(θ)))
d=dot(v,F)`;
const motion = `A.mass=2
A.force=(5cos(t),5sin(t))`;
const format = n => Number(n.toFixed(3)).toString();
const coords = p => `(${format(p.x)}, ${format(p.y)})`;

function draw(canvas, values) {
    const w = canvas.clientWidth || 480, h = canvas.clientHeight || 340;
    const scale = Math.min(2,canvas.ownerDocument.defaultView.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w*scale)) canvas.width = Math.round(w*scale);
    if (canvas.height !== Math.round(h*scale)) canvas.height = Math.round(h*scale);
    const c = canvas.getContext('2d');
    c.setTransform(scale,0,0,scale,0,0);
    c.clearRect(0,0,w,h);
    const xs = [-1,8], ys = [-1,7], arrows = [], points = [];
    for (const [id,p] of values) {
        if (p.kind === 'point') {
            points.push([id,p]); xs.push(p.x); ys.push(p.y);
            if (p.force) arrows.push([`${id}.force`,p,p.force,'#ffad72']);
        } else if (p.kind === 'vec') arrows.push([id,p.start,p,'#62e1d2']);
    }
    for (const [,a,v] of arrows) { xs.push(a.x+v.x); ys.push(a.y+v.y); }
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.max(...ys), bottom = Math.min(...ys);
    const unit = Math.max(.000001,Math.min(Math.max(20,w-76)/(right-left),Math.max(20,h-68)/(top-bottom)));
    const x = n => w/2 + (n-(left+right)/2)*unit, y = n => h/2 - (n-(top+bottom)/2)*unit;
    function line(a,b,u,v) { c.beginPath(); c.moveTo(a,b); c.lineTo(u,v); c.stroke(); }
    c.font='12px system-ui'; c.fillStyle='#acc2d9'; c.lineWidth=1;
    const stride = 2**Math.max(0,Math.ceil(Math.log2(28/unit)));
    for (let i=Math.ceil(left/stride)*stride; i<=right; i+=stride) {
        c.strokeStyle=i?'#223a50':'#64849e'; line(x(i),0,x(i),h); c.fillText(String(i),x(i)+3,y(0)+15);
    }
    for (let i=Math.ceil(bottom/stride)*stride; i<=top; i+=stride) {
        c.strokeStyle=i?'#223a50':'#64849e'; line(0,y(i),w,y(i)); if(i)c.fillText(String(i),x(0)+3,y(i)-4);
    }
    function label(id,u,v,color) {
        c.fillStyle=color; c.font='bold 14px system-ui';
        c.fillText(id,Math.max(3,Math.min(u,w-c.measureText(id).width-5)),Math.max(16,Math.min(v,h-5)));
    }
    for (const [id,p,v,color] of arrows) {
        const u=x(p.x+v.x), r=y(p.y+v.y), len=Math.hypot(v.x,v.y)*unit;
        if (len<1) continue;
        c.strokeStyle=color; c.lineWidth=2.5; line(x(p.x),y(p.y),u,r);
        c.save(); c.translate(u,r); c.rotate(Math.atan2(-v.y,v.x));
        const size=Math.min(11,len*.4); line(-size,-size*.5,0,0); line(-size,size*.5,0,0); c.restore();
        label(id,(u+x(p.x))/2+5,(r+y(p.y))/2-7,color);
    }
    for (const [id,p] of points) {
        c.fillStyle='#f8fbff'; c.beginPath(); c.arc(x(p.x),y(p.y),p.force?7:5,0,Math.PI*2); c.fill();
        label(id,x(p.x)+8,y(p.y)-9,'#fff');
    }
}

export function program(host,t,embedded) {
    const doc=host.ownerDocument, win=doc.defaultView;
    const examples = [
        [t('Vectors + rotating force','向量与旋转力'),`${vectors}\n${motion}`],
        [t('Dot product','向量点积'),vectors],
        [t('Moving endpoint','运动的端点'),`A=point(0,0)
B=point(4cos(t),4sin(t))
v=vec(A,B)
length=sqrt(B.x^2+B.y^2)`],
        [t('Spring','弹簧振子'),`A=point(4,0)
k=slider(1,10,3)
A.mass=2
A.force=(-k*A.x,0)`]
    ];
    host.replaceChildren(); host.classList.add('physics-program');
    host.classList.toggle('pp-reader',!!embedded);
    function add(parent,tag,text='',key='') {
        const node=doc.createElement(tag); node.textContent=text;
        if(key)node.dataset.program=key;
        parent.append(node); return node;
    }
    const editor=add(host,'div','','editor'), stage=add(host,'div','','stage');
    editor.hidden=!!embedded;
    const picker=add(editor,'select');
    picker.setAttribute('aria-label',t('Load example','加载示例'));
    add(picker,'option',t('Load example…','加载示例…')).value='';
    examples.forEach(([title],i)=>{add(picker,'option',title).value=String(i);});
    const source=add(editor,'textarea'); source.rows=10; source.maxLength=maxSource;
    source.spellcheck=false; source.autocapitalize='off'; source.setAttribute('aria-label',t('Expressions','表达式'));
    const help=add(editor,'details'); add(help,'summary',t('Syntax and units','语法与单位'));
    add(help,'p',t('One assignment per line, in order. # starts a comment. Edits and sliders restart at t = 0. Only the last valid setup is saved.','每行一次赋值，按顺序定义，# 后为注释。编辑或调节滑块会回到初始时刻。仅保存最近有效的初始设置。'));
    add(help,'pre',`${vectors}\nx=B.x-B.y\n${motion}`);
    add(help,'p',t('vec(start,end) uses endpoints. dot(u,v) gives a scalar. slider(min,max,initial) uses constants. sin(θ) and cos(θ) use degrees; all other arguments use radians. Operators: + − * / ^, sqrt, abs, pi.','vec(起点,终点) 用端点定义；dot(u,v) 得到标量。slider(最小,最大,初值) 使用常数。sin(θ)、cos(θ) 直接传 θ 时用角度，其他参数用弧度。运算：+ - * / ^、sqrt、abs、pi。'));
    add(help,'p',t('t is seconds. Points follow formulas until assigned force (N, orange); then they start at rest with a = F/m (default 1 kg). No gravity or collisions. 64 statements, 4096 characters, ±10⁶.','t 为秒。点按公式定位，指定力（橙色，N）后从静止起按 a = F/m 运动，默认质量 1 kg。无重力或碰撞。上限 64 条语句、4096 字符、数值 ±10⁶。'));
    const bar=add(stage,'div','','bar');
    const play=add(bar,'button','','play'), step=add(bar,'button',t('Step','单步'),'step'), reset=add(bar,'button',t('Reset','复位'),'reset');
    for (const button of [play,step,reset]) button.type='button';
    const clock=add(bar,'span'), status=add(stage,'div','','status'); status.setAttribute('role','status');
    const canvas=add(stage,'canvas'); canvas.setAttribute('aria-label',t('Points, vectors and forces','点、向量和力'));
    const sliders=add(stage,'div','','sliders'), readout=add(stage,'div','','readout');
    let model, running=false, frame, previous, debt=0;
    function render() {
        clock.textContent=`t = ${model.time.toFixed(3)} s`;
        draw(canvas,model.values);
        const lines=[];
        for(const [id,p] of model.values) {
            lines.push(`${id} = ${typeof p==='number'?format(p):coords(p)}`);
            if(p.force)lines.push(`${id}.force = ${coords(p.force)} N`);
        }
        readout.textContent=lines.join('   ·   ');
    }
    function pause() {
        running=false; win.cancelAnimationFrame(frame); previous=undefined; debt=0;
        play.textContent=t('Play','播放'); play.setAttribute('aria-pressed','false'); step.disabled=play.disabled;
    }
    function error(err) {
        pause(); status.textContent=err.message; play.disabled=step.disabled=true;
    }
    function advance(now) {
        if(!running)return;
        debt+=Math.min(.05,(now-(previous??now))/1000); previous=now;
        try { while(debt>=dt){model.step(); debt-=dt;} }
        catch(err){error(err);}
        render(); if(running)frame=win.requestAnimationFrame(advance);
    }
    function apply(next,rebuild=true) {
        play.disabled=false; pause(); model=next; status.textContent='';
        source.removeAttribute('aria-invalid');
        if(rebuild) {
            source.value=model.snapshot().source;
            sliders.replaceChildren();
            for(const [id,{min,max,value}] of model.controls){
                const label=add(sliders,'label'), text=add(label,'span',`${id} = ${value}`);
                const input=add(label,'input'); input.type='range'; input.min=min; input.max=max; input.step='any'; input.value=value;
                input.setAttribute('aria-label',id);
                input.oninput=()=>{
                    const cfg=model.snapshot(); cfg.sliders[id]=input.valueAsNumber;
                    try { apply(compileProgram(cfg.source,cfg.sliders,t),false); text.textContent=`${id} = ${format(input.valueAsNumber)}`; }
                    catch(err){input.value=model.controls.get(id).value; error(err);}
                };
            }
        }
        for(const input of sliders.querySelectorAll('input'))input.disabled=false;
        render();
    }
    function restore(config) {
        let candidate;
        try {
            if(!Array.isArray(config.balls)||config.balls.length)return false;
            candidate=compileProgram(config.source,config.sliders,t);
        } catch {return false;}
        apply(candidate); return true;
    }
    picker.onchange=()=>{
        if(!picker.value)return;
        const value=examples[+picker.value][1]; picker.value='';
        if(source.value!==model.snapshot().source || !examples.some(([,s])=>s===source.value)) {
            if(!win.confirm(t('Replace your expressions?','替换当前表达式？')))return;
        }
        apply(compileProgram(value,{},t));
    };
    source.oninput=()=>{
        const start=source.selectionStart, end=source.selectionEnd;
        try { apply(compileProgram(source.value,{},t)); source.setSelectionRange(start,end); }
        catch(err){
            error(err); source.setAttribute('aria-invalid','true');
            status.textContent+=t(' · Showing last valid scene. Reset to revert.',' · 显示最近有效场景，复位可撤销错误。');
            for(const input of sliders.querySelectorAll('input'))input.disabled=true;
        }
    };
    play.onclick=()=>{
        if(running)return pause();
        running=true; step.disabled=true; play.textContent=t('Pause','暂停'); play.setAttribute('aria-pressed','true');
        frame=win.requestAnimationFrame(advance);
    };
    step.onclick=()=>{try{model.step();render();}catch(err){error(err);}};
    reset.onclick=()=>restore(model.snapshot());
    apply(compileProgram(examples[0][1],{},t));
    if(win.ResizeObserver)new win.ResizeObserver(()=>draw(canvas,model.values)).observe(canvas);
    return {snapshot:()=>model.snapshot(),restore,pause,canSave:()=>!source.hasAttribute('aria-invalid')};
}
