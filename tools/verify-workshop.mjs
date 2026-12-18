import assert from 'node:assert/strict';
import { validate, shoot, turn } from '../src/lib/workshop-engine.js';

const target = { x: 5, y: 2.5, kind: 'target' };
const rule = (event, action, value = 0) => ({ event, action, value });
const math = {
    v: 1, subject: 'math', name: '测试', gravity: 10, attempts: 2, goal: 10,
    objects: [target, { ...target, x: 6, y: 3 }, { ...target, y: 4, kind: 'trap' }],
    rules: [rule('shot', 'score', 1), rule('target', 'score', 2), rule('miss', 'score', -3), rule('trap', 'lose')]
};
const physics = { ...math, subject: 'physics' };
const copy = validate(math, 'math');
assert.deepEqual(copy, math);
assert.notEqual(copy.objects[0], target);
assert.notEqual(copy.rules[0], math.rules[0]);
assert.throws(() => validate(physics, 'math'));
assert.doesNotThrow(() => validate({ ...physics, name: '星'.repeat(60), attempts: 20, gravity: 20, goal: 999,
    objects: Array(24).fill({ x: 11, y: 7, kind: 'trap' }), rules: Array(12).fill(rule('trap', 'score', -100)) }, 'physics'));
for (const patch of [
    { v: 2 }, { name: '  ' }, { name: '星'.repeat(61) }, { extra: 0 }, { gravity: 0 }, { gravity: Infinity },
    { attempts: 1.1 }, { attempts: 21 }, { goal: 0 }, { goal: 1000 }, { goal: '10' }, { objects: [] },
    { objects: Array(25).fill(target) }, { objects: Array(1) }, { rules: [] }, { rules: Array(13).fill(math.rules[0]) },
    ...[{ x: NaN }, { x: 0 }, { y: 8 }, { kind: 'bonus' }, { html: '' }].map(p => ({ objects: [{ ...target, ...p }] })),
    ...[rule('any', 'win'), rule('shot', 'eval'), rule('miss', 'score', 101), rule('target', 'score', 0.5)].map(r => ({ rules: [r] }))
]) assert.throws(() => validate({ ...math, ...patch }, 'math'));

const line = shoot(math, 'x/2');
assert.deepEqual(line.hits, [0, 1]);
assert.deepEqual(line.points.at(-1), [12, 6]);
assert.deepEqual(shoot(math, 'sqrt(x^2)/2 + sin(pi) - abs(cos(0)) + 1').hits, [0, 1]);
assert.deepEqual(shoot(math, '2.85').hits, [0, 1]);
assert.deepEqual(shoot(math, '2.85001').hits, [1]);
assert.equal(shoot(math, '1/(x-5)').points[250], null);
for (const expr of ['', null, 2, 'x=', 'x=2', 'x;2', 'x#comment', 'tan(x)', 'sin()', 'sin(x,x)', 'x.a', 'a',
    'constructor(1)', 'import(1)', '[x]', 'x!', '1'.repeat(161), '('.repeat(25)+'x'+')'.repeat(25)]) {
    assert.throws(() => shoot(math, expr), String(expr));
}

const launch = { speed: 10, angle: 45 };
const arc = shoot(physics, launch);
assert.deepEqual(arc.hits, [0]);
assert.deepEqual(arc.points[0], [0, 0]);
assert.ok(Math.hypot(arc.points.at(-1)[0]-10, arc.points.at(-1)[1]) < 1e-10);
assert.deepEqual(shoot({ ...physics, objects: [{ ...target, y: 2.85 }, { ...target, y: 2.85001 }] }, launch).hits, [0]);
assert.equal(shoot(physics, { speed: 30, angle: 89 }).points.at(-1)[1], 8);
assert.equal(shoot(physics, { speed: 30, angle: 20 }).points.at(-1)[0], 12);
assert.deepEqual(shoot(physics, { speed: 1, angle: 1 }).hits, []);
for (const patch of [{ speed: '10' }, { speed: 0 }, { speed: 31 }, { speed: NaN }, { angle: 0 }, { angle: 90 }, { angle: Infinity }]) {
    assert.throws(() => shoot(physics, { ...launch, ...patch }));
}

const start = { score: 0, lives: 2 };
const next = turn(math, start, line.hits);
assert.deepEqual(next, { score: 5, lives: 1, outcome: 'playing' });
assert.deepEqual(turn(math, next, line.hits), { score: 10, lives: 0, outcome: 'win' });
assert.deepEqual(turn(math, start, []), { score: -2, lives: 1, outcome: 'playing' });
assert.equal(turn(math, next, []).outcome, 'lose');
assert.deepEqual(turn(math, start, [2]), { score: 1, lives: 1, outcome: 'lose' });
const special = { ...physics, rules: [...math.rules, rule('target', 'win'), rule('shot', 'lives', 100)] };
assert.deepEqual(turn(special, start, arc.hits), { score: 3, lives: 20, outcome: 'win' });
assert.equal(turn(special, { ...start, score: 9 }, [0, 2]).outcome, 'lose');
for (const hits of [[0, 0], [-1], [3], ['0']]) assert.throws(() => turn(math, start, hits));
console.log('workshop: validation, math, physics and turns passed');
