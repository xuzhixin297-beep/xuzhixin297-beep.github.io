// Closed grammar. References read earlier Map entries, never host object properties.
export const dt = 1 / 120;
export const maxSource = 4096;
const identifier = /^[a-zA-Zθπ][a-zA-Z0-9_θπ]{0,23}$/;
const reserved = new Set(['t','pi','π','point','vec','slider','dot','sin','cos','sqrt','abs','constructor','prototype']);
const token = /\s+|\d+(?:\.\d*)?|\.\d+|[a-zA-Zθπ][a-zA-Z0-9_θπ]*|[().,=+*/^\-]/gy;
const keys = ['x','y'];
const english = en => en;

function fail(en, zh) { throw new Error(`${en} / ${zh}`); }
function scalar(n) {
    if (!Number.isFinite(n) || Math.abs(n) > 1e6) fail('Expected number within ±10⁶','需为 ±10⁶ 内的数');
    return n;
}
function pair(p) {
    if (!p || typeof p !== 'object') fail('Expected (x,y), point or vector','需为坐标对、点或向量');
    return p;
}
function point(p) {
    if (p?.kind !== 'point') fail('Expected a point','需为点');
    return p;
}
function parse(line) {
    const tokens = [];
    for (let i = 0; i < line.length;) {
        token.lastIndex = i;
        const part = token.exec(line)?.[0];
        if (!part || tokens.length >= 128) fail('Invalid symbol or over 128 tokens','符号非法或超过 128 个词元');
        if (part.trim()) tokens.push(part);
        i = token.lastIndex;
    }
    let pos = 0;
    const peek = () => tokens[pos];
    function take(value) {
        if (peek() !== value) return false;
        pos++;
        return true;
    }
    function need(value) { if (!take(value)) fail(`Expected ${value}`,`缺少 ${value}`); }
    function name() {
        const id = tokens[pos++];
        if (!id || !identifier.test(id)) fail('Invalid name','名称不合法');
        return id;
    }
    const id = name(), prop = take('.') ? name() : null;
    if (reserved.has(id) || (prop && !['mass','force'].includes(prop))) fail('Invalid assignment','赋值目标无效');
    need('=');
    function args(count) {
        need('(');
        const list = [expr()];
        while (list.length < count) { need(','); list.push(expr()); }
        need(')');
        return list;
    }
    function atom() {
        if (take('-')) { const rhs = expr(3); return env => -scalar(rhs(env)); }
        if (take('(')) {
            const x = expr(), y = take(',') ? expr() : null;
            need(')');
            return y ? env => ({kind:'pair', x:scalar(x(env)), y:scalar(y(env))}) : x;
        }
        if (/^[.\d]/.test(peek())) {
            const n = scalar(Number(tokens[pos++]));
            return () => n;
        }
        const key = name();
        if (key === 'dot') {
            const [a,b] = args(2);
            return env => {
                const u = pair(a(env)), v = pair(b(env));
                return scalar(u.x*v.x + u.y*v.y);
            };
        }
        if (['sin','cos','sqrt','abs'].includes(key)) {
            const degrees = tokens[pos+1] === 'θ' && tokens[pos+2] === ')' && ['sin','cos'].includes(key);
            const [arg] = args(1);
            return env => scalar(Math[key](scalar(arg(env)) * (degrees ? Math.PI/180 : 1)));
        }
        const axis = take('.') ? name() : null;
        if (axis && !keys.includes(axis)) fail('Use .x or .y','分量仅限 .x 或 .y');
        return env => {
            if (!env.has(key)) fail(`Define ${key} first`,`请先定义 ${key}`);
            const value = env.get(key);
            return axis ? pair(value)[axis] : value;
        };
    }
    function expr(min = 1) {
        let left = atom();
        while (true) {
            const implicit = /^[a-zA-Zθπ(]/.test(peek() ?? '') && /^\d|^\./.test(tokens[pos-1]);
            const op = implicit ? '*' : peek();
            const rank = {'+':1,'-':1,'*':2,'/':2,'^':3}[op];
            if (!(rank >= min)) return left;
            if (!implicit) pos++;
            const lhs = left, rhs = expr(rank + (op === '^' ? 0 : 1));
            left = env => {
                const a = scalar(lhs(env)), b = scalar(rhs(env));
                return scalar(op === '+' ? a+b : op === '-' ? a-b : op === '*' ? a*b : op === '/' ? a/b : a**b);
            };
        }
    }
    const kind = ['slider','point','vec'].includes(peek()) ? tokens[pos++] : 'value';
    const parts = kind === 'value' ? [expr()] : args(kind === 'slider' ? 3 : 2);
    if (pos !== tokens.length || (prop && kind !== 'value')) fail('Unexpected expression','表达式格式有误');
    return {id, prop, kind, parts};
}

export function compileProgram(source, sliders = {}, translate = english) {
    if (typeof source !== 'string' || source.length > maxSource || !sliders || Object.prototype.toString.call(sliders) !== '[object Object]')
        throw new Error(translate('Invalid program or over 4096 characters','程序无效或超过 4096 字符'));
    function at(line, fn) {
        try { return fn(); } catch (err) {
            const [en,zh] = err.message.split(' / ');
            throw new Error(translate(`Line ${line}: ${en}`,`第 ${line} 行：${zh ?? en}`));
        }
    }
    const rows = [], names = new Set(), controls = new Map();
    source.split(/\r?\n/).forEach((text,i) => {
        const code = text.split('#')[0].trim();
        if (!code) return;
        at(i+1, () => {
            if (rows.length >= 64) fail('Maximum 64 statements','最多 64 条语句');
            const row = parse(code), key = `${row.id}.${row.prop}`;
            if (names.has(key)) fail('Duplicate assignment','重复赋值');
            names.add(key);
            if (row.kind === 'slider') {
                const [min,max,start] = row.parts.map(fn => scalar(fn(new Map())));
                const value = Object.hasOwn(sliders,row.id) ? scalar(sliders[row.id]) : start;
                if (max-min < .001 || start < min || start > max || value < min || value > max)
                    fail('Check slider limits and value','检查滑块的范围与初值');
                controls.set(row.id,{min,max,value});
            }
            rows.push({...row,line:i+1});
        });
    });
    if (!rows.length || Object.keys(sliders).some(k => !controls.has(k))) throw new Error(translate('Enter a program with matching sliders','请输入程序并检查滑块名称'));

    function sample(t, motion) {
        const env = new Map([['t',t],['π',Math.PI],['pi',Math.PI]]), values = new Map();
        for (const {line,id,prop,kind,parts} of rows) at(line, () => {
            if (kind === 'slider') { env.set(id,controls.get(id).value); return; }
            const a = parts[0](env), b = parts[1]?.(env);
            if (prop) {
                const p = point(env.get(id));
                if (prop === 'mass') {
                    if (scalar(a) < .001) fail('Mass must be ≥ 0.001','质量不得小于 0.001');
                    p.mass = a;
                } else {
                    const {x,y} = pair(a);
                    p.force = {x,y};
                }
                return;
            }
            let value;
            if (kind === 'point') value = {kind, x:scalar(a), y:scalar(b), vx:0, vy:0, mass:1, ...motion.get(id)};
            else if (kind === 'vec') {
                const start = point(a), end = pair(b);
                value = {kind,start,x:scalar(end.x-start.x),y:scalar(end.y-start.y)};
            } else value = scalar(a);
            env.set(id,value);
            values.set(id,value);
        });
        return values;
    }
    let ticks = 0, values = sample(0,new Map());
    return {
        controls,
        get values() { return values; },
        get time() { return ticks * dt; },
        snapshot() { return {balls:[],source,sliders:Object.fromEntries(Array.from(controls,([id,c])=>[id,c.value]))}; },
        step() {
            const motion = new Map();
            for (const [id,p] of values) if (p.force) {
                const next = {};
                for (const axis of keys) at(id, () => {
                    const dv = p.force[axis] / p.mass * dt;
                    next[axis] = scalar(p[axis] + (p['v'+axis] + dv/2)*dt);
                    next['v'+axis] = scalar(p['v'+axis] + dv);
                });
                motion.set(id,next);
            }
            values = sample((ticks+1)*dt,motion);
            ticks++;
        }
    };
}
