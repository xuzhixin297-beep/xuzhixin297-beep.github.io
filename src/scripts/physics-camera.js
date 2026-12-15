import {initialCamera,viewport,cameraInk} from '../lib/physics-camera.js';

export function cameraTools({get,state,draw,remember}){
    const current=()=>state().camera??initialCamera;
    const fields=['width','x','y','axes','background'];
    function sync(){
        const c=current(),{left,bottom,scale}=viewport(c);
        for(const k of fields){
            const input=get('camera-'+k);
            if(k==='axes')input.checked=c.axes;
            else input.value=c[k]==='auto'?'#ffffff':c[k];
        }
        get('camera-range').textContent=`×${+scale.toFixed(2)} · x [${+left.toFixed(2)}, ${+(left+c.width).toFixed(2)}] · y [${+bottom.toFixed(2)}, ${+(bottom+c.width*.8).toFixed(2)}] m`;
    }
    for(const k of fields){
        const input=get('camera-'+k);
        input.oninput=()=>{
            const value=k==='axes'?input.checked:k==='background'?input.value:input.valueAsNumber;
            state().camera={...current(),[k]:value};sync();draw();
        };
        input.onchange=remember;
    }
    get('camera-reset').onclick=()=>{delete state().camera;sync();remember();draw()};
    function begin(ctx,fallback){
        const c=current(),{tx,ty,scale}=viewport(c),ink=cameraInk(c.background,fallback);
        ctx.clearRect(0,0,1000,800);ctx.save();
        if(c.background!=='auto'){ctx.fillStyle=c.background;ctx.fillRect(0,0,1000,800)}
        ctx.setTransform(scale,0,0,scale,tx,ty);
        ctx.strokeStyle=ink;ctx.lineWidth=2/scale;
        if(c.width>10||c.x!==5||c.y!==4){ctx.globalAlpha=.4;ctx.strokeRect(0,0,1000,800);ctx.globalAlpha=1}
        return ink;
    }
    function axes(ctx,ink){
        if(!current().axes)return;
        const {scale,tx,ty}=viewport(current());
        ctx.save();ctx.resetTransform();ctx.fillStyle=ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.font='20px system-ui';
        const x=Math.max(2,Math.min(948,tx)),y=Math.min(798,Math.max(32,ty+800*scale));
        ctx.beginPath();ctx.moveTo(x,4);ctx.lineTo(x,800);ctx.moveTo(0,y);ctx.lineTo(996,y);ctx.stroke();
        for(let i=0;i<=10;i++){
            const u=tx+i*100*scale,v=ty+(800-i*100)*scale;
            if(u>x+18&&u<936)ctx.fillText(i,u-6,y-8);
            if(i<=8&&v<y-20&&v>46)ctx.fillText(i,x+8,v+6);
        }
        ctx.fillText('x / m',940,y-8);ctx.fillText('y / m',x+6,24);ctx.restore();
    }
    function pointer(e,canvas){
        const r=canvas.getBoundingClientRect();
        return viewport(current()).point((e.clientX-r.left)/r.width,(r.bottom-e.clientY)/r.height);
    }
    return {begin,axes,sync,pointer};
}
