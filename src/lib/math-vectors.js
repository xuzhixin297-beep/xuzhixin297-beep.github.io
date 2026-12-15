import { vectorEnds, natural } from './math-input.js';
import { planePoints } from './math-plane.js';

function point(x,y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('domain');
    return {x:[0,x || 0], y:[0,y || 0]};
}

function unit(x,y) {
    const scale = Math.max(Math.abs(x),Math.abs(y));
    if (!scale) throw Error('domain');
    const length = Math.hypot(x/scale,y/scale);
    return [x/scale/length,y/scale/length];
}

function info(label,value,suffix = '') {
    if (!Number.isFinite(value)) throw Error('domain');
    return {info:`${label} = ${Number(value.toPrecision(10))}${suffix}`};
}

export function vectorResult(rows,index,a,b) {
    // Absolute one-based references include hidden rows. A pending entry marks a cycle.
    const cache = new Map();
    function resolve(i) {
        if (cache.has(i)) {
            const result = cache.get(i);
            if (!result) throw Error('cycle');
            return result;
        }
        if (cache.size >= 64) throw Error('length');
        const row = rows[i];
        if (!Number.isInteger(i) || i < 0 || row?.kind !== 'vector') throw Error('reference');
        if (row.error) throw Error(row.error);
        if (row.endpoints) return row.endpoints;
        if (typeof row.text !== 'string' || row.text.length > 160 || /[=#\r\n]/.test(row.text)) throw Error('syntax');
        cache.set(i,null);
        const result = evaluate(row.text.trim().replaceAll('−','-').replaceAll('，',','));
        cache.set(i,result);
        return result;
    }
    function ref(n) {
        const result = resolve(Number(n)-1);
        if (!result.x) throw Error('reference');
        return [result.x[1]-result.x[0],result.y[1]-result.y[0]];
    }
    function evaluate(text) {
        const ends=vectorEnds(natural(text));
        if (ends) {
            const [p,q]=ends.map(s=>planePoints('vector',s,a,b));
            return {x:[p.x[1],q.x[1]],y:[p.y[1],q.y[1]]};
        }
        const sum = /^v(\d+)\s*([+-])\s*v(\d+)$/.exec(text);
        if (sum) {
            const [x,y] = ref(sum[1]), [u,v] = ref(sum[3]);
            return sum[2] === '+' ? point(x+u,y+v) : point(x-u,y-v);
        }
        const pair = /^(proj|dot|angle)\s*\(\s*v(\d+)\s*,\s*v(\d+)\s*\)$/.exec(text);
        if (pair) {
            const [x,y] = ref(pair[2]), [u,v] = ref(pair[3]);
            if (pair[1] === 'dot') return info('点积',x*u+y*v);
            const [p,q] = unit(u,v);
            if (pair[1] === 'angle') {
                const [r,s] = unit(x,y);
                return info('夹角',Math.atan2(Math.abs(r*q-s*p),r*p+s*q)*180/Math.PI,'°');
            }
            const length = x*p+y*q;
            return point(length*p,length*q);
        }
        const mat = /^mat\s*\(([^,]+),([^,]+),([^,]+),([^,]+),\s*v(\d+)\s*\)$/.exec(text);
        if (mat) {
            const [x,y] = ref(mat[5]);
            const top = planePoints('vector',`${mat[1]},${mat[2]}`,a,b);
            const bottom = planePoints('vector',`${mat[3]},${mat[4]}`,a,b);
            return point(top.x[1]*x+top.y[1]*y,bottom.x[1]*x+bottom.y[1]*y);
        }
        return planePoints('vector',text,a,b);
    }
    return resolve(index);
}

export function removeVectorRow(rows,index) {
    if (!Number.isInteger(index) || index < 0 || index >= rows.length) return;
    rows.splice(index,1);
    for (const row of rows) {
        if (!['vector','matrix'].includes(row.kind)) continue;
        row.text = row.text.replace(/\b([vg])(\d+)\b/g,(token,prefix,digits) => {
            const n = Number(digits);
            if (!Number.isSafeInteger(n) || n <= index) return token;
            return n === index+1 ? prefix+'0' : prefix+(n-1);
        });
    }
}
