// Plotly owns the viewport; transparent, focusable controls follow its point markers.
export function pointHandles(layer,chart,t,move) {
    const buttons = new Map();
    let points = [], listening = false;
    function create(id) {
        const button = document.createElement('button');
        button.type = 'button';
        button.onpointerdown = event => {
            if (event.button!==0) return;
            button.setPointerCapture(event.pointerId);
        };
        button.onpointermove = event => {
            if (!button.hasPointerCapture(event.pointerId)) return;
            const {xaxis:x,yaxis:y} = chart._fullLayout;
            const rect = chart.getBoundingClientRect();
            const px = event.clientX-rect.left-x._offset, py = event.clientY-rect.top-y._offset;
            move(id,x.p2d(Math.max(0,Math.min(px,x._length))),y.p2d(Math.max(0,Math.min(py,y._length))));
        };
        button.onkeydown = event => {
            const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
            if (!delta) return;
            event.preventDefault();
            move(id,+button.dataset.x+delta[0]*.1,+button.dataset.y+delta[1]*.1);
        };
        layer.append(button);
        buttons.set(id,button);
        return button;
    }
    function position() {
        const {xaxis:x,yaxis:y} = chart._fullLayout ?? {};
        for (const [id,button] of buttons) if (!x || !y || !points.some(p=>p.id===id)) {
            button.remove(); buttons.delete(id);
        }
        if (!x || !y) return;
        for (const {id,trace,name} of points) {
            const u=trace.x[0], v=trace.y[0], px=x.d2p(u), py=y.d2p(v);
            const button = buttons.get(id) ?? create(id);
            button.hidden = !(px>=0 && py>=0 && px<=x._length && py<=y._length);
            button.style.left = `${x._offset+px}px`;
            button.style.top = `${y._offset+py}px`;
            Object.assign(button.dataset,{x:u,y:v});
            button.setAttribute('aria-label',`${name || 'P'+id} (${u}, ${v}) · `+t('Drag or use arrows to replace coordinates','拖动或按方向键替换坐标'));
        }
    }
    return series => {
        points = series.filter(p=>p.kind==='point');
        if (!listening && chart.on) {
            chart.on('plotly_relayout',position);
            chart.on('plotly_afterplot',position);
            listening = true;
        }
        position();
    };
}
