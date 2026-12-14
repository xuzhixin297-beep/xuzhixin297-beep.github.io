const EPS = 16 * Number.EPSILON;

function finite(n) {
    if (!Number.isFinite(n)) throw Error('domain');
    return n || 0;
}

function path(x, y, color) {
    return {type:'scatter', mode:'lines', x:x.map(finite), y:y.map(finite), line:{color,width:2.5}};
}

function point(x, y, color) {
    x = finite(x);
    y = finite(y);
    return {type:'point', x, y, trace:{type:'scatter', mode:'markers', x:[x], y:[y],
        marker:{size:11,color,line:{color:'white',width:1.5}}}};
}

// Store an anchor and unit direction, independent of the displayed interval.
function line({x,y}, dx, dy, r, color) {
    if (!(r > 0)) throw Error('domain');
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const slope = horizontal ? dy/dx : dx/dy;
    const intercept = horizontal ? y - slope*x : x - slope*y;
    const span = [-r, r], other = span.map(t => intercept + slope*t);
    const trace = horizontal ? path(span,other,color) : path(other,span,color);
    return {type:'line', x, y, dx, dy, trace};
}

function circle({x,y}, radius, color) {
    const xs = [], ys = [];
    for (let i = 0; i < 256; i++) {
        const angle = i * Math.PI / 128;
        xs.push(x + radius*Math.cos(angle));
        ys.push(y + radius*Math.sin(angle));
    }
    xs.push(xs[0]);
    ys.push(ys[0]);
    return {type:'circle', x, y, radius, trace:path(xs,ys,color)};
}

// Signed distance along a chord from its midpoint. A tangent has only one root.
function offset(radius, distance, second) {
    const gap = radius - Math.abs(distance);
    if (Math.abs(gap) <= EPS*radius) {
        if (second) throw Error('domain');
        return 0;
    }
    if (gap < 0) throw Error('domain');
    return Math.sqrt(gap) * Math.sqrt(radius) * Math.sqrt(1 + Math.abs(distance)/radius);
}

function intersect(a, b, second, color) {
    if (a.type === 'circle' && b.type === 'line') [a,b] = [b,a];
    // Measure chord height on the smaller circle to retain precision near tangency.
    const reverse = a.type === 'circle' && b.type === 'circle' && a.radius > b.radius;
    if (reverse) [a,b] = [b,a];
    const x = b.x - a.x, y = b.y - a.y;
    if (a.type === 'line' && b.type === 'line') {
        const cross = a.dx*b.dy - a.dy*b.dx;
        if (second || Math.abs(cross) <= EPS) throw Error('domain');
        const t = (x*b.dy - y*b.dx)/cross;
        return point(a.x + t*a.dx, a.y + t*a.dy, color);
    }
    if (a.type === 'line' && b.type === 'circle') {
        const d = x*a.dy - y*a.dx;
        const t = offset(b.radius, d, second) * (second ? 1 : -1);
        return point(b.x - d*a.dy + t*a.dx, b.y + d*a.dx + t*a.dy, color);
    }
    if (a.type === 'circle' && b.type === 'circle') {
        const length = finite(Math.hypot(x,y));
        if (!length) throw Error('domain');
        const u = x/length, v = y/length;
        // Project onto the line of centers; avoid subtracting squared radii.
        const d = length > a.radius
            ? (length-b.radius)/length * (length/2+b.radius/2) + a.radius/length * (a.radius/2)
            : length/2 + (a.radius-b.radius)/length * (a.radius/2+b.radius/2);
        const h = offset(a.radius, d, second) * (second !== reverse ? -1 : 1);
        return point(a.x + d*u - h*v, a.y + d*v + h*u, color);
    }
    throw Error('reference');
}

// Signatures also drive command recognition in the expression resolver.
const signatures = {
    line:['pp'], segment:['pp'], midpoint:['pp'], circle:['pp'], perpbisector:['pp'],
    distance:['pp','pl'], angle:['ppp','ll'], slope:['pp','l'],
    area:['c','polygon'], perimeter:['c','polygon'], radius:['c'], circumference:['c'],
    perp:['pl'], parallel:['pl'], foot:['pl'], reflect:['pl','pp'],
    bisector:['ppp'], circumcircle:['ppp'], incircle:['ppp'], tangent:['pc'],
    intersect:['ll','lc','cl','cc']
};
export const constructionNames = Object.keys(signatures);

const dist = (a,b) => finite(Math.hypot(b.x-a.x,b.y-a.y));
const mid = (a,b) => ({x:a.x/2+b.x/2,y:a.y/2+b.y/2});
function direction(a,b) {
    const length = dist(a,b);
    if (!length) throw Error('domain');
    return {dx:(b.x-a.x)/length,dy:(b.y-a.y)/length,length};
}
function normalDistance(p,l) {
    return (p.x-l.x)*l.dy - (p.y-l.y)*l.dx;
}
function angle(u,v,acute) {
    const dot = u.dx*v.dx+u.dy*v.dy;
    return Math.atan2(Math.abs(u.dx*v.dy-u.dy*v.dx),acute ? Math.abs(dot) : dot)*180/Math.PI;
}

// Translate to the first vertex before taking cross products. Reject crossing
// edges: the algebraic area of a bow tie is not the area the student sees.
function polygon(points) {
    const [origin] = points, n = points.length;
    const cross = (a,b,c) => finite((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x));
    const separated = (a,b,c,d) => Math.max(a,b)<Math.min(c,d) || Math.max(c,d)<Math.min(a,b);
    const sameSide = (a,b,c,d) => Math.sign(cross(a,b,c))*Math.sign(cross(a,b,d))>0;
    let area = 0, perimeter = 0, x = 0, y = 0;
    for (let i=0;i<n;i++) {
        const a = points[i], b = points[(i+1)%n];
        const length = dist(a,b);
        if (!length) throw Error('domain');
        perimeter += length;
        area += cross(origin,a,b)/2;
        x += a.x/n;
        y += a.y/n;
        for (let j=i+2;j<n;j++) {
            if (!i && j===n-1) continue;
            const c = points[j], d = points[(j+1)%n];
            if (separated(a.x,b.x,c.x,d.x) || separated(a.y,b.y,c.y,d.y)) continue;
            if (!sameSide(a,b,c,d) && !sameSide(c,d,a,b)) throw Error('domain');
        }
    }
    if (!area) throw Error('domain');
    return {area:Math.abs(area),perimeter,x,y};
}

function triangleCircle(op,a,b,c,color) {
    const u = direction(a,b), v = direction(a,c);
    const cross = u.dx*v.dy-u.dy*v.dx;
    if (Math.abs(cross)<=EPS) throw Error('domain');
    if (op==='incircle') {
        const perimeter = finite(u.length+v.length+dist(b,c));
        const scale = u.length/perimeter*v.length;
        return circle({x:a.x+scale*(u.dx+v.dx),y:a.y+scale*(u.dy+v.dy)},scale*Math.abs(cross),color);
    }
    // The center projects onto each side at half its length.
    const x = (u.length*v.dy-v.length*u.dy)/(2*cross);
    const y = (v.length*u.dx-u.length*v.dx)/(2*cross);
    return circle({x:a.x+x,y:a.y+y},Math.hypot(x,y),color);
}

function tangent(p,c,second,r,color) {
    const {dx,dy,length} = direction(c,p);
    const ratio = c.radius/length;
    if (ratio>1+EPS || (second && ratio>=1-EPS)) throw Error('domain');
    if (ratio>=1-EPS) return line(p,-dy,dx,r,color);
    const s = Math.sqrt((1-ratio)*(1+ratio)) * (second ? -1 : 1);
    return line(p,-dy*ratio-dx*s,dx*ratio-dy*s,r,color);
}

/** Accept only identifiers plus the optional branch number for two-root operations. */
export function construct(text, lookup, r = 10, color, annotate) {
    if (typeof text !== 'string' || text.length>160) throw Error('syntax');
    const match = /^([a-z]+)\s*\(([^()]*)\)$/.exec(text.trim());
    if (!match || !Object.hasOwn(signatures,match[1])) throw Error('syntax');
    const [,op,args] = match;
    const names = args.split(/[,，]/).map(s=>s.trim());
    const index = (op==='intersect' || op==='tangent') && names.length===3 ? names.pop() : '1';
    const possible = signatures[op].filter(s=>s==='polygon' ? names.length>=3 : names.length===s.length);
    if (!possible.length || !/^[12]$/.test(index) || names.some(s=>!/^([A-Za-z]\w*)$/.test(s))) throw Error('syntax');
    const objects = names.map(lookupName=>lookup(lookupName));
    const types = objects.map(obj=>({point:'p',line:'l',circle:'c'})[obj?.type] ?? '?').join('');
    if (!possible.some(s=>s==='polygon' ? /^p+$/.test(types) : s===types)) throw Error('reference');
    for (const obj of objects) { finite(obj.x); finite(obj.y); }
    const [a,b,c] = objects;
    const measure = (value,anchor,guide=[]) => {
        value = finite(value);
        annotate?.({op,x:finite(anchor.x),y:finite(anchor.y),guide:guide.map(({x,y})=>({x:finite(x),y:finite(y)}))});
        return {type:'scalar',value};
    };
    if (op==='intersect') return intersect(a,b,index==='2',color);
    if (op==='tangent') return tangent(a,b,index==='2',r,color);
    if (types==='c') {
        const edge = {x:a.x+a.radius,y:a.y};
        if (op==='radius') return measure(a.radius,mid(a,edge),[a,edge]);
        if (op==='area') return measure(Math.PI*a.radius**2,a);
        return measure(2*Math.PI*a.radius,{x:a.x,y:a.y+a.radius});
    }
    if (op==='area' || op==='perimeter') {
        const shape = polygon(objects);
        return measure(shape[op],shape,[...objects,a]);
    }
    if (op==='angle' && types==='ll') {
        const anchor = Math.abs(a.dx*b.dy-a.dy*b.dx)<=EPS ? mid(a,b) : intersect(a,b,false,color);
        return measure(angle(a,b,true),anchor);
    }
    if (op==='slope') {
        const {dx,dy} = b ? direction(a,b) : a;
        return measure(dy/dx,b ? mid(a,b) : a,b ? [a,b] : []);
    }
    if (op==='circumcircle' || op==='incircle') return triangleCircle(op,a,b,c,color);
    if (op==='bisector' || op==='angle') {
        const u = direction(b,a), v = direction(b,c);
        if (op==='angle') return measure(angle(u,v,false),b,[a,b,c]);
        const dx = u.dx+v.dx, dy = u.dy+v.dy, length = Math.hypot(dx,dy);
        if (length<=EPS) throw Error('domain');
        return line(b,dx/length,dy/length,r,color);
    }
    if (op==='perp') return line(a,-b.dy,b.dx,r,color);
    if (op==='parallel') return line(a,b.dx,b.dy,r,color);
    if (types==='pl') {
        const normal = normalDistance(a,b);
        const shift = op==='reflect' ? 2*normal : normal;
        const foot = point(a.x-shift*b.dy,a.y+shift*b.dx,color);
        if (op==='distance') return measure(Math.abs(normal),mid(a,foot),[a,foot]);
        return foot;
    }
    if (op==='reflect') return point(b.x+(b.x-a.x),b.y+(b.y-a.y),color);
    if (op==='midpoint') return point(mid(a,b).x,mid(a,b).y,color);
    if (op==='distance') return measure(dist(a,b),mid(a,b),[a,b]);
    const {dx,dy,length} = direction(a,b);
    if (op==='line') return line(a,dx,dy,r,color);
    if (op==='perpbisector') return line(mid(a,b),-dy,dx,r,color);
    if (op==='circle') return circle(a,length,color);
    return {type:'segment',trace:path([a.x,b.x],[a.y,b.y],color)};
}
