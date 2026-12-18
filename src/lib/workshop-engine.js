import { parse } from 'mathjs/number';

const width = 12, height = 8, radius = 0.35;
function check(ok, field) {
    if (!ok) throw new Error(`无效的${field}`);
}
function fields(obj, keys) {
    check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
        Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k)), '字段');
}
function range(n, min, max, field, integer = false) {
    check(Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n)), field);
    return n;
}

export function validate(level, subject) {
    fields(level, ['v', 'subject', 'name', 'objects', 'gravity', 'attempts', 'goal', 'rules']);
    const { v, name, gravity, attempts, goal } = level;
    check(v === 1 && ['math', 'physics'].includes(subject) && subject === level.subject, '版本或学科');
    check(typeof name === 'string' && name.trim() && [...name].length <= 60, '关卡名称');
    range(gravity, 1, 20, '重力');
    range(attempts, 1, 20, '次数', true);
    range(goal, 1, 999, '目标分数', true);
    check(Array.isArray(level.objects) && level.objects.length >= 1 && level.objects.length <= 24, '物件数量');
    const objects = Array.from(level.objects, obj => {
        fields(obj, ['x', 'y', 'kind']);
        const { x, y, kind } = obj;
        check(['target', 'trap'].includes(kind), '物件类型');
        return { x: range(x, 1, 11, '横坐标'), y: range(y, 1, 7, '纵坐标'), kind };
    });
    check(Array.isArray(level.rules) && level.rules.length >= 1 && level.rules.length <= 12, '规则数量');
    const rules = Array.from(level.rules, rule => {
        fields(rule, ['event', 'action', 'value']);
        const { event, action, value } = rule;
        check(['target', 'trap', 'miss', 'shot'].includes(event), '事件');
        check(['score', 'lives', 'win', 'lose'].includes(action), '动作');
        return { event, action, value: range(value, -100, 100, '规则数值', true) };
    });
    return { v, subject, name: name.trim(), objects, gravity, attempts, goal, rules };
}

// As in math-lab, interpret the AST ourselves, with only the workshop subset.
const operators = new Map([
    ['add', (a,b) => a+b], ['subtract', (a,b) => a-b], ['multiply', (a,b) => a*b],
    ['divide', (a,b) => a/b], ['pow', Math.pow], ['unaryMinus', a => -a], ['unaryPlus', a => a]
]);
const functions = new Map(['sin', 'cos', 'sqrt', 'abs'].map(name => [name, Math[name]]));
function expression(input) {
    check(typeof input === 'string' && input.length <= 160 && /^[0-9a-z.()+*/^ \t-]+$/.test(input), '表达式');
    function visit(node, depth) {
        check(depth <= 20, '表达式深度');
        if (node.isConstantNode && Number.isFinite(node.value)) return () => node.value;
        if (node.isSymbolNode && node.name === 'x') return x => x;
        if (node.isSymbolNode && node.name === 'pi') return () => Math.PI;
        if (node.isParenthesisNode) return visit(node.content, depth + 1);
        const op = node.isOperatorNode ? operators.get(node.fn) :
            node.isFunctionNode && node.fn.isSymbolNode && functions.get(node.name);
        check(op && op.length === node.args.length, '表达式');
        const [a, b] = node.args.map(arg => visit(arg, depth + 1));
        return b ? x => op(a(x), b(x)) : x => op(a(x));
    }
    return visit(parse(input), 1);
}

function graph({ objects }, input) {
    const f = expression(input), hits = [];
    objects.forEach(({ x, y }, i) => {
        if (Math.abs(f(x) - y) <= radius + 1e-12) hits.push(i);
    });
    const points = Array.from({ length: 601 }, (_, i) => {
        const x = i / 50, y = f(x);
        return y >= 0 && y <= height ? [x, y] : null;
    });
    return { points, hits };
}

function projectile({ gravity: g, objects }, input) {
    fields(input, ['speed', 'angle']);
    const speed = range(input.speed, 1, 30, '速度');
    const angle = range(input.angle, 1, 89, '角度') * Math.PI / 180;
    const vx = speed * Math.cos(angle), vy = speed * Math.sin(angle);
    const disc = vy * vy - 2 * g * height;
    const ceiling = disc > 0 ? 2 * height / (vy + Math.sqrt(disc)) : Infinity;
    const end = Math.min(width / vx, 2 * vy / g, ceiling);
    const altitude = t => t * (vy - g * t / 2);
    const points = Array.from({ length: 241 }, (_, i) => {
        const t = end * (i / 240);
        return [Math.min(width, vx * t), Math.max(0, Math.min(height, altitude(t)))];
    });
    // Check the continuous trajectory, not the polyline. The derivative of
    // squared distance is cubic; split at its extrema before finding minima.
    const hits = [];
    objects.forEach(({ x, y }, index) => {
        const slope = t => (vx*t - x)*vx + (altitude(t) - y)*(vy - g*t);
        const inside = t => Math.hypot(vx*t - x, altitude(t) - y) <= radius + 1e-12;
        const delta = (vy*vy - 2*vx*vx - 2*g*y) / 3;
        const cuts = [0, end];
        if (delta > 0) {
            for (const t of [(vy - Math.sqrt(delta))/g, (vy + Math.sqrt(delta))/g]) {
                if (t > 0 && t < end) cuts.splice(-1, 0, t);
            }
        }
        if (cuts.some((right, i) => {
            if (inside(right)) return true;
            let left = cuts[i - 1];
            if (!i || slope(left) >= 0 || slope(right) <= 0) return false;
            for (let j = 0; j < 48; j++) {
                const mid = (left + right) / 2;
                if (slope(mid) < 0) left = mid;
                else right = mid;
            }
            return inside(left);
        })) hits.push(index);
    });
    return { points, hits };
}

export function shoot(level, input) {
    const clean = validate(level, level?.subject);
    return clean.subject === 'math' ? graph(clean, input) : projectile(clean, input);
}

export function turn(level, { score, lives }, hits) {
    const { objects, rules, goal } = validate(level, level?.subject);
    check(Number.isSafeInteger(score), '分数');
    range(lives, 1, 20, '生命', true);
    check(Array.isArray(hits) && hits.length <= objects.length && new Set(hits).size === hits.length, '命中列表');
    let win = false, lose = false;
    lives--;
    function fire(event) {
        for (const rule of rules) {
            if (rule.event !== event) continue;
            if (rule.action === 'score') score += rule.value;
            if (rule.action === 'lives') lives += rule.value;
            if (rule.action === 'win') win = true;
            if (rule.action === 'lose') lose = true;
        }
    }
    fire('shot');
    for (const i of hits) fire(objects[range(i, 0, objects.length - 1, '命中下标', true)].kind);
    if (!hits.length) fire('miss');
    lives = Math.max(0, Math.min(20, lives));
    const outcome = lose ? 'lose' : win || score >= goal ? 'win' : lives === 0 ? 'lose' : 'playing';
    return { score, lives, outcome };
}
