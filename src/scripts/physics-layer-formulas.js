import katex from 'katex';
import 'katex/dist/katex.min.css';

// The zero-height sibling follows the canvas through layout changes without
// wrapping it (the studio owns its pointer capture and viewport sizing).
export function formulaLabels(canvas){
    const host=document.createElement('div'), overlay=document.createElement('div');
    host.className='formula-host';overlay.className='formula-overlay';
    host.append(overlay);canvas.before(host);
    const labels=new Map();
    return function render(items,matrix){
        for(const [note,el] of labels)if(!items.some(item=>item.n===note)){
            el.remove();labels.delete(note);
        }
        items.forEach(({n,x,y},i)=>{
            let el=labels.get(n);
            if(!el){
                el=document.createElement('span');labels.set(n,el);overlay.append(el);
            }
            if(el.dataset.tex!==n.text){
                el.dataset.tex=n.text;
                try{
                    katex.render(n.text,el,{trust:false,strict:'error',throwOnError:true,maxSize:10,maxExpand:100,globalGroup:false});
                }catch{
                    // Invalid or disallowed commands remain literal text, never HTML.
                    el.textContent=n.text;
                }
            }
            const {a,b,c,d,e,f}=matrix;
            const px=a*x+c*y+e,py=b*x+d*y+f;
            Object.assign(el.style,{left:`${px/10}%`,top:`${py/8}%`,color:n.color,zIndex:String(i),
                transform:`matrix(${a},${b},${c},${d},0,0) translateY(-100%)`});
        });
    };
}
