import {parseRecord} from '../lib/physics-record.js';
import {plot} from './experiment-plot.js';
import { importPairs, readCSV } from '../lib/math-import.js';

function diagnostics(host,row,index,t) {
    const {x,y,residuals,r}=row.fit;
    const fmt=n=>String(+n.toPrecision(5));
    const lo=Math.min(...x), hi=Math.max(...x), peak=Math.max(...residuals.map(Math.abs));
    const heading=document.createElement('p');
    heading.textContent=`#${index+1} · ${row.answer}`;
    const caption=document.createElement('p');
    caption.textContent=t('Residuals (y − ŷ) vs x','残差 (y − ŷ) 与 x')+(r===null?t(' · Constant y: r and R² undefined',' · y 为常数，r 与 R² 无定义'):'');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 300 148');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label',caption.textContent);
    function draw(tag,attrs,text) {
        const child=document.createElementNS(svg.namespaceURI,tag);
        for (const [key,value] of Object.entries(attrs)) child.setAttribute(key,value);
        if (text!==undefined) child.textContent=text;
        svg.append(child);
    }
    draw('path',{d:'M78 6V124 M78 65H295',stroke:'currentColor',fill:'none'});
    draw('text',{x:70,y:69,'text-anchor':'end'},'0');
    if (peak) for (const sign of [1,-1]) draw('text',{x:70,y:69-sign*54,'text-anchor':'end'},fmt(sign*peak));
    draw('text',{x:78,y:142},fmt(lo));
    draw('text',{x:294,y:142,'text-anchor':'end'},fmt(hi));
    draw('text',{x:185,y:142},'x');
    const details=document.createElement('details'), summary=document.createElement('summary');
    summary.textContent=t('Data & residuals','数据与残差')+` (${x.length})`;
    const table=document.createElement('table');
    const header=table.insertRow();
    for (const name of ['x','y','y − ŷ']) {
        const th=document.createElement('th');
        th.textContent=name;
        header.append(th);
    }
    residuals.forEach((v,i)=>{
        draw('circle',{cx:84+205*((x[i]-lo)/(hi-lo)),cy:65-(peak?v/peak*54:0),r:3.5});
        const tr=table.insertRow();
        for (const value of [x[i],y[i],fmt(v)]) tr.insertCell().textContent=value;
    });
    details.append(summary,table);
    host.append(heading,caption,svg,details);
}

export function setupMathImport(host,t,replace) {
    host.innerHTML=`<details><summary></summary><label for="math-paste"></label>
        <small id="math-import-help"></small>
        <textarea id="math-paste" rows="3" spellcheck="false" aria-describedby="math-import-help"></textarea>
        <button type="button" id="math-import-apply"></button>
        <label for="math-csv"></label><input id="math-csv" type="file" accept=".csv,text/csv">
        <div id="math-import-status" role="status"></div></details><div id="math-residuals"></div>`;
    const $=s=>host.querySelector(s);
    const panel=$('details'), paste=$('#math-paste'), apply=$('button'), file=$('#math-csv');
    const status=$('#math-import-status'), results=$('#math-residuals');
    $('summary').textContent=t('Import data · Excel / CSV','导入数据 · Excel / CSV');
    $('label').textContent=t('Paste two Excel columns','粘贴 Excel 两列数据');
    $('small').textContent=t('2–64 numeric pairs, separated by tabs or commas. Optional X,Y header. Up to 160 characters per list including X=[…].','2–64 行数字，以制表符或逗号分列，可含 X,Y 表头。每列含 X=[…] 最多 160 字符。');
    paste.placeholder='X\tY\n1\t2\n2\t5';
    apply.textContent=t('Import pasted data','导入粘贴数据');
    const experiment=document.createElement('div');
    panel.append(experiment);
    const render=plot(experiment,t);
    experiment.hidden=true;
    $('[for="math-csv"]').textContent=t('CSV · X,Y ≤32 KiB or Physiilab ≤12 MiB','CSV · 两列数据 ≤32 KiB 或 Physiilab ≤12 MiB');
    const errors={
        record:t('Invalid Physiilab CSV.','实验 CSV 无效，请重新导出。'),
        file:t('Choose a .csv file.','请选择 .csv 文件。'),
        read:t('Cannot read file. Save as UTF-8 CSV and retry.','无法读取，请另存为 UTF-8 CSV 后重试。'),
        size:t('Limit: 32 KiB.','数据上限为 32 KiB。'),
        count:t('Provide 2–64 pairs.','请输入 2–64 对数据。'),
        length:t('List exceeds 160 characters. Use fewer rows or digits.','列表超过 160 字符，请减少行数或位数。'),
        fit:t('Use distinct x values and check the numeric scale.','请确保 x 不全相同，并检查数值范围。')
    };
    let rows,active=false,previousTool,revision=0,signature;
    async function run(source) {
        if (!active) return;
        const current=++revision;
        const initial=rows.map(row=>row.text);
        status.textContent=t('Checking…','正在检查…');
        let data;
        try {
            if(source && /\.csv$/i.test(source.name) && source.size<=12*1024**2 && (await source.slice(0,16).text()).startsWith('t (s),A x (m)')){
                const text=await source.text();
                if(current!==revision)return;
                const record=parseRecord(text);
                experiment.hidden=false;render(record);
                status.textContent=t('Physiilab · temporary plot, not saved with expressions.','Physiilab · 临时图表，不随表达式保存。');
                return;
            }
            const text=source ? await readCSV(source) : paste.value;
            if (current!==revision) return;
            if (rows.length!==initial.length || rows.some((row,i)=>row.text!==initial[i])) {
                status.textContent=t('Expressions changed. Import again.','表达式已变更，请重新导入。');
                return;
            }
            data=importPairs(text);
        } catch (error) {
            if (current!==revision) return;
            status.textContent=errors[error.message] ?? t(`Line ${error.line}: enter two numbers (|value| ≤ 10¹⁵).`,`第 ${error.line} 行：请填写两个数字（绝对值 ≤ 10¹⁵）。`);
            return;
        }
        if (rows.some(row=>row.text.trim()) && !confirm(t(`Replace all 2D expressions with ${data.count} pairs, scatter and fit?`,`用 ${data.count} 对数据、散点和拟合直线替换全部二维表达式？`))) {
            status.textContent=t('Cancelled. Data unchanged.','已取消，原数据未变。');
            return;
        }
        experiment.hidden=true;replace(data.texts);
        if (!source) paste.value='';
        status.textContent=t(`Imported ${data.count} pairs.`,`已导入 ${data.count} 对数据。`);
    }
    apply.onclick=()=>run();
    file.onchange=()=>{
        const source=file.files[0];
        file.value='';
        if (source) return run(source);
    };
    paste.oninput=()=>{ revision++; status.textContent=''; };
    return (mode,tool,draftRows,resolved)=>{
        active=!mode && !['matrix','experiments'].includes(tool);
        host.hidden=!active;
        if (tool!==previousTool) panel.open=tool==='stats';
        previousTool=tool;
        if (rows!==draftRows || !active) { revision++; status.textContent=''; }
        rows=draftRows;
        const fits=active ? resolved.map((row,i)=>({row,i})).filter(({row})=>row.visible && !row.error && row.fit) : [];
        const next=JSON.stringify(fits.map(({row,i})=>[i,row.fit]));
        if (next===signature) return;
        signature=next;
        results.replaceChildren();
        for (const {row,i} of fits) diagnostics(results,row,i,t);
    };
}
