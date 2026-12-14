// The selection pattern determines whether to snap a point or pick a curve.
const patterns = {
    point:'p', distance:'pp', angle:'ppp', slope:'pp', pointline:'pl', lineangle:'ll',
    radius:'c', circumference:'c', disk:'c', midpoint:'pp', perp:'pl', parallel:'pl',
    foot:'pl', perpbisector:'pp', bisector:'ppp', circumcircle:'ppp', incircle:'ppp',
    reflect:'pl', central:'pp', tangent:'pc', tangent2:'pc', intersect:'oo', intersect2:'oo'
};
const polygons = new Set(['polygon','area','perimeter']);
const commands = {pointline:'distance',lineangle:'angle',disk:'area',central:'reflect',tangent2:'tangent',intersect2:'intersect'};

// Pending vertices live only in the drawing layer. Commit one batch of normal rows.
export function drawingRows(tool, vertices, resolved, assignments=[]) {
    const used = new Set(resolved.map(row => row.name));
    const texts = [];
    let next = 0;
    const names = vertices.map(({name,x,y,index}) => {
        if (name) return name;
        do {
            name = next < 26 ? String.fromCharCode(65 + next) : `P${next - 25}`;
            next++;
        } while (used.has(name));
        used.add(name);
        if (index!==undefined) assignments.push({index,name});
        else texts.push(`${name}=(${x}, ${y})`);
        return name;
    });
    if (tool === 'polygon') {
        names.forEach((name,i) => texts.push(`segment(${name},${names[(i+1)%names.length]})`));
    } else if (tool !== 'point') {
        if (tool.endsWith('2')) names.push('2');
        const expression = `${commands[tool] ?? tool}(${names.join(',')})`;
        if (['midpoint','foot','reflect','central','intersect','intersect2'].includes(tool)) {
            let i=1;
            while (used.has(`P${i}`)) i++;
            texts.push(`P${i}=${expression}`);
        } else texts.push(expression);
    }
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
    const labels = document.createElement('div');
    labels.id = 'drawing-measures';
    labels.setAttribute('aria-hidden','true');
    graph.append(layer,controls,hint,labels);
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
    const advanced = document.createElement('select');
    advanced.id = 'drawing-advanced';
    advanced.setAttribute('aria-label',t('Measurements and constructions','测量与构造'));
    function option(group,key,label) {
        const item = document.createElement('option');
        item.value = key;
        item.textContent = label;
        group.append(item);
    }
    option(advanced,'',t('More…','更多…'));
    function group(label,items) {
        const group = document.createElement('optgroup');
        group.label = label;
        for (const [key,value] of Object.entries(items)) option(group,key,value);
        advanced.append(group);
    }
    group(t('Measure','测量'),{
        distance:t('Distance','两点距离'),angle:t('Angle (°)','角度 (°)'),slope:t('Slope','斜率'),
        area:t('Polygon area','多边形面积'),perimeter:t('Polygon perimeter','多边形周长'),
        radius:t('Radius','半径'),circumference:t('Circumference','圆周长'),disk:t('Circle area','圆面积'),
        pointline:t('Point to line','点线距离'),lineangle:t('Angle between lines','两线夹角')
    });
    group(t('Construct','构造'),{
        midpoint:t('Midpoint','中点'),perp:t('Perpendicular','垂线'),parallel:t('Parallel','平行线'),foot:t('Foot','垂足'),
        perpbisector:t('Perpendicular bisector','垂直平分线'),bisector:t('Angle bisector','角平分线'),
        circumcircle:t('Circumcircle','外接圆'),incircle:t('Incircle','内切圆'),
        tangent:t('Tangent 1','切线 1'),tangent2:t('Tangent 2','切线 2'),
        intersect:t('Intersection 1','交点 1'),intersect2:t('Intersection 2','交点 2'),
        reflect:t('Reflect in line','轴对称'),central:t('Reflect in point','中心对称')
    });
    advanced.onchange = ()=>select(advanced.value);
    controls.append(advanced);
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
    const target = ()=>(patterns[tool] ?? 'pp')[vertices.length] ?? 'p';
    function measurements({x,y},frame) {
        Object.assign(labels.style,frame);
        const titles = {distance:t('Distance','距离'),angle:'∠',slope:t('Slope','斜率'),area:t('Area','面积'),
            perimeter:t('Perimeter','周长'),radius:t('Radius','半径'),circumference:t('Circ.','圆周长')};
        const placed = [];
        const svg = document.createElementNS(preview.namespaceURI,'svg');
        labels.append(svg);
        for (const {visible,error,measurement:m,color,name,value,unit} of current().resolved) {
            if (!visible || error || !m) continue;
            const px=x.d2p(m.x), py=y.d2p(m.y);
            if (m.guide.length) {
                const guide = document.createElementNS(preview.namespaceURI,'polyline');
                guide.setAttribute('points',m.guide.map(p=>`${x.d2p(p.x)},${y.d2p(p.y)}`).join(' '));
                guide.setAttribute('stroke',color);
                svg.append(guide);
            }
            if (!(px>=0 && px<=x._length && py>=0 && py<=y._length)) continue;
            const label = document.createElement('span');
            label.textContent = `${name || titles[m.op]} = ${+value.toPrecision(5)}${unit ?? ''}`;
            label.style.borderColor = color;
            labels.append(label);
            const width = label.offsetWidth || 90, height = label.offsetHeight || 22;
            const left = Math.max(0,Math.min(x._length-width,px-width/2));
            let top = Math.max(0,Math.min(y._length-height,py-height-10));
            for (let i=0;i<=placed.length*2+2;i++) {
                const candidate = i%2 ? py+10+Math.floor(i/2)*(height+2) : py-10-height-i/2*(height+2);
                if (candidate>=0 && candidate+height<=y._length && !placed.some(p=>p.left<left+width && left<p.right && Math.abs(p.top-candidate)<height+1)) {
                    top = candidate;
                    break;
                }
            }
            placed.push({top,left,right:left+width});
            Object.assign(label.style,{left:`${left}px`,top:`${top}px`});
        }
    }
    function position() {
        const view = axes();
        layer.hidden = !tool || !view;
        labels.replaceChildren();
        if (!view || current().surface) return;
        const {x,y} = view;
        const frame = {left:`${x._offset}px`,top:`${y._offset}px`,width:`${x._length}px`,height:`${y._length}px`};
        if (current().resolved.some(row=>row.visible && row.measurement)) measurements(view,frame);
        if (layer.hidden) return;
        Object.assign(layer.style,frame);
        cursor = null;
        paint();
    }
    function refresh() {
        const {surface} = current();
        controls.hidden = !!surface;
        if (surface) tool = '';
        if (!tool || vertices.some(p=>p.shape ? current().resolved[p.index]?.shape!==p.shape : p.name && !named().some(q=>q.name===p.name && p.x===q.x && p.y===q.y))) vertices = [];
        for (const el of buttons) el.setAttribute('aria-pressed',String(el.dataset.draw===tool));
        advanced.value = tools[tool] ? '' : tool;
        controls.dataset.advanced = String(!!advanced.value);
        cancel.hidden = hint.hidden = !tool;
        finish.hidden = !polygons.has(tool) || vertices.length<3;
        if (chart.on && !listening) {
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
            polygons.has(tool) ? (n<3 ? t(`Pick vertex ${n+1}`,`选择第 ${n+1} 个顶点`) : t(`${n} vertices · Tap the first to close`,`${n} 个顶点 · 点击首点闭合`)) :
            target()==='c' ? t('Tap the rim of an existing circle','点击已有圆的圆周') :
            target()==='l' ? t('Tap an existing line (not a segment)','点击已有直线（非线段）') :
            target()==='o' ? t(`Pick line or circle ${n+1}`,`选择第 ${n+1} 条直线或圆`) :
            tool==='central' && n ? t('Pick the center of reflection','选择对称中心') :
            tool.startsWith('tangent') ? t('Pick a point on or outside a circle','选择圆上或圆外的点') :
            patterns[tool]==='ppp' ? (n===1 && ['angle','bisector'].includes(tool) ? t('Pick the angle vertex','选择角的顶点') : t(`Pick point ${n+1} of 3`,`选择第 ${n+1} 个点，共 3 个`)) :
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
        for (const p of [...vertices,cursor]) {
            if (!p?.shape) continue;
            const trace = current().resolved[p.index].trace;
            draw('polyline',{points:trace.x.map((u,i)=>`${x.d2p(u)},${y.d2p(trace.y[i])}`).join(' '),'stroke-width':4});
        }
        if (points.length>1 && target()==='p') {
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
            const label = cursor.name || (cursor.shape ? `#${cursor.index+1}` : `(${+cursor.x.toFixed(3)}, ${+cursor.y.toFixed(3)})`);
            draw('text',{x:cx>x._length/2?cx-9:cx+9,y:cy<23?cy+20:cy-9,'text-anchor':cx>x._length/2?'end':'start'}).textContent = label;
        }
    }
    function locate(px,py,radius) {
        const {x,y} = axes();
        let best;
        if (target()!=='p') {
            // Hit-test the displayed paths in screen coordinates, not in world units.
            current().resolved.forEach(({name,shape,trace,error,visible},index)=>{
                if (!visible || error || !['line','circle'].includes(shape?.type)) return;
                if (target()!=='o' && !shape.type.startsWith(target())) return;
                if (vertices.some(v=>v.index===index)) return;
                for (let i=1;i<trace.x.length;i++) {
                    const ax=x.d2p(trace.x[i-1]), ay=y.d2p(trace.y[i-1]);
                    const dx=x.d2p(trace.x[i])-ax, dy=y.d2p(trace.y[i])-ay;
                    const k=Math.min(1,Math.max(0,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)));
                    const d=Math.hypot(px-ax-k*dx,py-ay-k*dy);
                    if (d<radius) {
                        radius=d;
                        best={name,index,shape,x:x.p2d(ax+k*dx),y:y.p2d(ay+k*dy)};
                    }
                }
            });
            return best ?? {x:x.p2d(px),y:y.p2d(py)};
        }
        for (const p of [...vertices,...named()]) {
            const d = Math.hypot(x.d2p(p.x)-px,y.d2p(p.y)-py);
            if (d<radius) { radius=d; best=p; }
        }
        return best ?? {x:+x.p2d(px).toFixed(3),y:+y.p2d(py).toFixed(3)};
    }
    function commit(points) {
        const {rows,resolved,limit} = current();
        const assignments = [];
        const texts = drawingRows(tool,points,resolved,assignments);
        if (points.some(p=>p.shape && (resolved[p.index]?.shape!==p.shape || !rows[p.index])) ||
            assignments.some(({index,name})=>resolved[index].name || rows[index].text.length+name.length+1>160) ||
            texts.some(text=>text.length>160)) {
            hint.textContent = t('Check the objects and shorten long names first.','请检查对象，并缩短过长的名称。');
        } else if (rows.length+texts.length>limit || append(texts,assignments)===false) {
            hint.textContent = t(`Need ${texts.length} free rows. Remove rows or reuse points.`,`需要 ${texts.length} 个空位，请删行或复用已有点。`);
        } else select('');
    }
    function mark(p) {
        if (![p.x,p.y].every(Number.isFinite)) return;
        if (target()!=='p' && !p.shape) {
            hint.textContent = target()==='c' ? t('Draw a circle first or tap nearer its rim.','请先画圆，或点击更靠近圆周的位置。') :
                target()==='l' ? t('Draw a line first or tap closer to it.','请先画直线，或点击更靠近直线的位置。') :
                t('Tap another line or circle.','请点击另一条直线或圆。');
            return;
        }
        const index = vertices.findIndex(v=>!p.shape && v.x===p.x && v.y===p.y);
        if (polygons.has(tool) && index===0 && vertices.length>=3) return commit(vertices);
        if (index>=0 || (tool==='point' && p.name)) {
            hint.textContent = t('Point already selected or present. Pick another spot.','该点已选或已存在，请另选位置。');
            return;
        }
        if (!polygons.has(tool) && vertices.length+1===(patterns[tool]?.length ?? 2)) return commit([...vertices,p]);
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
            (active ?? advanced).focus({preventScroll:true});
        }
    });
    refresh();
    return refresh;
}
