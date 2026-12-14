// Pending vertices live only in the drawing layer. Commit one batch of normal rows.
export function drawingRows(tool, vertices, resolved) {
    const used = new Set(resolved.map(row => row.name));
    const texts = [];
    let next = 0;
    const names = vertices.map(({name,x,y}) => {
        if (name) return name;
        do {
            name = next < 26 ? String.fromCharCode(65 + next) : `P${next - 25}`;
            next++;
        } while (used.has(name));
        texts.push(`${name}=(${x}, ${y})`);
        return name;
    });
    if (tool === 'polygon') {
        names.forEach((name,i) => texts.push(`segment(${name},${names[(i+1)%names.length]})`));
    } else if (tool !== 'point') texts.push(`${tool}(${names.join(',')})`);
    return texts;
}

export function setupDrawing({lab,chart,t,current,append}) {
    const graph = chart.parentElement;
    const controls = document.createElement('div');
    controls.id = 'drawing-tools';
    controls.setAttribute('role','group');
    controls.setAttribute('aria-label',t('Drawing tools','作图工具'));
    const layer = document.createElement('div');
    layer.id = 'drawing-layer';
    layer.tabIndex = 0;
    layer.setAttribute('aria-label',t('Arrow keys to move, Enter to mark, Escape to cancel','方向键移动，回车选点，Esc 取消'));
    const preview = document.createElementNS('http://www.w3.org/2000/svg','svg');
    layer.append(preview);
    const hint = document.createElement('div');
    hint.id = 'drawing-hint';
    hint.setAttribute('role','status');
    graph.append(layer,controls,hint);
    let tool = '', vertices = [], cursor, listening = false;
    const tools = {point:t('Point','点'),line:t('Line','直线'),segment:t('Segment','线段'),circle:t('Circle','圆'),polygon:t('Polygon','多边形')};
    function button(label,action) {
        const el = document.createElement('button');
        el.type = 'button';
        el.textContent = label;
        el.onclick = action;
        controls.append(el);
        return el;
    }
    const buttons = Object.entries(tools).map(([key,label]) => {
        const el = button(label,()=>select(tool===key ? '' : key));
        el.dataset.draw = key;
        return el;
    });
    const finish = button(t('Close shape','闭合'),()=>commit(vertices));
    finish.id = 'drawing-finish';
    const cancel = button(t('Cancel','取消'),()=>select(''));
    cancel.id = 'drawing-cancel';
    function select(key) {
        tool = key;
        vertices = [];
        cursor = null;
        refresh();
        if (tool) layer.focus({preventScroll:true});
    }
    function axes() {
        const {xaxis:x,yaxis:y} = chart._fullLayout ?? {};
        if (x && y && x._length && y._length && chart.style.visibility !== 'hidden') return {x,y};
    }
    function named() {
        return current().resolved.filter(row=>row.visible && row.point && !row.error).map(row=>({name:row.name,...row.point}));
    }
    function position() {
        const view = axes();
        layer.hidden = !tool || !view;
        if (layer.hidden) return;
        const {x,y} = view;
        Object.assign(layer.style,{left:`${x._offset}px`,top:`${y._offset}px`,width:`${x._length}px`,height:`${y._length}px`});
        cursor = null;
        paint();
    }
    function refresh() {
        const {surface} = current();
        controls.hidden = !!surface;
        if (surface) tool = '';
        if (!tool || vertices.some(p=>p.name && !named().some(q=>q.name===p.name && p.x===q.x && p.y===q.y))) vertices = [];
        for (const el of buttons) el.setAttribute('aria-pressed',String(el.dataset.draw===tool));
        cancel.hidden = hint.hidden = !tool;
        finish.hidden = tool!=='polygon' || vertices.length<3;
        if (tool && chart.on && !listening) {
            chart.on('plotly_afterplot',position);
            chart.on('plotly_relayout',position);
            listening = true;
        }
        position();
        if (!tool) return;
        const n = vertices.length;
        hint.textContent = layer.hidden ? t('Show a 2D graph to draw.','请先显示二维图形。') :
            tool==='point' ? t('Tap to place a point','点击添加点') :
            tool==='circle' ? (n ? t('Pick a point on the circle','选择圆周上的点') : t('Pick the center','选择圆心')) :
            tool==='polygon' ? (n<3 ? t(`Pick vertex ${n+1}`,`选择第 ${n+1} 个顶点`) : t(`${n} vertices · Tap the first to close`,`${n} 个顶点 · 点击首点闭合`)) :
            n ? t('Pick the second point','选择第二个点') : t('Pick the first point','选择第一个点');
    }
    function paint() {
        const {x,y} = axes();
        const pixel = p=>[x.d2p(p.x),y.d2p(p.y)];
        const points = vertices.map(pixel);
        if (cursor) points.push(pixel(cursor));
        preview.replaceChildren();
        function draw(tag,attrs) {
            const node = document.createElementNS(preview.namespaceURI,tag);
            for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
            preview.append(node);
            return node;
        }
        if (points.length>1) {
            const [[cx,cy],[u,v]] = points;
            if (tool==='circle') {
                const radius = Math.hypot(cursor.x-vertices[0].x,cursor.y-vertices[0].y);
                draw('ellipse',{cx,cy,rx:Math.abs(x.d2p(vertices[0].x+radius)-cx),ry:Math.abs(y.d2p(vertices[0].y+radius)-cy)});
            } else if (tool==='line' && (u!==cx || v!==cy)) {
                const k = Math.hypot(x._length,y._length)/Math.hypot(u-cx,v-cy);
                draw('line',{x1:cx-k*(u-cx),y1:cy-k*(v-cy),x2:cx+k*(u-cx),y2:cy+k*(v-cy)});
            } else draw('polyline',{points:points.join(' ')});
        }
        for (const [cx,cy] of points) draw('circle',{cx,cy,r:5});
        if (cursor) {
            const [cx,cy] = pixel(cursor);
            draw('text',{x:cx>x._length/2?cx-9:cx+9,y:cy<23?cy+20:cy-9,'text-anchor':cx>x._length/2?'end':'start'}).textContent = cursor.name || `(${cursor.x}, ${cursor.y})`;
        }
    }
    function locate(px,py,radius) {
        const {x,y} = axes();
        let best;
        for (const p of [...vertices,...named()]) {
            const d = Math.hypot(x.d2p(p.x)-px,y.d2p(p.y)-py);
            if (d<radius) { radius=d; best=p; }
        }
        return best ?? {x:+x.p2d(px).toFixed(3),y:+y.p2d(py).toFixed(3)};
    }
    function commit(points) {
        const {rows,resolved,limit} = current();
        const texts = drawingRows(tool,points,resolved);
        if (texts.some(text=>text.length>160)) {
            hint.textContent = t('Shorten the point names first.','请先缩短点名。');
        } else if (rows.length+texts.length>limit || append(texts)===false) {
            hint.textContent = t(`Need ${texts.length} free rows. Remove rows or reuse points.`,`需要 ${texts.length} 个空位，请删行或复用已有点。`);
        } else select('');
    }
    function mark(p) {
        if (![p.x,p.y].every(Number.isFinite)) return;
        const index = vertices.findIndex(v=>v.x===p.x && v.y===p.y);
        if (tool==='polygon' && index===0 && vertices.length>=3) return commit(vertices);
        if (index>=0 || (tool==='point' && p.name)) {
            hint.textContent = t('Point already selected or present. Pick another spot.','该点已选或已存在，请另选位置。');
            return;
        }
        if (tool==='point' || (tool!=='polygon' && vertices.length)) return commit([...vertices,p]);
        vertices.push(p);
        refresh();
    }
    function pointer(event) {
        const rect = layer.getBoundingClientRect();
        return locate(event.clientX-rect.left,event.clientY-rect.top,event.pointerType==='touch'?18:10);
    }
    layer.onpointermove = event=>{
        if (!axes() || !event.isPrimary) return;
        cursor = pointer(event);
        paint();
    };
    layer.onpointerleave = ()=>{ cursor=null; if (axes()) paint(); };
    layer.onclick = event=>{ if (tool && axes()) mark(pointer(event)); };
    layer.onkeydown = event=>{
        if (!axes()) return;
        const {x,y} = axes();
        const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1],Enter:[0,0]}[event.key];
        if (!delta) return;
        event.preventDefault();
        const step = event.shiftKey ? 1 : 12;
        const px = (cursor?x.d2p(cursor.x):x._length/2)+step*delta[0];
        const py = (cursor?y.d2p(cursor.y):y._length/2)+step*delta[1];
        cursor = locate(Math.max(0,Math.min(x._length,px)),Math.max(0,Math.min(y._length,py)),event.shiftKey?1:7);
        if (event.key==='Enter') mark(cursor); else paint();
    };
    lab.addEventListener('keydown',event=>{
        if (tool && event.key==='Escape') {
            event.preventDefault();
            event.stopPropagation();
            const active = buttons.find(el=>el.dataset.draw===tool);
            select('');
            active.focus({preventScroll:true});
        }
    });
    refresh();
    return refresh;
}
