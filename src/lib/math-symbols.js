import { natural, vectorEnds } from './math-input.js';
import { listValues, dataCommand, calculateData } from './math-data.js';
import { commands, symbolic } from './math-cas.js';
import { constructionNames } from './math-geometry.js';
import { relation, outside } from './math-relations.js';
import { planeNotation, planeExpression, planeConstruction } from './math-plane-input.js';
import { formula } from './math-lab.js';
import { planePoints } from './math-plane.js';

const operations = new Set(constructionNames);
const reserved = new Set(['x','y','a','b','pi','e','sin','cos','tan','asin','acos','atan','sqrt','abs','exp','log','log10','floor','ceil','ln',...operations,...commands]);
const maxDepth = 12;

function bounded(text) {
    if (text.length>160) throw Error('length');
    return text;
}

function prepare(row,r) {
    if (typeof row.text!=='string' || /[#\r\n]/.test(bounded(row.text))) throw Error('syntax');
    let text = natural(row.text);
    if (row.kind==='function' || row.kind==='parametric') text=planeNotation(text,r);
    text=text.replace(/^([a-z])([xy])(?=\s*=)/,'$1*$2')
        .replace(/(?<![A-Za-z_])([xy]{2,})\b/g,s=>s.split('').join('*'))
        .replace(/(?<![A-Za-z_])([xy])\s*\(/g,'$1*(');
    let {kind} = row;
    const def = /^(?:function|point)$/.test(kind) && /^([A-Za-z][A-Za-z0-9_]*)(\s*\(\s*x\s*\))?\s*=\s*(.*)$/.exec(text);
    const name = def && !['x','y'].includes(def[1]) && !(def[2] && reserved.has(def[1])) ? def[1] : undefined;
    if (name) {
        if (reserved.has(name)) throw Error('reserved');
        text = def[3];
    }
    if (kind==='function' && vectorEnds(text)) kind='vector';
    const data=kind==='function' && dataCommand(text);
    if (kind==='function' && !def?.[2] && /^\[.*\]$/.test(text)) kind='list';
    else if (data && (!name || !!def[2]===(data[1]==='fit'))) kind='data';
    else if (kind==='function' && commands.includes(/^([a-z]+)\s*\(/.exec(text)?.[1])) {
        if (name && !def[2]) throw Error('unsupported');
        kind='symbolic';
    } else if (kind==='function' && !(name && def[2])) {
        if (operations.has(/^([a-z]+)\s*\(/.exec(text)?.[1])) kind='construction';
        else ({kind,text}=planeExpression(text,name));
    }
    return {...row,kind,text:bounded(text),...(name && {name})};
}

// Only splice whole identifiers and balanced one-argument calls. Arithmetic,
// including arguments discarded by constant functions, stays on formula's whitelist.
function expand(text,get,depth=0,exact=false) {
    if (depth>maxDepth) throw Error('depth');
    const tokens = /[A-Za-z][A-Za-z0-9_]*/g;
    let out='', start=0, match;
    while ((match=tokens.exec(text))) {
        const ref = get(match[0],depth);
        if (!ref) continue;
        out+=text.slice(start,match.index);
        if (ref.kind==='scalar') {
            if (exact && !ref.exactText) throw Error('unsupported');
            out+='('+(exact?ref.exactText:ref.value)+')';
        }
        else if (ref.kind==='function') {
            const open = /^\s*\(/.exec(text.slice(tokens.lastIndex));
            if (!open) throw Error('argument');
            const begin=tokens.lastIndex+open[0].length;
            let end=begin, level=1;
            for (;end<text.length && level;end++) {
                if (text[end]==='(') level++;
                if (text[end]===')') level--;
            }
            if (level) throw Error('argument');
            const arg=expand(text.slice(begin,end-1),get,depth+1,exact);
            if (arg.includes('=')) throw Error('argument');
            formula(arg,true);
            if (exact && !ref.exactText) throw Error('unsupported');
            out+=`(${(exact?ref.exactText:ref.text).replace(/(?<![A-Za-z_])x\b/g,()=>`(${arg})`)})`;
            tokens.lastIndex=end;
        } else throw Error('type');
        bounded(out);
        start=tokens.lastIndex;
    }
    return bounded(out+text.slice(start));
}

export function resolveRows(rows,a=0,b=0,r=5) {
    const names=new Map(), duplicate=new Set();
    const result=rows.map((row,i)=>{
        if (!['function','point','implicit','inequality','parametric'].includes(row.kind) && !(row.kind==='vector' && vectorEnds(natural(row.text)))) return {...row};
        try {
            const item=prepare(row,r);
            if (item.name) {
                if (names.has(item.name)) duplicate.add(item.name);
                names.set(item.name,i);
            }
            return item;
        } catch (err) { return {...row,error:err.message}; }
    });
    for (const row of result) {
        if (row.error) continue;
        if (row.kind==='parametric') {
            row.text=row.text.replace(/(?<![A-Za-z_])([a-z])t\b/g,(id,k)=>names.has(id)?id:k+'*t');
            continue;
        }
        if (!['function','implicit','inequality','scalar'].includes(row.kind)) continue;
        row.text=row.text.replace(/(?<![A-Za-z_])([a-z])([xy])\b(?!\s*\()/g,(id,k,v)=>names.has(id)?id:k+'*'+v);
        if (row.kind==='function' && !row.name && /(?<![A-Za-z_])y\b/.test(row.text.replace(/^y\s*=/,''))) row.kind='implicit';
    }
    const visiting=new Set(), done=new Set(), objects=new Map(), heights=[];
    function resolve(i,depth) {
        if (depth>maxDepth) throw Error('depth');
        if (visiting.has(i)) throw Error('cycle');
        const row=result[i];
        if (row.error) throw Error(row.error);
        if (done.has(i)) return row;
        if (duplicate.has(row.name)) throw Error('duplicate');
        visiting.add(i);
        heights[i]=0;
        // Count cached dependencies too, independently of input order.
        function get(name,nesting=0) {
            if (!names.has(name)) return;
            const j=names.get(name), ref=resolve(j,depth+nesting+1);
            heights[i]=Math.max(heights[i],heights[j]+nesting+1);
            if (heights[i]>maxDepth) throw Error('depth');
            return ref;
        }
        try {
            if (row.kind==='vector') {
                const [p,q]=vectorEnds(row.text).map(s=>{
                    if (s.startsWith('(')) {
                        const {x,y}=planePoints('vector',expand(s,get),a,b);
                        return {x:x[1],y:y[1]};
                    }
                    const point=get(s)?.point;
                    if (!point) throw Error('reference');
                    return point;
                });
                row.endpoints={x:[p.x,q.x],y:[p.y,q.y]};
            } else if (row.kind==='data' && !names.has(dataCommand(row.text)[1])) {
                Object.assign(row,calculateData(row,get));
                if (row.kind==='function') {
                    const f=formula(row.text,false);
                    row.relation={residual:(x,y)=>f(x)-y,explicit:x=>f(x)};
                }
            } else if (row.kind==='list') {
                row.values=listValues(expand(row.text,get),a,b);
                row.answer=`n = ${row.values.length}`;
            } else if (row.kind==='construction') {
                const object=planeConstruction(row.text,name=>{
                    get(name);
                    return objects.get(name);
                },s=>expand(s,get),a,b,r,row.color,measurement=>{
                    row.measurement=measurement;
                    if (measurement.op==='angle') row.unit='°';
                });
                if (object.type==='scalar') Object.assign(row,{kind:'scalar',value:object.value});
                else {
                    const {trace,...shape}=object;
                    row.trace=trace;
                    row.shape=shape;
                }
                if (row.name) objects.set(row.name,object);
            } else {
                if (row.kind==='data') row.kind=row.name && !/^\s*\w+\s*\(/.test(rows[i].text) ? 'scalar' : 'function';
                const lookup=(name,nesting)=>{
                    if (row.kind==='parametric' && name==='t') return;
                    return get(name,nesting);
                };
                let text;
                if (row.kind==='symbolic') {
                    try {
                        const op=/^[a-z]+/.exec(row.text)[0];
                        row.answer=symbolic(expand(row.text,lookup,0,true));
                        if (op==='solve' || op==='limit') {
                            if (row.name) throw Error('unsupported');
                            text=row.text;
                        } else {
                            text=row.exactText=row.answer;
                            row.kind='function';
                            if (op==='integrate') row.answer+=' + C';
                        }
                    } catch { throw Error('unsupported'); }
                } else {
                    text=expand(row.text,lookup);
                    if (row.name && ['function','scalar'].includes(row.kind)) {
                        // Never substitute rounded numerical values into exact algebra.
                        try { row.exactText=expand(row.text,lookup,0,true); } catch { /* numerical use only */ }
                    }
                }
                if (row.kind==='point') {
                    const {x,y}=planePoints('vector',text,a,b);
                    if (row.name) objects.set(row.name,{type:'point',x:x[1],y:y[1]});
                } else if (row.kind==='scalar') {
                    if (/[=<>≤≥]|(?<![A-Za-z_])x\b/.test(text)) throw Error('syntax');
                    const value=formula(text,false,b)(NaN,0,a);
                    if (!Number.isFinite(value)) throw Error('domain');
                    row.value=value;
                } else if (row.kind==='function') {
                    if (row.name && outside(text).includes('=')) throw Error('syntax');
                    const fn=formula(text,false,b);
                    row.relation={residual:(x,y)=>fn(x,0,a)-y, explicit:x=>fn(x,0,a)};
                } else if (row.kind==='implicit' || row.kind==='inequality') {
                    row.relation=relation(text,row.kind,a,b);
                }
                row.text=text;
            }
            // Expose the same coordinates used by constructions, including dependent points.
            const object = objects.get(row.name);
            if (object?.type==='point') row.point={x:object.x,y:object.y};
            done.add(i);
            return row;
        } finally { visiting.delete(i); }
    }
    result.forEach((row,i)=>{
        if (!(row.kind==='vector' && vectorEnds(row.text)) && !['function','point','implicit','inequality','parametric','construction','scalar','symbolic','list','data'].includes(row.kind)) return;
        try { resolve(i,0); }
        catch (err) { row.error=err.message || 'syntax'; }
    });
    return result;
}

// Offer parameters only for isolated letters, never names of calls or objects.
export function missingParameters(rows) {
    const defined=new Set(rows.map(row=>row.name)), missing=new Set();
    for (const row of rows) {
        if (!row.visible || !['function','scalar','implicit','inequality','symbolic','point','parametric','construction'].includes(row.kind)) continue;
        for (const m of row.text.matchAll(/[A-Za-z_][A-Za-z_0-9]*/g)) {
            const key=m[0];
            if (key==='t' && row.kind==='parametric') continue;
            if (!/^[a-z]$/.test(key) || reserved.has(key) || defined.has(key) || /^\s*\(/.test(row.text.slice(m.index+1))) continue;
            missing.add(key);
        }
    }
    return [...missing];
}
