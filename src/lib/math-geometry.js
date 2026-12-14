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

/** Resolve two named objects afresh. Only intersect accepts a third argument (1 or 2). */
export function construct(text, lookup, r = 10, color) {
    if (typeof text !== 'string') throw Error('syntax');
    const match = /^(line|segment|midpoint|distance|perp|parallel|foot|reflect|circle|intersect)\s*\(\s*([A-Za-z]\w*)\s*,\s*([A-Za-z]\w*)\s*(?:,\s*([12])\s*)?\)$/.exec(text.trim().replaceAll('，',','));
    if (!match || (match[4] && match[1] !== 'intersect')) throw Error('syntax');
    const [,op,left,right,index] = match;
    const a = lookup(left), b = lookup(right);
    if (!a || !b) throw Error('reference');
    if (op === 'intersect') return intersect(a,b,index === '2',color);
    const onLine = ['perp','parallel','foot','reflect'].includes(op);
    if (a.type !== 'point' || b.type !== (onLine ? 'line' : 'point')) throw Error('reference');
    const x = finite(a.x), y = finite(a.y);
    if (op === 'perp') return line(a,-b.dy,b.dx,r,color);
    if (op === 'parallel') return line(a,b.dx,b.dy,r,color);
    if (op === 'foot' || op === 'reflect') {
        const normal = (x-b.x)*b.dy - (y-b.y)*b.dx;
        const shift = op === 'foot' ? normal : 2*normal;
        return point(x-shift*b.dy,y+shift*b.dx,color);
    }
    const u = finite(b.x), v = finite(b.y);
    if (op === 'midpoint') return point(x/2 + u/2, y/2 + v/2, color);
    const dx = u-x, dy = v-y, length = finite(Math.hypot(dx,dy));
    if (op === 'distance') return {type:'scalar', value:length};
    if (!length) throw Error('domain');
    if (op === 'line') return line(a,dx/length,dy/length,r,color);
    if (op === 'circle') return circle(a,length,color);
    return {type:'segment', trace:path([x,u],[y,v],color)};
}
