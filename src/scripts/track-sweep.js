import {limits,sweep} from '../lib/track-sweep.js';

export function trackSweep(root,t) {
    const labels = {speed:t('Initial speed','初速')+' (m/s)', mu:t('Friction μ','摩擦 μ'), mass:t('Mass','质量')+' (kg)', g:t('Gravity','重力')+' (m/s²)'};
    const defaults = {speed:[5,9], mu:[0,0.5], mass:[0.5,3], g:[0,20]};
    const $ = key => root.querySelector(`[data-scan="${key}"]`);
    const input = (key,label,attrs='step="any"') => `<label>${label}<input type="number" data-scan="${key}" required ${attrs}></label>`;
    root.innerHTML = `<details><summary>${t('Parameter sweep','参数扫描')}</summary>
        <div class="tr-row"><label>${t('Vary','变量')} <select data-scan="key">${Object.entries(labels).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label><small data-scan="hint"></small></div>
        <div class="tr-pair">${input('from',t('From','下限'))}${input('to',t('To','上限'))}</div>
        <div class="tr-pair">${input('count',t('Samples','组数')+' (2–21)','min="2" max="21" value="9"')}${input('seconds',t('Time','时长')+' (1–10 s)','min="1" max="10" value="3"')}</div>
        <div class="tr-row"><button type="button" data-scan="run">${t('Run sweep','开始扫描')}</button><button type="button" data-scan="csv">↓ CSV</button></div>
        <div aria-live="polite" data-scan="status"></div><div data-scan="results" style="overflow:auto"></div></details>`;
    const key = $('key'), run = $('run'), csv = $('csv'), status = $('status'), results = $('results');
    let config, frame, data;
    function clear() {
        cancelAnimationFrame(frame);
        data = '';
        csv.disabled = true;
        run.disabled = !config;
        results.replaceChildren();
        status.textContent = config ? '' : t('Check track settings first.','请先检查轨道设置。');
    }
    function range() {
        const [min,max] = limits[key.value];
        for (const field of [$('from'),$('to')]) {field.min = min; field.max = max;}
        [$('from').value,$('to').value] = defaults[key.value];
    }
    function reset(c) {
        config = c;
        clear();
        for (const field of root.querySelectorAll('input,select')) field.disabled = !c;
        const drive = c?.mode === 'drive';
        for (const option of key.options) option.disabled = drive && ['speed','mu'].includes(option.value);
        if (key.selectedOptions[0]?.disabled) {key.value = 'mass'; range();}
        $('hint').textContent = !c ? '' : drive ? t('Motion set by s(t).','运动由 s(t) 指定。') : t('Other sweeps use the first initial speed: ','扫描其他变量时取首个初速：')+c.speeds[0]+' m/s';
    }
    const fmt = x => x === null ? '—' : String(+x.toPrecision(5));
    function show(rows,seconds) {
        const headers = [labels[key.value],t('Sampled peak |N|','采样峰值 |N|')+' (N)',t('Final speed','末速')+' (m/s)',t('Release','脱轨')+' (s)'];
        const max = Math.max(...rows.map(r=>r[1])) || 1;
        const points = rows.map((r,i)=>`${80+400*i/(rows.length-1)},135-112*(r[1]/max)`);
        results.innerHTML = `<small>${headers[1]} · Δt = 1/240 s · ${labels[key.value]} →</small>
            <svg viewBox="0 0 540 165" width="100%" aria-hidden="true" fill="currentColor" font-size="14">
            <path d="M80 23V135H480" stroke="currentColor" fill="none"/><text x="76" y="28" text-anchor="end">${max.toPrecision(3)}</text><text x="60" y="139">0</text>
            <text x="80" y="155" text-anchor="middle">${fmt(rows[0][0])}</text><text x="480" y="155" text-anchor="middle">${fmt(rows.at(-1)[0])}</text>
            <polyline points="${points.join(' ')}" fill="none" stroke="#29ac97" stroke-width="3"/>${points.map(p=>`<circle transform="translate(${p})" r="3"/>`).join('')}</svg>
            <table style="width:100%;text-align:center"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${fmt(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        status.textContent = t('Complete. — No release within the interval.','扫描完成。— 表示时限内未脱轨。');
        data = [[...headers,'T (s)'],...rows.map(row=>[...row,seconds])].map(row=>row.join(',')).join('\r\n');
        csv.disabled = false;
    }
    root.oninput = e => {e.stopPropagation(); clear();};
    root.onchange = e => {e.stopPropagation(); clear(); if (e.target === key) range();};
    run.onclick = () => {
        clear();
        if (!config) return;
        for (const input of root.querySelectorAll('input')) if (!input.reportValidity()) return;
        const [from,to,count,seconds] = ['from','to','count','seconds'].map(k=>$(k).valueAsNumber);
        if (from >= to) {status.textContent = t('From must be less than To.','下限必须小于上限。'); return;}
        run.disabled = true;
        const trials = sweep(config,key.value,from,to,count,seconds), rows = [];
        function next() {
            try {rows.push(trials.next().value);}
            catch {clear(); status.textContent = t('Check the sweep range or motion law.','请检查扫描范围或运动方程。'); return;}
            if (rows.length === count) {run.disabled = false; show(rows,seconds); return;}
            status.textContent = `${rows.length} / ${count}`;
            frame = requestAnimationFrame(next);
        }
        frame = requestAnimationFrame(next);
    };
    csv.onclick = () => {
        if (!data) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\uFEFF',data],{type:'text/csv;charset=utf-8'}));
        a.download = `track-sweep-${key.value}.csv`;
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    range(); reset(null);
    return {reset};
}
