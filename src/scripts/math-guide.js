// Keep examples in a fresh editor. Never carry a project token or snapshot into it.
export function setupGuide(lab,t,current) {
    const guides={
        '2d': [t('How does a sine wave change?', '正弦波怎样变化？'),
            t('Under Parameters & animation, move a from 1 to 2. Count the waves in the same interval.', '在「参数与动画」中把 a 从 1 调到 2，数一数同一区间内有几个波峰。'),
            t('Keep a fixed and move b. Which way do the peaks travel?', '保持 a 不变，拖动 b，看看波峰往哪边移动。')],
        '3d': [t('Slice a sphere','给球面切一刀'),
            t('Rotate the sphere, then move the slice height in the 3D lab.', '拖动球面改变视角，再到「三维实验」中调整切片高度。'),
            t('Compare the sections above and below z = 0. Where is the circle largest?', '比较 z = 0 上下两侧的截面。哪个高度的圆最大？')],
        geometry: [t('Find the midpoint','寻找中点'),
            t('Drag A or B. Watch the midpoint M and the circle centered at A.', '拖动 A 或 B，观察中点 M 和以 A 为圆心的圆。'),
            t('Add distance(A,M) and distance(M,B) on separate rows. Move B again and compare.', '分两行添加 distance(A,M) 和 distance(M,B)，再移动 B，比较两个距离。')],
        stats: [t('Does the line fit?', '直线拟合得好吗？'),
            t('Compare each point with the fitted line. Points above it have positive residuals.', '比较散点和拟合直线的位置。直线上方的点对应正残差。'),
            t('Change the last Y value from 4 to 0. Compare the residuals and correlation r.', '把 Y 列表末尾的 4 改为 0，比较残差图和相关系数 r 的变化。')],
        matrix: [t('Project a grid onto a line','把网格投影到直线上'),
            t('Press Play. Watch the green grid collapse as the transformation finishes.', '点击「播放」，观察绿色网格怎样逐渐压缩到一条直线上。'),
            t('Set the second component of v to 0. Check the solution and elimination steps.', '把向量 v 的第二个分量改为 0，查看方程组的解和消元步骤。')],
        experiments: [t('Test a coin with repeated tosses','多次抛硬币'),
            t('In Probability, run a small batch of coin tosses. Compare the observed frequency with ½.', '在概率实验中先抛少量硬币，把正面频率与 ½ 比较。'),
            t('Add more tosses. Does the difference shrink after every batch?', '继续增加抛掷次数。每一批结束后，差距都一定会缩小吗？')]
    };
    const open=lab.querySelector('#quick-help'), dialog=lab.querySelector('#quick-guide');
    open.title=t('Quick start','上手指南');
    open.setAttribute('aria-label',open.title);
    lab.querySelector('#file-menu summary').setAttribute('aria-label',t('Menu','菜单'));
    open.onclick=()=>{
        const tool=current();
        const [title,...steps]=guides[tool];
        dialog.querySelector('h2').textContent=title;
        dialog.querySelector('ol').replaceChildren(...steps.map(text=>{
            const li=document.createElement('li'); li.textContent=text; return li;
        }));
        dialog.querySelector('a').href=`?tool=${tool}&example=1`;
        dialog.showModal();
    };
    dialog.onclose=()=>open.focus();
}
