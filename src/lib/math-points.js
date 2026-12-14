const MAX_POINTS = 64;
const MAX_PER_SCAN = 16;
const MAX_REFINEMENTS = 48;
const finite = Number.isFinite;

function bisect(f, a, b, left) {
    for (let i = 0; i < 56; i++) {
        const x = (a + b) / 2;
        const y = f(x);
        if (!finite(y)) return NaN;
        if (!y || x === a || x === b) return x;
        if ((y < 0) === (left < 0)) a = x;
        else b = x;
    }
    return (a + b) / 2;
}

// Refine a sampled turn, including a tie between two adjacent samples.
function turn(f, a, b, sign) {
    for (let i = 0; i < 88; i++) {
        const l = a + (b - a) / 3, r = b - (b - a) / 3;
        if (l === a || r === b) break;
        const u = sign * f(l), v = sign * f(r);
        if (!finite(u) || !finite(v)) return NaN;
        if (u <= v) b = r;
        if (v <= u) a = l;
    }
    return (a + b) / 2;
}

// A jump or pole need not hit a nonfinite sample. Require the one-sided
// changes to shrink towards the candidate on each original curve.
function continuous(curve, x, d) {
    const y = curve.f(x), near = curve.f(x + d / 128), far = curve.f(x + d);
    return finite(y) && finite(near) && finite(far) &&
        Math.abs(near - y) <= Math.abs(far - y) / 2 + 8 * Number.EPSILON * Math.abs(y);
}

function scan(points, a, b) {
    const { x, y } = a;
    const ids = b ? [a.id, b.id] : [a.id];
    const f = b ? t => a.f(t) - b.f(t) : a.f;
    const values = b ? y.map((v, i) => finite(v) && finite(b.y[i]) ? v - b.y[i] : null) : y;
    const start = points.length;
    let attempts = 0;

    function check(t, step, sign = 0, left = true, right = true) {
        if (!finite(t)) return;
        const v = f(t), height = a.f(t);
        if (!finite(v) || !finite(height)) return;
        const noise = 16 * Number.EPSILON * Math.max(1, Math.abs(height));
        let scale = Infinity;
        for (const d of [-step / 4, step / 4]) {
            if (d < 0 ? !left : !right) continue;
            if (!continuous(a, t, d) || (b && !continuous(b, t, d))) return;
            const change = f(t + d) - v;
            if (!finite(change) || Math.abs(change) <= noise || (sign && sign * change <= 0)) return;
            scale = Math.min(scale, Math.abs(change));
        }
        function add(kind, ordinate) {
            if (points.length >= MAX_POINTS || points.length - start >= MAX_PER_SCAN) return;
            for (let j = start; j < points.length; j++) {
                if (points[j].kind === kind && Math.abs(points[j].x - t) < step * 1e-5) return;
            }
            points.push({ kind, x: t, y: ordinate, ids });
        }
        // A small absolute value alone is not evidence of contact. Compare
        // residual with local variation, especially for near-parallel curves.
        const tolerance = sign ? Math.min(scale * 1e-10, noise) : scale * 1e-10;
        if (Math.abs(v) <= tolerance) add(b ? 'cross' : 'root', b ? height : 0);
        if (sign && !b) add(sign > 0 ? 'min' : 'max', height);
    }

    for (let i = 0; i < x.length; i++) {
        if (points.length >= MAX_POINTS || points.length - start >= MAX_PER_SCAN || attempts >= MAX_REFINEMENTS) break;
        const l = values[i - 1], v = values[i], r = values[i + 1];
        if (!finite(v)) continue;
        const step = i ? x[i] - x[i - 1] : x[1] - x[0];
        if (v === 0 && l !== 0 && r !== 0 && (finite(l) || finite(r))) {
            attempts++;
            check(x[i], step, 0, finite(l), finite(r));
        }
        if (finite(l) && l && v && (l < 0) !== (v < 0)) {
            attempts++;
            check(bisect(f, x[i - 1], x[i], l), step);
        }
        if (!finite(l) || !finite(r) || l === v) continue;
        const sign = l > v ? 1 : -1;
        const end = r === v ? i + 2 : i + 1;
        if (!finite(values[end]) || sign * (values[end] - v) <= 0) continue;
        attempts++;
        check(turn(f, x[i - 1], x[end], sign), step, sign);
    }
}

/** Curves share the increasing x grid from sample(..., false, a, radius, b). */
export function findPoints(curves) {
    const points = [];
    for (const curve of curves) {
        if (points.length >= MAX_POINTS) break;
        scan(points, curve);
    }
    for (let i = 0; i < curves.length; i++) {
        for (let j = i + 1; j < curves.length; j++) {
            if (points.length >= MAX_POINTS) return points;
            scan(points, curves[i], curves[j]);
        }
    }
    return points;
}
