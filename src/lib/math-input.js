const digits='⁰¹²³⁴⁵⁶⁷⁸⁹';
export function natural(source) {
    return source.trim().replace(/[（）＝，＋－｛｝：＜＞]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
        .replace(/[×·⋅]/g,'*').replaceAll('−','-').replaceAll('÷','/').replaceAll('π','pi')
        .replaceAll('≤','<=').replaceAll('≥','>=')
        .replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,s=>'^'+Array.from(s,c=>c==='⁻'?'-':digits.indexOf(c)).join(''))
        .replace(/√\s*(?=\()/g,'sqrt').replace(/√\s*([a-z]|\d+(?:\.\d+)?)/gi,'sqrt($1)')
        .replace(/\|([^|]+)\|/g,'abs($1)')
        .replace(/\b(sin|cos|tan|ln|sqrt)\s*([xyz])\b/g,'$1($2)');
}
