const limit = 200;
const fmt = n => n == null ? '—' : String(+n.toPrecision(6));

export function trackGates(root,t,redraw) {
    const doc = root.ownerDocument;
    const $ = key => root.querySelector(`[data-gate="${key}"]`);
    const field = (i,x) => `<label>G${i} · x (m)<input type="number" step="any" required data-gate="x${i}" value="${x}"></label>`;
    const headers = [t('Particle','质点'),t('Gate','门'),t('Direction','方向'),'t (s)','|v| (m/s)','vx (m/s)','Δt (s)',t('Mean ax','平均 ax')+' (m/s²)'];
    root.innerHTML = `<details data-track-gates><summary>${t('Dual photogates','双光电门')}</summary>
        <div class="tr-row"><button type="button" data-gate="enable" aria-pressed="false">${t('Enable photogates','启用光电门')}</button>
        <button type="button" data-gate="clear">${t('Clear records','清空记录')}</button><button type="button" data-gate="csv">↓ CSV</button></div>
        <div class="tr-pair">${field(1,-1)}${field(2,-3)}</div>
        <div role="alert" data-gate="error"></div>
        <small>${t('Moving a gate clears records. Δt and mean ax compare consecutive crossings of different gates by the same particle.','移动门会清空记录。同一质点连续经过不同门时，计算时间差与平均水平加速度。')}</small>
        <div aria-live="polite" data-gate="status"></div>
        <div style="overflow:auto;max-height:14rem"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody data-gate="records"></tbody></table></div>
    </details>`;
    const fields = [$('x1'),$('x2')], enable = $('enable'), records = $('records');
    const positions = () => fields.map(el=>el.valueAsNumber);
    let gates = positions(), enabled = false, valid = true, previous = [], last = {}, rows = [];
    function status() {
        $('clear').disabled = $('csv').disabled = !rows.length;
        records.closest('table').hidden = !rows.length;
        const mode = !enabled ? t('Off','未启用') : valid ? t('Recording','记录中') : t('Paused','已暂停');
        $('status').textContent = `${mode} · ${t('Latest','最近')} ${rows.length}/${limit}`;
    }
    function clear() {
        rows = []; last = {};
        records.replaceChildren();
        status();
    }
    function reset() {
        previous = [];
        clear();
    }
    enable.onclick = () => {
        enabled = !enabled;
        enable.setAttribute('aria-pressed',String(enabled));
        last = {};
        status(); redraw();
    };
    for (const field of fields) field.oninput = field.onchange = () => {
        const next = positions();
        valid = next.every(Number.isFinite) && next[0] !== next[1];
        $('error').textContent = valid ? '' : t('Enter two distinct x positions.','请输入两个不同的 x 坐标。');
        if (valid && next.some((x,i)=>x !== gates[i])) {
            gates = next;
            clear();
        } else {
            if (!valid) last = {};
            status();
        }
        redraw();
    };
    $('clear').onclick = clear;
    $('csv').onclick = () => {
        const header = 'particle,gate,x_m,direction,t_s,speed_m_s,vx_m_s,vy_m_s,dt_s,mean_ax_m_s2';
        const csv = rows.map(r=>[r.id,r.gate,r.x,r.direction,r.time,r.speed,r.vx,r.vy,r.dt,r.ax].join(','));
        const a = doc.createElement('a');
        a.href = URL.createObjectURL(new Blob([[header,...csv].join('\r\n')],{type:'text/csv;charset=utf-8'}));
        a.download = 'photogates.csv';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    function record(r) {
        const prev = last[r.id];
        if (prev && prev.gate !== r.gate && r.time > prev.time) {
            r.dt = r.time-prev.time;
            r.ax = (r.vx-prev.vx)/r.dt;
        }
        last[r.id] = r;
        rows.push(r);
        const tr = doc.createElement('tr');
        for (const cell of [r.id,r.gate,r.direction > 0 ? '→' : '←',fmt(r.time),fmt(r.speed),fmt(r.vx),fmt(r.dt),fmt(r.ax)]) {
            tr.insertCell().textContent = cell;
        }
        records.prepend(tr);
        if (rows.length > limit) { rows.shift(); records.lastElementChild.remove(); }
    }
    function sample(runs) {
        const hits = [];
        runs.forEach(({p},i)=>{
            const a = previous[i];
            // Retain a snapshot even when off: enabling between steps must not miss the next crossing.
            const {x,vx,vy,t:time} = p;
            previous[i] = {x,vx,vy,time};
            if (!enabled || !valid || !a || time <= a.time || x === a.x) return;
            gates.forEach((line,j)=>{
                // Exclude the start, include the end: landing exactly on a gate counts only once.
                const u = (line-a.x)/(x-a.x);
                if (!(u > 0 && u <= 1)) return;
                const mix = (v,w) => v+(w-v)*u;
                const dx = mix(a.vx,vx), dy = mix(a.vy,vy);
                hits.push({id:'ABC'[i] ?? i+1,gate:`G${j+1}`,x:line,direction:Math.sign(x-a.x),
                    time:mix(a.time,time),vx:dx,vy:dy,speed:Math.hypot(dx,dy)});
            });
        });
        if (hits.length) {
            hits.sort((a,b)=>a.time-b.time).forEach(record);
            status();
        }
    }
    function render(ctx,[ox,,s]) {
        if (!enabled || !valid) return;
        ctx.save();
        ctx.setLineDash([9,7]); ctx.lineWidth = 2; ctx.font = 'bold 19px system-ui';
        gates.forEach((line,i)=>{
            const x = ox+line*s;
            if (x < 0 || x > ctx.canvas.width) return;
            ctx.strokeStyle = ctx.fillStyle = i ? '#ffc28a' : '#86efff';
            ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,ctx.canvas.height); ctx.stroke();
            ctx.fillText(`G${i+1}`,Math.min(x+5,ctx.canvas.width-34),26+i*23);
        });
        ctx.restore();
    }
    reset();
    return {reset,render,sample};
}
