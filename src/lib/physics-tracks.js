function check(ok, message) {
    if (!ok) throw new RangeError(message);
}
function number(x, low = -Infinity, high = Infinity) {
    if (!Number.isFinite(x) || x < low || x > high) throw new RangeError(`Expected a finite number in [${low}, ${high}]`);
    return x;
}
const coordinate = x => number(x, -1e6, 1e6);
const speed = v => number(v, -1e4, 1e4);

// Scalar jets [value, first derivative, second derivative]. Only grammar nodes
// below are executable; identifiers never resolve to host object properties.
function chain([, d, dd], value, slope, curvature) {
    return [value, slope*d, curvature*d*d + slope*dd];
}
function product([a,b,c], [x,y,z]) {
    return [a*x, b*x+a*y, c*x+2*b*y+a*z];
}
function power(a, b) {
    const [x] = a, [n,d,dd] = b;
    if (!d && !dd) {
        if (!a[1] && !a[2]) return [number(x**n),0,0];
        if (n === 0) return [1,0,0];
        if (n === 1) return a;
        return chain(a, x**n, n*x**(n-1), n*(n-1)*x**(n-2));
    }
    const log = product(b, chain(a, Math.log(x), 1/x, -1/(x*x)));
    const value = Math.exp(log[0]);
    return chain(log, value, value, value);
}
function expression(source, variable) {
    check(typeof source === 'string' && source.length <= 256, 'Expected a formula of at most 256 characters');
    const tokens = source.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z]+|\S/g) ?? [];
    let i = 0;
    function group() {
        const body = parse(0);
        check(tokens[i++] === ')', 'Missing closing parenthesis');
        return body;
    }
    function atom() {
        const token = tokens[i++];
        if (token === '(') return group();
        if (token === variable) return x => [x,1,0];
        if (token === '-' || token === '+') {
            const arg = parse(3);
            return token === '-' ? x => arg(x).map(n => -n) : arg;
        }
        if (['sin','cos','sqrt'].includes(token)) {
            check(tokens[i++] === '(', 'Expected function argument');
            const arg = group();
            return x => {
                const a = arg(x), [u] = a;
                if (token === 'sqrt') return power(a,[0.5,0,0]);
                const s = Math.sin(u), c = Math.cos(u);
                return token === 'sin' ? chain(a,s,c,-s) : chain(a,c,-s,-c);
            };
        }
        const value = token === 'pi' || token === 'π' ? Math.PI : number(Number(token));
        return () => [value,0,0];
    }
    function parse(min) {
        let left = atom();
        for (;;) {
            const op = tokens[i];
            const rank = op === '^' ? 3 : op === '*' || op === '/' ? 2 : op === '+' || op === '-' ? 1 : -1;
            if (rank < min) return left;
            i++;
            const lhs = left, rhs = parse(op === '^' ? rank : rank+1);
            left = x => {
                const a = lhs(x), b = rhs(x);
                if (op === '^') return power(a,b);
                if (op === '*') return product(a,b);
                if (op === '/') return product(a,power(b,[-1,0,0]));
                return a.map((v,j) => op === '+' ? v+b[j] : v-b[j]);
            };
        }
    }
    const fn = parse(0);
    check(i === tokens.length, 'Unexpected formula token');
    return x => fn(x).map(v => number(v));
}

// Uniform cubic interpolation. Solve the tridiagonal (cyclic if closed)
// system for the knot second derivatives, with natural open ends.
function spline(points, closed) {
    check(points.length >= 2 && points.length <= 64, 'Expected 2–64 points');
    const p = Array.from(points, pair => {
        check(Array.isArray(pair) && pair.length === 2, 'Expected [x,y]');
        return Array.from(pair, coordinate);
    });
    const same = (a,b) => a[0] === b[0] && a[1] === b[1];
    if (closed && same(p[0],p.at(-1))) p.pop();
    const n = p.length, count = closed ? n : n-1;
    check(!closed || new Set(p.map(a => a.join(','))).size >= 3, 'Closed spline needs three distinct points');
    const rows = p.map((point,i) => {
        const row = new Float64Array(n+2);
        const prev = (i+n-1)%n, next = (i+1)%n;
        if (i < count) check(!same(point,p[next]), 'Repeated adjacent point');
        if (!closed && (i === 0 || i === n-1)) row[i] = 1;
        else {
            row[i] = 4;
            row[prev] = row[next] = 1;
            for (let j=0; j<2; j++) row[n+j] = 6*(p[prev][j]-2*point[j]+p[next][j]);
        }
        return row;
    });
    for (let i=0; i<n; i++) {
        const pivot = rows[i], divisor = pivot[i];
        for (let j=i; j<n+2; j++) pivot[j] /= divisor;
        for (const row of rows) if (row !== pivot && row[i]) {
            const factor = row[i];
            for (let j=i; j<n+2; j++) row[j] -= factor*pivot[j];
        }
    }
    return q => {
        const i = Math.min(count-1,Math.floor(q*count)), next = (i+1)%n;
        const b = q*count-i, a = 1-b;
        return p[i].map((x,j) => {
            const y = p[next][j], l = rows[i][n+j], r = rows[next][n+j];
            return [a*x+b*y+((a**3-a)*l+(b**3-b)*r)/6,
                count*(y-x+((1-3*a*a)*l+(3*b*b-1)*r)/6), count**2*(a*l+b*r)];
        });
    };
}
function geometry({points = [], x, y, lo, hi, closed}) {
    check(Array.isArray(points), 'Expected a points array');
    let curve;
    if (points.length) curve = spline(points,closed);
    else {
        const span = coordinate(hi)-coordinate(lo);
        check(span > 0, 'Expected lo < hi');
        const axes = [expression(x,'u'),expression(y,'u')];
        curve = q => axes.map(fn => {
            const [v,d,dd] = fn(q === 1 ? hi : lo+span*q);
            return [v,d*span,dd*span*span];
        });
    }
    function sample(q) {
        const [[x,dx,ddx],[y,dy,ddy]] = curve(number(q,0,1));
        const rate = number(Math.hypot(dx,dy),1e-9,1e10);
        const tx = dx/rate, ty = dy/rate;
        const k = number((tx*ddy-ty*ddx)/(rate*rate),-1e8,1e8);
        return {rate, frame:{x:coordinate(x),y:coordinate(y),tx,ty,k}};
    }
    // Integrate ds/dq by Simpson cells. Retain each cell's quadratic
    // speed interpolant for inversion, not a linear interpolation of x,y.
    const cells = 2048, arc = new Float64Array(cells+1), rates = new Float64Array(2*cells+1);
    const first = sample(0);
    let last = first;
    rates[0] = first.rate;
    for (let i=1; i<=2*cells; i++) {
        const s = sample(i/(2*cells));
        check(s.frame.tx*last.frame.tx+s.frame.ty*last.frame.ty > 0, 'Unresolved cusp or sharp bend');
        rates[i] = s.rate;
        if (i%2 === 0) arc[i/2] = arc[i/2-1]+(rates[i-2]+4*rates[i-1]+rates[i])/(6*cells);
        last = s;
    }
    const length = number(arc[cells],1e-7,1e9);
    if (closed) {
        const a = first.frame, b = last.frame;
        check(Math.hypot(a.x-b.x,a.y-b.y) < 1e-8*Math.min(length,1e4) &&
            Math.hypot(a.tx-b.tx,a.ty-b.ty) < 1e-6, 'Closed curve must join in position and tangent');
    }
    function distance(i,z) {
        const a = rates[2*i], m = rates[2*i+1], b = rates[2*i+2];
        return arc[i]+z*(a+z*((4*m-3*a-b)/2+z*2*(a-2*m+b)/3))/cells;
    }
    function arcAt(q) {
        if (q === 1) return length;
        const i = Math.min(cells-1, Math.floor(q*cells));
        return distance(i,q*cells-i);
    }
    function frameAt(s) {
        if (closed) s = (s%length+length)%length;
        if (s <= 0) return {...first.frame};
        if (s >= length) return {...last.frame};
        let i = 0, j = cells;
        while (j-i > 1) {
            const mid = (i+j)>>1;
            if (arc[mid] <= s) i = mid;
            else j = mid;
        }
        let a = 0, b = 1;
        for (let n=0; n<32; n++) {
            const z = (a+b)/2;
            if (distance(i,z) < s) a = z;
            else b = z;
        }
        return sample((i+(a+b)/2)/cells).frame;
    }
    return {at:q => sample(q).frame, arcAt, frameAt, length};
}

// Independent, one-sided terrain. Unit tangents avoid dividing by a tiny dx.
function terrain(config) {
    check(config && typeof config === 'object' && !Array.isArray(config), 'Invalid landing');
    const {points,bounce} = config;
    number(bounce,0,1);
    check(Array.isArray(points) && points.length >= 2 && points.length <= 32, 'Expected 2–32 landing points');
    const edges = [];
    let a;
    for (const pair of points) {
        check(Array.isArray(pair) && pair.length === 2, 'Expected landing [x,y]');
        const b = {x:number(pair[0],-1e4,1e4),y:number(pair[1],-1e4,1e4)};
        if (a) {
            const dx = b.x-a.x, dy = b.y-a.y;
            check(dx > 0, 'Landing x must strictly increase');
            const length = Math.hypot(dx,dy);
            edges.push({a,b,tx:dx/length,ty:dy/length,length,index:edges.length});
        }
        a = b;
    }
    return {edges,bounce};
}

// Solve d + vn*t - gn*t²/2 = 0 for the descending crossing only.
// Rationalize the root on approach (also handles zero gravity).
function crossing(edges,p,g,h) {
    let hit;
    const x1 = p.x+p.vx*h;
    for (const edge of edges) {
        const {a,b,tx,ty,length} = edge;
        if (Math.max(p.x,x1) < a.x-1e-10 || Math.min(p.x,x1) > b.x+1e-10) continue;
        const d = (p.y-a.y)*tx-(p.x-a.x)*ty, vn = p.vy*tx-p.vx*ty, gn = g*tx;
        const gap = Math.abs(d) < 1e-10 ? 0 : d;
        if ((vn <= 0 && gap < 0) || (vn >= 0 && !gn)) continue;
        const disc = vn*vn+2*gn*gap;
        if (disc < 0 || (disc === 0 && gap < 0)) continue;
        const t = vn < 0 ? 2*gap/(Math.sqrt(disc)-vn) : (vn+Math.sqrt(disc))/gn;
        if (t > h+1e-12 || (hit && hit.t <= t)) continue;
        const x = p.x+p.vx*t, y = p.y+t*(p.vy-g*t/2);
        const s = (x-a.x)*tx+(y-a.y)*ty;
        if (s < -1e-10 || s > length+1e-10) continue;
        // A tangent leaving a lip must not reattach at time zero.
        if (!gap && Math.abs(vn) < 1e-9 && ((p.x <= a.x && p.vx < 0) || (p.x >= b.x && p.vx > 0))) continue;
        hit = {edge,t:Math.min(t,h),s:Math.max(0,Math.min(s,length))};
    }
    return hit;
}

export function makeTrack(c) {
    const {mode, side, closed, g, mass, mu, start, speeds} = c;
    check(['contact','rail','drive'].includes(mode), 'Invalid track mode');
    check(side === 1 || side === -1, 'Expected side ±1');
    check(typeof closed === 'boolean', 'Expected boolean closed');
    number(g,0,1000);
    number(mass,1e-6,1e6);
    number(mu,0,10);
    number(start,0,1);
    check(Array.isArray(speeds) && speeds.length > 0 && speeds.length <= 64, 'Expected 1–64 speeds');
    for (const v of speeds) speed(v);
    const law = mode === 'drive' ? expression(c.law,'t') : null;
    if (law) {
        const [s,v] = law(0);
        check(Math.abs(s) <= 1e-10, 'Drive displacement must start at zero');
        speed(v);
    }
    const landing = c.landing === undefined ? null : terrain(c.landing);
    const {at, arcAt, frameAt, length} = geometry(c);
    const origin = arcAt(start);
    const tolerance = 1e-8*Math.max(1,g);
    const clamp = s => Math.max(0,Math.min(s,length));
    const outside = (s,v) => !closed && (s < 0 || s > length || (s === 0 && v < 0) || (s === length && v > 0));

    const restSpeed = 0.02; // m/s, normal rebound or trapped valley motion
    function place(p,edge,s) {
        const {a,b,tx,ty,length} = edge;
        p.x = s === length ? b.x : a.x+tx*s;
        p.y = s === length ? b.y : a.y+ty*s;
    }
    function tangentAcceleration(ty,normal,dir) {
        const gravity = -g*ty, drag = mu*Math.abs(normal);
        return gravity-(dir ? dir*drag : Math.max(-drag,Math.min(drag,gravity)));
    }
    function ground(p,edge,s,v) {
        const {tx,ty,index} = edge;
        const at = tangentAcceleration(ty,g*tx,Math.sign(v));
        place(p,edge,s);
        Object.assign(p,{grounded:true,edge:index,groundS:s,tx,ty,vx:v*tx,vy:v*ty,at,an:0,k:0,N:mass*g*tx});
    }
    // Constant acceleration until a stop (possibly followed by reversal) or a vertex.
    function slide(p,h) {
        const edge = landing.edges[p.edge], {tx,ty,length,index} = edge;
        const v = p.vx*tx+p.vy*ty, dir = Math.sign(v || p.at);
        if (!dir) return 0;
        const stop = v*p.at < 0 ? -v/p.at : Infinity;
        const dt = Math.min(stop,h), ds = dt*(v+dt*p.at/2);
        const limit = dir > 0 ? length : 0, travel = limit-p.groundS;
        if (Math.abs(ds) < Math.abs(travel)) {
            ground(p,edge,p.groundS+ds,stop <= h ? 0 : v+dt*p.at);
            return h-dt;
        }
        const speed = Math.sqrt(Math.max(0,v*v+2*p.at*travel));
        const elapsed = travel ? 2*Math.abs(travel)/(Math.abs(v)+speed) : 0;
        const next = landing.edges[index+dir];
        const turn = next && dir*(tx*next.ty-ty*next.tx);
        if (!speed && dir*ty >= 0) {
            ground(p,edge,limit,0); // stopped exactly at the uphill endpoint
        } else if (next && Math.abs(turn) < 1e-12) {
            ground(p,next,dir > 0 ? 0 : next.length,dir*speed);
        } else if (next && turn > 0 && speed <= restSpeed && dir*ty <= 0 && dir*next.ty >= 0) {
            // Rest on both faces instead of rattling indefinitely in a valley.
            ground(p,edge,limit,0);
            Object.assign(p,{at:0,N:mass*g,tx:1,ty:0});
        } else {
            // Fly off open ends and convex lips; a rising face is hit at t=0.
            place(p,edge,limit);
            p.vx = dir*speed*tx; p.vy = dir*speed*ty;
            p.grounded = false;
        }
        return Math.max(0,h-elapsed);
    }
    function flight(p,h,endTime) {
        if (!p.free) p.release = {x:p.x,y:p.y,t:endTime-h};
        p.free = true;
        if (landing) {
            // Bound work even for degenerate, tightly packed corners.
            for (let budget=128; budget>0; budget--) {
                if (p.grounded) {
                    h = slide(p,h);
                    if (p.grounded) { if (!h) return; continue; }
                }
                const hit = crossing(landing.edges,p,g,h);
                if (!hit) break;
                const {edge,s,t} = hit, {tx,ty} = edge;
                h -= t;
                place(p,edge,s);
                p.vy -= g*t;
                const v = p.vx*tx+p.vy*ty, rebound = landing.bounce*(p.vx*ty-p.vy*tx);
                p.hits++;
                p.impact = {x:p.x,y:p.y,t:endTime-h};
                // Suppress the infinite tail of diminishing normal bounces.
                if (rebound <= restSpeed || budget === 1) ground(p,edge,s,v);
                else { p.vx = v*tx-rebound*ty; p.vy = v*ty+rebound*tx; }
                if (!h && p.grounded) return;
            }
            if (p.grounded) return;
        }
        p.x += h*p.vx;
        p.y += h*(p.vy-g*h/2);
        p.vy -= g*h;
        p.N = 0;
        const v = Math.hypot(p.vx,p.vy);
        if (v) { p.tx = p.vx/v; p.ty = p.vy/v; }
        p.at = -g*p.ty;
        p.an = -g*p.tx;
        p.k = v > 1e-10 ? p.an/(v*v) : 0;
    }
    function state(s,v,dir = Math.sign(v)) {
        const f = frameAt(s);
        const an = number(v*v*f.k);
        // Project gravity (0,-g) onto T and left normal (-ty,tx).
        const normal = side*(an+g*f.tx);
        return {...f,s,v,an,normal,at:tangentAcceleration(f.ty,normal,dir)};
    }
    function publish(p,a) {
        const {normal,v,...frame} = a;
        Object.assign(p,frame,{vx:v*a.tx,vy:v*a.ty,free:false,
            N:number(mass*(mode === 'contact' ? Math.max(0,normal) : normal))});
    }
    function drive(p,t) {
        if (p.stopped) return;
        const [ds,v,acc] = law(t);
        speed(v);
        const s = origin+ds;
        p.stopped = outside(s,v || acc);
        const a = p.stopped ? state(clamp(s),0) : state(s,v);
        a.at = p.stopped ? 0 : acc;
        publish(p,a);
    }
    const detached = a => mode === 'contact' && a.normal < -tolerance;
    function spawn(v = speeds[0]) {
        speed(v);
        const p = landing ? {t:0,grounded:false,hits:0,impact:null} : {t:0};
        if (law) drive(p,0);
        else {
            const a = state(origin,v);
            publish(p,a);
            if (detached(a) || outside(origin,v || a.at)) flight(p,0,0);
        }
        return p;
    }
    // Integrate signed speed and arc length, keeping the friction direction
    // fixed within a sliding interval. Locate events before advancing the rest.
    function advance(p,h,endTime,remaining = 8) {
        check(remaining > 0, 'Too many direction changes; reduce the time step');
        const s = p.s, v = p.vx*p.tx+p.vy*p.ty;
        const dir = Math.sign(v || p.at);
        if (!dir) return;
        function trial(dt) {
            const b = state(s+dt*v/2,v+dt*p.at/2,dir);
            const c = state(s+dt*b.v/2,v+dt*b.at/2,dir);
            const d = state(s+dt*c.v,v+dt*c.at,dir);
            return state(s+dt*(v+2*b.v+2*c.v+d.v)/6,v+dt*(p.at+2*b.at+2*c.at+d.at)/6);
        }
        const event = a => detached(a) || outside(a.s,a.v) || (mu > 0 && dir*a.v < 0);
        let end = trial(h);
        if (!event(end)) { publish(p,end); return; }
        let lo = 0, hi = h;
        for (let i=0; i<32; i++) {
            const mid = (lo+hi)/2, a = trial(mid);
            if (event(a)) { hi = mid; end = a; }
            else lo = mid;
        }
        if (detached(end) || outside(end.s,end.v)) {
            publish(p,end);
            flight(p,h-hi,endTime);
        } else {
            publish(p,state(end.s,0));
            if (h-hi > 1e-12 && p.at) advance(p,h-hi,endTime,remaining-1);
        }
    }
    function step(p,dt = 1/240) {
        number(dt,Number.MIN_VALUE,0.1);
        const t = number(p.t+dt);
        if (law) drive(p,t);
        else {
            const count = Math.ceil(dt*240);
            for (let i=0; i<count; i++) {
                const endTime = p.t+(i+1)*dt/count;
                if (p.free) flight(p,dt/count,endTime);
                else advance(p,dt/count,endTime);
            }
        }
        p.t = t;
        return p;
    }
    return {at,spawn,step};
}
