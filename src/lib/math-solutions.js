import { roots, intersections } from './math-solver.js';
import { findPoints } from './math-points.js';

// Operate on the same resolved visible rows as the plot, never on saved answers.
export function solutions(series,r) {
    const rows=series.filter(s=>s.relation?.residual);
    const points=[];
    const append=(kind,ids,items)=>{
        for (const p of items.slice(0,16)) {
            if (points.length>=64) break;
            points.push({...p,kind,ids});
        }
    };
    // Prioritize pairs. For three or more equations distinguish a common
    // solution from a pairwise crossing using local residual scales.
    const common=({x,y})=>rows.every(({relation:{residual:f}})=>{
        const h=r/1000, v=f(x,y);
        const scale=Math.max(0,...[f(x+h,y),f(x-h,y),f(x,y+h),f(x,y-h)].filter(Number.isFinite).map(Math.abs));
        return Number.isFinite(v) && Math.abs(v)<=scale*1e-6;
    });
    const joint=[];
    for (let i=0;i<rows.length;i++) for (const other of rows.slice(i+1)) {
        const row=rows[i], f=row.relation, g=other.relation;
        const hits=f.explicit && g.explicit ? roots(x=>f.explicit(x)-g.explicit(x),r).map(x=>({x,y:f.explicit(x)})).filter(p=>Number.isFinite(p.y)) : intersections(f.residual,g.residual,r);
        const pair=[];
        for (const p of hits) {
            if (rows.length<3 || !common(p)) pair.push(p);
            else if (!joint.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<r*1e-6)) joint.push(p);
        }
        append('cross',[row.id,other.id],pair);
    }
    for (const {id,relation:f,points:data} of rows) {
        if (points.length>=64) break;
        const vertical=f.axis==='y';
        const values=roots(vertical?v=>f.residual(0,v):f.residual,r);
        append(vertical?'yroot':'root',[id],values.map(v=>vertical?{x:0,y:v}:{x:v,y:0}));
        if (f.explicit) {
            const turns=findPoints([{id,x:data.x,y:data.y,f:f.explicit}]);
            for (const p of turns) if (p.kind!=='root' && points.length<64) points.push(p);
        }
    }
    return [...joint.slice(0,16).map(p=>({...p,kind:'system',ids:rows.map(row=>row.id)})),...points].slice(0,64);
}
