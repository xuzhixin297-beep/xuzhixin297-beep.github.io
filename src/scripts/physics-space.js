import { camera, dt, limits, maxBalls, orbit, readSpace, settings, step } from '../lib/physics-space.js';

const palette = ['#5be4cf','#ffbb70','#b3aaff','#ff8fba','#99ddff','#d6ea82'];
const norm = p => Math.hypot(p.x, p.y, p.z);

function paint(canvas, balls, trails, config) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = canvas.getContext('2d');
    if (canvas.width !== Math.round(w*dpr)) canvas.width = Math.round(w*dpr);
    if (canvas.height !== Math.round(h*dpr)) canvas.height = Math.round(h*dpr);
    ctx.setTransform(dpr, 0, 0, dpr, w*dpr/2, h*dpr/2);
    ctx.clearRect(-w/2, -h/2, w, h);
    const project = camera(config);
    const reach = Math.max(0.5, ...balls.map(norm), ...trails.map(path => Math.max(...path.map(norm))));
    const scale = Math.min(w,h) * 0.36 / reach;
    const point = p => {
        const [x,y,z] = project(p);
        return [scale*x, -scale*y, z];
    };
    function line(path, color, width) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (const p of path) {
            const [x,y] = point(p);
            ctx.lineTo(x,y);
        }
        ctx.stroke();
    }
    const grid = 10 ** Math.floor(Math.log10(reach));
    const interval = grid * (reach/grid > 5 ? 2 : reach/grid < 2 ? 0.5 : 1);
    const end = Math.ceil(reach/interval) * interval;
    for (let i = -end; i <= end + interval/2; i += interval) {
        line([{x:i,y:-end,z:0},{x:i,y:end,z:0}], '#91b7cf38', 1);
        line([{x:-end,y:i,z:0},{x:end,y:i,z:0}], '#91b7cf38', 1);
    }
    ctx.font = '12px system-ui';
    ctx.fillStyle = '#c7d9e8';
    ctx.fillText(`${Number(interval.toPrecision(3))} m / □`, 12-w/2, 21-h/2);
    const zero = {x:0,y:0,z:0};
    for (const key of ['x','y','z']) {
        const p = {...zero, [key]: reach*1.12};
        line([zero,p], '#94afc9', 1.3);
        const [x,y] = point(p);
        ctx.fillText(key, x+4, y-3);
    }
    trails.forEach((path,i) => line([...path,balls[i]], palette[i%palette.length]+'b3', 1.8));
    const dots = balls.map((b,i) => ({i, pos:point(b), r:4+2*Math.cbrt(b.mass)}));
    dots.sort((a,b) => a.pos[2]-b.pos[2]);
    for (const {i,pos:[x,y],r} of dots) {
        ctx.fillStyle = palette[i%palette.length];
        ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
        ctx.fillText(String(i+1), x+r+2, y);
    }
}

export function space(host, t, embedded = false) {
    let config = orbit(), balls, trails, ticks, debt, last, frame, running = false;
    let selected = 0;
    host.replaceChildren();
    function el(parent, tag, text = '', cls = '') {
        const node = document.createElement(tag);
        node.className = cls;
        node.textContent = text;
        parent.append(node);
        return node;
    }
    function button(parent, label, action) {
        const b = el(parent, 'button', label);
        b.type = 'button'; b.onclick = action;
        return b;
    }
    const root = el(host, 'div', '', 'physics-space' + (embedded ? ' ps-reader' : ''));
    const stage = el(root, 'div', '', 'ps-stage');
    const canvas = el(stage, 'canvas');
    canvas.setAttribute('aria-label', t('3D trajectories. Drag to rotate or use the view sliders.', '三维轨迹。拖动旋转，或使用视角滑块。'));
    const bar = el(stage, 'div', '', 'ps-row');
    const runText = t('Run','运行');
    const run = button(bar, runText, () => {
        if (running) return pause();
        running = true;
        run.textContent = t('Pause','暂停');
        last = performance.now();
        frame = requestAnimationFrame(animate);
    });
    button(bar, t('Reset','复位'), reset);
    if (!embedded) button(bar, t('Step','单步'), () => { pause(); advance(); draw(); });
    const clock = el(bar, 'span');
    const sliders = el(stage, 'div', '', 'ps-grid');
    const ranges = {};
    for (const [key,label] of [['yaw',t('Yaw','方位角')],['pitch',t('Tilt','仰角')],['speed',t('Speed','倍速')]]) {
        const wrap = el(sliders,'label',label+' ');
        const output = el(wrap,'span');
        const input = el(wrap,'input');
        const [min,max] = settings[key];
        Object.assign(input, {type:'range', min, max, step:key==='speed' ? 0.1 : 1});
        ranges[key] = () => {
            input.value = config[key];
            output.textContent = input.value + (key==='speed' ? '×' : '°');
        };
        input.oninput = () => { config[key] = input.valueAsNumber; ranges[key](); draw(); };
    }
    let drag;
    canvas.onpointerdown = e => {
        canvas.setPointerCapture(e.pointerId);
        drag = {id:e.pointerId, x:e.clientX, y:e.clientY, yaw:config.yaw, pitch:config.pitch};
    };
    canvas.onlostpointercapture = e => { if (drag?.id === e.pointerId) drag = null; };
    canvas.onpointermove = e => {
        if (drag?.id !== e.pointerId) return;
        config.yaw = Math.round(drag.yaw + (e.clientX-drag.x)*0.6);
        config.yaw -= 360*Math.floor((config.yaw+180)/360);
        config.pitch = Math.max(-90, Math.min(90, Math.round(drag.pitch+(e.clientY-drag.y)*0.6)));
        ranges.yaw(); ranges.pitch(); draw();
    };
    el(stage,'small',t('Drag to rotate · Auto scale · Grid: xy plane','拖动旋转 · 自动缩放 · 网格为 xy 平面'));

    let refreshEditor;
    if (!embedded) {
        const panel = el(root,'div','','ps-editor');
        const row = el(panel,'div','','ps-row');
        const picker = el(row,'select');
        picker.setAttribute('aria-label', t('Particle','粒子'));
        picker.onchange = () => { selected = picker.selectedIndex; refreshEditor(); };
        const add = button(row,t('+ Add','＋ 添加'), () => {
            selected = config.balls.length;
            config.balls.push({x:0,y:selected,z:1,vx:1,vy:0,vz:0,mass:1});
            refreshEditor(); reset();
        });
        const remove = button(row,t('Remove','移除'), () => {
            config.balls.splice(selected,1);
            selected = Math.min(selected, config.balls.length-1);
            refreshEditor(); reset();
        });
        el(panel,'small',t('Initial conditions · Editing resets time','初始条件 · 修改后时间归零'));
        const fields = [];
        function group(title,keys) {
            el(panel,'strong',title);
            const grid = el(panel,'div','','ps-grid');
            for (const key of keys) {
                const label = el(grid,'label',key==='mass' ? t('Mass (kg)','质量 (kg)') : key==='gravity' ? 'g (−z, m/s²)' : key);
                const input = el(label,'input');
                const bounds = Object.hasOwn(limits,key) ? limits : settings;
                const [min,max] = bounds[key];
                Object.assign(input,{type:'number', min, max, step:'any', required:true});
                const target = () => bounds===limits ? config.balls[selected] : config;
                fields.push(() => { input.value = target()[key]; });
                input.onchange = () => {
                    if (!input.checkValidity()) {
                        input.value = target()[key];
                        status.textContent = t(`Use ${min} to ${max}. Previous value kept.`,`请输入 ${min} 到 ${max} 之间的值，已保留原值。`);
                        return;
                    }
                    status.textContent = '';
                    target()[key] = input.valueAsNumber;
                    reset();
                };
            }
        }
        group(t('Position (m)','位置 (m)'), ['x','y','z']);
        group(t('Velocity (m/s)','速度 (m/s)'), ['vx','vy','vz']);
        group(t('Mass & gravity','质量与引力'), ['mass','gravity','G']);
        const status = el(panel,'small');
        status.setAttribute('role','status');
        el(panel,'small',t('G: mutual gravity (m³/kg/s²); 0 turns it off. Softening 0.2 m. No collisions.', 'G：相互引力常数 (m³/kg/s²)，0 为关闭。软化长度 0.2 m，不模拟碰撞。'));
        button(panel,t('Load binary orbit','载入双星轨道'), () => restore(orbit()));
        refreshEditor = () => {
            status.textContent = '';
            picker.replaceChildren();
            config.balls.forEach((_,i) => el(picker,'option',t(`Particle ${i+1}`,`粒子 ${i+1}`)));
            picker.selectedIndex = selected;
            remove.disabled = config.balls.length===1;
            add.disabled = config.balls.length===maxBalls;
            fields.forEach(update => update());
        };
    }

    function draw() {
        paint(canvas, balls, trails, config);
        clock.textContent = `t = ${(ticks*dt).toFixed(3)} s`;
    }
    function advance() {
        step(balls,config);
        if (++ticks % 12 === 0) balls.forEach(({x,y,z},i) => {
            const path = trails[i];
            path.push({x,y,z});
            if (path.length > 300) path.shift();
        });
    }
    function animate(now) {
        if (!running || !canvas.isConnected || !canvas.clientWidth) return pause();
        debt += Math.max(0,Math.min((now-last)/1000,0.1))*config.speed;
        last = now;
        while (debt >= dt) { advance(); debt -= dt; }
        draw();
        frame = requestAnimationFrame(animate);
    }
    function pause() {
        running = false;
        cancelAnimationFrame(frame);
        run.textContent = runText;
    }
    function reset() {
        pause();
        ticks = debt = 0;
        balls = config.balls.map(b => ({...b}));
        trails = config.balls.map(b => [b]);
        draw();
    }
    function restore(value) {
        const next = readSpace(value);
        if (!next) return false;
        config = next;
        selected = 0;
        Object.values(ranges).forEach(update => update());
        refreshEditor?.();
        reset();
        return true;
    }
    restore(config);
    new ResizeObserver(draw).observe(canvas);
    return {snapshot: () => readSpace(config), restore, pause};
}
