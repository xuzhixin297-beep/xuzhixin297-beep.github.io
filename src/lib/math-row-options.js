export function validScale(scale) {
    if (!Array.isArray(scale) || scale.length!==3 || !scale.every(Number.isFinite)) return false;
    const [min,max,step]=scale;
    return min>=-1e6 && max<=1e6 && step>=1e-6 && step<=max-min &&
        scale.every(n=>Number(n.toFixed(6))===n);
}

export const rowTextLimits={folder:32,note:160};

export function rowOptions(row) {
    const {scale,stroke}=row, options={};
    for (const [key,limit] of Object.entries(rowTextLimits)) {
        if (typeof row[key]!=='string') continue;
        const value=row[key].replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,limit).replace(/[\uD800-\uDBFF]$/,'').trimEnd();
        if (value) options[key]=value;
    }
    if (validScale(scale)) options.scale=[...scale];
    if (Array.isArray(stroke) && ['solid','dash','dot'].includes(stroke[0]) && [1,2,3,4,5,6].includes(stroke[1]))
        options.stroke=[stroke[0],stroke[1]];
    return options;
}

export function sliderScale({text,scale},field) {
    if (field.kind!=='scalar' || !field.name || field.error) return;
    const match=/^\s*[a-zA-Z]\w*\s*=\s*[-−]?(?:\d+\.?\d{0,6}|\.\d{1,6})\s*$/.exec(text);
    if (!match || Math.abs(field.value)>1e6) return;
    if (scale) return scale;
    const radius=Math.max(10,Math.ceil(Math.abs(field.value)));
    const digits=(text.trim().split('.')[1] ?? '').length;
    return [-radius,radius,Number('1e-'+Math.max(2,digits))];
}

export function freePoint(text) {
    return /^\s*(?:[A-Za-z]\w*\s*=\s*)?\(\s*[-−]?(?:\d+\.?\d*|\.\d+)\s*[,，]\s*[-−]?(?:\d+\.?\d*|\.\d+)\s*\)\s*$/.test(text);
}

export function moveRow(rows,from,to) {
    if (![from,to].every(i=>Number.isInteger(i) && i>=0 && i<rows.length)) return;
    const original=rows.slice();
    rows.splice(to,0,...rows.splice(from,1));
    for (const row of rows) {
        if (!['vector','matrix'].includes(row.kind)) continue;
        row.text=row.text.replace(/\b([vg])(\d+)\b/g,(token,prefix,n)=>{
            const target=original[Number(n)-1];
            return target ? prefix+(rows.indexOf(target)+1) : token;
        });
    }
}
