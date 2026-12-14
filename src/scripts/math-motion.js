import './math-motion.css';

function explorations(t) {
    return [
        {
            id:'wave', mode:0, formula:'sin(a*x+b)', title:t('Wave period','正弦波周期'),
            steps:[
                [a => a === 2, t('Set a positive frequency factor for a period of π.','让周期变为 π，取正的 a。'), t('Period = 2π / |a|.','周期 = 2π / |a|。'), t('Two cycles now fit in 2π.','现在 2π 内有两个完整周期。')],
                [(a,b) => a === 2 && b === 1, t('Keep a = 2. Shift the wave left by 0.5.','保持 a = 2，把波形向左移 0.5。'), t('Expand 2(x + 0.5).','展开 2(x + 0.5)。'), t('2x + 1 = 2(x + 0.5). The period stays π.','2x + 1 = 2(x + 0.5)，周期仍是 π。')]
            ]
        },
        {
            id:'parabola', mode:0, formula:'a*(x-b)^2', title:t('Parabola vertex','抛物线顶点'),
            steps:[
                [(a,b) => b === 1 && a > 0, t('Open upward with the vertex at (1, 0).','让抛物线开口向上，顶点在 (1, 0)。'), t('For a > 0, the minimum is at x = b.','a > 0 时，最低点在 x = b 处。'), t('The squared term vanishes at x = 1.','当 x = 1 时，平方项为零。')],
                [(a,b) => b === 1 && a === -2, t('Keep the vertex. Pass through (0, −2).','保持顶点不动，让曲线经过 (0, −2)。'), t('With b = 1, f(0) = a.','b = 1 时，f(0) = a。'), t('A negative a turns the minimum into a maximum.','a 变为负数，最低点变成了最高点。')]
            ]
        },
        {
            id:'crossings', mode:0, formula:'a*x+b', second:'x^2', title:t('Line and parabola','直线与抛物线'),
            steps:[
                [(a,b) => a === 0 && b < 0, t('Make the line horizontal with no intersections.','让直线水平，且与抛物线没有交点。'), t('Set a = 0. Can x² be negative?','令 a = 0。x² 能是负数吗？'), t('The line lies below the minimum of x².','直线低于 x² 的最小值。')],
                [(a,b) => a === 0 && b === 0, t('Raise the horizontal line until it just touches.','上移水平线，直到刚好相切。'), t('The vertex is at (0, 0).','顶点在 (0, 0)。'), t('x² = 0 has one distinct root.','x² = 0 只有一个不同的实根。')],
                [(a,b) => a === 0 && b === 1, t('Keep a = 0. Cross at x = ±1.','保持 a = 0，让交点落在 x = ±1 处。'), t('What is (−1)²?','(−1)² 是多少？'), t('x² = 1 has two roots, −1 and 1.','x² = 1 有两个根：−1 和 1。')]
            ]
        },
        {
            id:'saddle', mode:1, formula:'a*(x^2-y^2)+b', title:t('Flip a saddle','翻转马鞍面'),
            steps:[
                [(a,b) => a < 0 && b === 0, t('Keep b = 0. Make the x-section (y = 0) open downward.','保持 b = 0，让 y = 0 截面上的抛物线开口向下。'), t('At y = 0, z = ax² + b.','y = 0 时，z = ax² + b。'), t('The y-section now opens upward.','此时 x = 0 截面上的抛物线开口向上。')],
                [(a,b) => a < 0 && b === 2, t('Keep a negative. Lift the saddle point to z = 2.','保持 a 为负，将鞍点抬到 z = 2。'), t('At x = y = 0, z = b.','x = y = 0 时，z = b。'), t('Adding b lifts every point equally.','加上 b，所有点都升高了相同的距离。')]
            ]
        },
        {
            id:'bell', mode:1, formula:'exp(-((x-a)^2+(y-b)^2))', title:t('Move a peak','移动峰顶'),
            steps:[
                [(a,b) => a === -1 && b === 0, t('Move the peak above (−1, 0).','把峰顶移到 (−1, 0) 正上方。'), t('The exponent is zero at (a, b).','在 (a, b) 处，指数为零。'), t('The peak height is exp(0) = 1.','峰顶高度为 exp(0) = 1。')],
                [(a,b) => a === -1 && b === 1, t('Move one unit along positive y, keeping x fixed.','保持 x 不变，沿 y 正方向移动一个单位。'), t('Keep a = −1 and increase b by 1.','保持 a = −1，将 b 增大 1。'), t('The peak moved to (−1, 1, 1) without changing height.','峰顶移到了 (−1, 1, 1)，高度没有改变。')]
            ]
        }
    ];
}

export function setupMotion(lab, t, loadExample, animate) {
    const $ = selector => lab.querySelector(selector);
    const root = $('#motion');
    const sliders = {a:$('#param'), b:$('#param-b')};
    const tasks = explorations(t);
    root.innerHTML = `
        <div class="motion-row">
            <strong>${t('Animate','参数动画')}</strong>
            <button type="button" id="motion-play"></button>
        </div>
        <div class="motion-row">
            <label>${t('Parameter','参数')}<select id="motion-param"><option>a</option><option>b</option></select></label>
            <label>${t('Speed','速度')}<select id="motion-speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></label>
            <label>${t('Direction','方向')}<select id="motion-direction"><option value="1">↑ ${t('Increase','递增')}</option><option value="-1">↓ ${t('Decrease','递减')}</option></select></label>
        </div>
        <label for="motion-task">${t('Guided exploration','分步探索')}</label>
        <div class="motion-row">
            <select id="motion-task">${tasks.map(task => `<option value="${task.id}">${task.mode+2}D · ${task.title}</option>`).join('')}</select>
            <button type="button" id="motion-start"></button>
        </div>
        <small id="motion-notice">${t('Starting loads an example in place of your formula.','开始后将用示例替换对应模式的公式。')}</small>
        <div id="motion-step" aria-live="polite"></div>
        <button type="button" id="motion-check" hidden>${t('Check sliders','检查参数')}</button>
        <div id="motion-feedback" role="status"></div>`;

    const play = $('#motion-play'), param = $('#motion-param'), speed = $('#motion-speed'), direction = $('#motion-direction');
    const picker = $('#motion-task'), start = $('#motion-start'), check = $('#motion-check');
    const step = $('#motion-step'), feedback = $('#motion-feedback');
    let frame = null, last, position;
    let task, index, source;

    function pause() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        play.textContent = t('▶ Play','▶ 播放');
    }

    function tick(now) {
        if (!root.isConnected) return pause();
        const slider = sliders[param.value];
        // Keep fractional progress between frames; only redraw on a visible slider step.
        position += Math.min(now - last, 100) / 1000 * +speed.value * +direction.value;
        last = now;
        if (position >= +slider.max || position <= +slider.min) {
            direction.value = position >= +slider.max ? '-1' : '1';
            position = Math.max(+slider.min, Math.min(+slider.max, position));
        }
        frame = requestAnimationFrame(tick);
        const value = +position.toFixed(1);
        if (value !== +slider.value) {
            slider.value = String(value);
            animate();
        }
    }

    play.onclick = () => {
        if (frame !== null) return pause();
        position = +sliders[param.value].value;
        last = performance.now();
        play.textContent = t('Ⅱ Pause','Ⅱ 暂停');
        frame = requestAnimationFrame(tick);
    };
    param.onchange = () => { position = +sliders[param.value].value; };
    for (const slider of Object.values(sliders)) slider.addEventListener('input', pause);

    function stop() {
        pause();
        task = null;
        check.hidden = true;
        $('#motion-notice').hidden = false;
        start.textContent = t('Start','开始');
        step.textContent = feedback.textContent = '';
    }

    function refresh() {
        if (!task || index === task.steps.length) return;
        const matchesCurve = (input,text) => {
            const row = input.closest('.curve');
            return !row.hidden && row.querySelector('.visibility').getAttribute('aria-pressed')==='true' && input.value===text;
        };
        const changed = !matchesCurve($('#expr'),source) || (task.id === 'crossings' && !matchesCurve($('#other'),task.second));
        check.disabled = changed;
        const text = changed ? t('Restore the example to continue, or restart.','请恢复示例公式和对比曲线，或重新开始。') : `${index+1}/${task.steps.length} · ${task.steps[index][1]}`;
        if (step.textContent !== text) {
            step.textContent = text;
            feedback.textContent = '';
        }
    }

    picker.onchange = stop;
    start.onclick = () => {
        stop();
        const selected = tasks[picker.selectedIndex];
        loadExample(selected.mode, selected.formula, selected.second);
        task = selected;
        source = $('#expr').value;
        index = 0;
        $('#motion-notice').hidden = true;
        start.textContent = t('Restart','重来');
        check.hidden = false;
        refresh();
    };
    check.onclick = () => {
        pause();
        const [matches,,hint, explanation] = task.steps[index];
        if (!matches(+sliders.a.value, +sliders.b.value)) {
            feedback.textContent = t('Try again: ','再试试：') + hint;
            return;
        }
        index++;
        if (index === task.steps.length) {
            step.textContent = t('Exploration complete!','探索完成！');
            check.hidden = true;
            start.focus({preventScroll:true});
        } else refresh();
        feedback.textContent = t('Correct! ','答对了！') + explanation;
    };
    stop();
    return {stop, refresh};
}
