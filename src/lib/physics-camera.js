// A viewport into the fixed 10 × 8 m simulation. One scale for both axes.
export const initialCamera=Object.freeze({x:5,y:4,width:10,background:'auto',axes:false});
export function validCamera(c){
    return c && typeof c==='object' && Object.keys(c).every(k=>Object.hasOwn(initialCamera,k)) &&
        Number.isFinite(c.x)&&c.x>=0&&c.x<=10&&Number.isFinite(c.y)&&c.y>=0&&c.y<=8&&
        Number.isFinite(c.width)&&c.width>=2&&c.width<=20&&typeof c.axes==='boolean'&&
        typeof c.background==='string'&&(c.background==='auto'||/^#[\da-f]{6}$/i.test(c.background));
}
export function viewport({x,y,width}=initialCamera){
    const scale=10/width,left=x-width/2,bottom=y-width*.4;
    return {scale,left,bottom,tx:-100*left*scale,ty:800-(800-bottom*100)*scale,
        point:(u,v)=>[left+width*u,bottom+width*.8*v]};
}
export function cameraInk(color,fallback){
    if(color==='auto')return fallback;
    const [r,g,b]=color.slice(1).match(/../g).map(hex=>parseInt(hex,16));
    return r*.299+g*.587+b*.114>146?'#172533':'#fff';
}
