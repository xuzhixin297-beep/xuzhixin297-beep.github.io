// The viewport, not the bounding box of the current data, determines one unit.
export function spaceRadius(r) {
    return Math.min(1000,Math.max(.01,r));
}
export function planeWindow(r,w,h) {
    const unit=r/Math.max(1,Math.min(w,h));
    return {x:[-w*unit,w*unit],y:[-h*unit,h*unit]};
}
export function samplingWindow(view) {
    const [l,h]=view.x;
    return {center:(l+h)/2,half:(h-l)/2,extent:Math.min(100,Math.max(.1,...view.x.map(Math.abs),...view.y.map(Math.abs)))};
}
export function graphAxes({surface,r,view,axes,grid,ink,border,complex,light,compact}) {
    const common={autorange:false,showgrid:grid,gridcolor:border,showticklabels:axes,zeroline:axes,
        zerolinewidth:2,zerolinecolor:ink,tickfont:{size:compact?11:13,color:ink},ticks:'',showline:false};
    if (!surface) {
        const axis=k=>({...common,range:[...view[k]],nticks:compact?6:10,title:{text:''}});
        const zero=([lo,hi])=>Math.max(0,Math.min(1,-lo/(hi-lo)));
        const annotations=axes?['x','y'].map((key,i)=>({xref:'paper',yref:'paper',x:i?zero(view.x):1,y:i?1:zero(view.y),
            xshift:i?-12:5,yshift:i?10:-14,showarrow:false,font:{size:14,color:ink},
            text:`<b>${key}</b>`+(complex?(i?' · Im':' · Re'):'')})):[];
        return {xaxis:axis('x'),yaxis:{...axis('y'),scaleanchor:'x',scaleratio:1},annotations,dragmode:'pan'};
    }
    const axis=()=>({...common,range:[-r,r],title:{text:''},showbackground:false,showgrid:false,
        showticklabels:false,zeroline:false,showspikes:false});
    const camera={eye:{x:1.45,y:-1.65,z:1.15},up:{x:0,y:0,z:1},...view,projection:{type:'orthographic'}};
    return {scene:{xaxis:axis(),yaxis:axis(),zaxis:axis(),camera,aspectmode:'cube',dragmode:'turntable'}};
}
// A single z=0 grid avoids three competing back walls. Tick labels travel with the axes.
export function spaceGuides(r,axes,grid,light,compact) {
    const colors=light?['#b53b37','#087553','#235cc9']:['#ff897c','#57d5a1','#88b5ff'];
    const result=[],base={type:'scatter3d',hoverinfo:'skip',showlegend:false};
    const target=r/(compact?2:4), decade=10**Math.floor(Math.log10(target));
    const step=[1,2,2.5,5,10].find(n=>n*decade>=target)*decade;
    const ticks=Math.floor(r/step+1e-9);
    if(grid){
        const x=[],y=[],z=[];
        for(let n=-ticks;n<=ticks;n++) {
            if(!n && axes) continue;
            const v=n*step;
            x.push(-r,r,null,v,v,null); y.push(v,v,null,-r,r,null); z.push(0,0,null,0,0,null);
        }
        result.push({...base,x,y,z,mode:'lines',line:{width:1.5,color:light?'#899baa':'#91a5bb'},opacity:.38});
    }
    if(axes) colors.forEach((color,i)=>{
        const coords={x:[],y:[],z:[]},text=[];
        function put(v,label) {
            for(const [j,k] of ['x','y','z'].entries()) coords[k].push(i===j?v:0);
            text.push(label);
        }
        put(-r,'');
        for(let n=-ticks;n<=ticks;n++) {
            const v=n*step;
            if(v<r*.85 && (n || i===2)) put(v,String(+v.toPrecision(5)));
        }
        put(r,'+'+'xyz'[i]);
        result.push({...base,...coords,mode:'lines+text',line:{width:4,color},text,textfont:{size:compact?11:13,color},
            textposition:['bottom center','top center','middle right'][i]});
    });
    return result;
}
