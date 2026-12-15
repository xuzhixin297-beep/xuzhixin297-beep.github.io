import { createSimulation } from '../lib/math-simulation.js';

const percent = p => `${Number((100*p).toFixed(2))}%`;

export function mountSimulation(root, $, t, restoreBinomial) {
    const select = $('simulation');
    const descriptions = {
        coin:t('Fair coin · Count heads','公平硬币 · 统计正面'),
        die:t('Fair six-sided die · Count rolls of 1','公平六面骰子 · 统计 1 点'),
        sample:t('Draw from 3 red and 7 blue balls, replacing each draw. Count red.','从 3 个红球和 7 个蓝球中随机抽一个，放回后再抽。统计红球。')
    };
    let run;
    function draw(batch) {
        const {total,count,frequency,probability,points} = run(batch);
        const y = p => 176-160*p;
        const x = n => 56+334*(n-1)/Math.max(1,total-1);
        $('theory').setAttribute('d',`M56 ${y(probability)}H390`);
        $('observed').setAttribute('d',points.map(([n,p],i)=>`${i?'L':'M'}${x(n).toFixed(2)} ${y(p).toFixed(2)}`).join(''));
        $('latest').setAttribute('r',total ? 4 : 0);
        $('latest').setAttribute('cx',total ? x(total) : 56);
        $('latest').setAttribute('cy',total ? y(frequency) : 176);
        $('total').textContent = total>1 ? total : '';
        const observed = total ? `${count} / ${total} = ${percent(frequency)}` : t('Select +1, +100 or +1000 to start','点 +1、+100 或 +1000 开始试验');
        $('frequency').textContent = `${observed} · ${t('Theory','理论概率')} ${percent(probability)}`;
    }
    function reset(kind) {
        select.value = kind;
        const active = kind!=='binomial';
        $('binomial').hidden = active;
        $('runner').hidden = $('temporary').hidden = !active;
        // Project thumbnails serialize studio-plot. Keep its binomial SVG untouched.
        $('result').hidden = root.querySelector('.lesson').hidden = active;
        $('event').textContent = descriptions[kind] || '';
        run = active ? createSimulation(kind) : null;
        if (active) draw(0);
        else {
            $('observed').removeAttribute('d');
            $('latest').setAttribute('r',0);
            $('frequency').textContent = $('total').textContent = '';
        }
    }
    select.onchange = () => restoreBinomial(select.value);
    // The workspace can leave experiments without changing the studio topic.
    const lab = root.closest('#lab');
    if (lab) {
        const observer = new root.ownerDocument.defaultView.MutationObserver(() => {
            if (run && lab.dataset.tool!=='experiments') reset('binomial');
        });
        observer.observe(lab,{attributes:true,attributeFilter:['data-tool']});
    }
    for (const button of $('runner').querySelectorAll('[data-batch]')) {
        button.onclick = () => { if (run) draw(Number(button.dataset.batch)); };
    }
    $('reset-simulation').onclick = () => reset(select.value);
    return reset;
}
