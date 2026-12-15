import { linearFit } from './math-data.js';

const bytes=32*1024;
const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export async function readCSV(file) {
    if (!/\.csv$/i.test(file.name)) throw Error('file');
    if (file.size>bytes) throw Error('size');
    try {
        return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    } catch { throw Error('read'); }
}

// Numeric CSV/TSV only: quoted numeric fields are allowed but embedded
// delimiters, formulas and multiline fields cannot be a number.
export function importPairs(text) {
    if (text.length>bytes || new TextEncoder().encode(text).length>bytes) throw Error('size');
    const x=[],y=[];
    let separator,first=true;
    for (const [index,line] of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).entries()) {
        if (/^ *$/.test(line)) continue;
        separator??=line.includes('\t')?'\t':',';
        const fields=line.includes(separator==='\t'?',':'\t') ? [] :
            line.split(separator).map(value=>value.trim().replace(/^"([^"]*)"$/,'$1').trim());
        if (first && fields.length===2 && /^x$/i.test(fields[0]) && /^y$/i.test(fields[1])) {
            first=false;
            continue;
        }
        first=false;
        if (fields.length!==2 || fields.some(s=>!number.test(s) || !Number.isFinite(+s) || Math.abs(+s)>1e15 || (+s===0 && /[1-9]/.test(s.split(/[eE]/)[0])))) {
            throw Object.assign(Error('row'),{line:index+1});
        }
        x.push(+fields[0]); y.push(+fields[1]);
        if (x.length>64) throw Error('count');
    }
    if (x.length<2) throw Error('count');
    const texts=[`X=[${x}]`,`Y=[${y}]`,'scatter(X,Y)','f(x)=fit(X,Y)'];
    if (texts.some(text=>text.length>160)) throw Error('length');
    linearFit(x,y); // Reject an undefined line before asking to replace anything.
    return {texts,count:x.length};
}
