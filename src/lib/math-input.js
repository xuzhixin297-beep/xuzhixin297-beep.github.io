// Both endpoints are positions, never a position plus an offset.
export function vectorEnds(text) {
    const match=/^(?:[a-zA-Z]\w*\s*=\s*)?(?:vec|vector)\s*\(\s*(\(.*\)|\w+)\s*,\s*(\(.*\)|\w+)\s*\)$/i.exec(text);
    return match?.slice(1);
}

export function parameterRange(text) {
    const match=/^(.+?)\s*\{\s*([^{}<>]+?)\s*<=\s*t\s*<=\s*([^{}<>]+?)\s*\}$/.exec(text);
    return match ? [match[1],match[2],match[3]] : [text];
}

const digits='⁰¹²³⁴⁵⁶⁷⁸⁹';
export function natural(source) {
    return source.trim().replace(/[（）＝，＋－｛｝：＜＞]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
        .replace(/[×·⋅]/g,'*').replaceAll('−','-').replaceAll('÷','/').replaceAll('π','pi')
        .replaceAll('≤','<=').replaceAll('≥','>=')
        .replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,s=>'^'+Array.from(s,c=>c==='⁻'?'-':digits.indexOf(c)).join(''))
        .replace(/√\s*(?=\()/g,'sqrt').replace(/√\s*([a-z]|\d+(?:\.\d+)?)/gi,'sqrt($1)')
        .replace(/\|([^|]+)\|/g,'abs($1)')
        .replace(/\b(sin|cos|tan|ln|sqrt)\s*([xyzt])\b/g,'$1($2)');
}
