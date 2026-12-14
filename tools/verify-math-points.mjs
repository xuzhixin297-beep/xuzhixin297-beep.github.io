import assert from 'node:assert/strict';
import { formula, sample } from '../src/lib/math-lab.js';
import { findPoints } from '../src/lib/math-points.js';

function curve(source, id = 1) {
    const evaluate = formula(source, false);
    return { id, f: x => evaluate(x, 0, 1), ...sample(source, false, 1, 5) };
}
function ofKind(points, kind) {
    return points.filter(p => p.kind === kind).sort((a, b) => a.x - b.x);
}
function expect(points, kind, xs) {
    const found = ofKind(points, kind);
    assert.equal(found.length, xs.length, JSON.stringify(found));
    found.forEach((p, i) => assert.ok(Math.abs(p.x - xs[i]) < 1e-7, JSON.stringify(p)));
}

assert.deepEqual(findPoints([]), []);
const sine = findPoints([curve('sin(x)')]);
expect(sine, 'root', [-Math.PI, 0, Math.PI]);
expect(sine, 'min', [-Math.PI / 2, 3 * Math.PI / 2]);
expect(sine, 'max', [-3 * Math.PI / 2, Math.PI / 2]);
expect(findPoints([curve('tan(x)')]), 'root', [-Math.PI, 0, Math.PI]);
expect(findPoints([curve('sqrt(x)')]), 'root', [0]);
expect(findPoints([curve('x^2-25')]), 'root', [-5, 5]);
for (const center of [0, 0.123, 0.125]) {
    const p = findPoints([curve(`(x-${center})^2`)]);
    expect(p, 'root', [center]);
    expect(p, 'min', [center]);
    assert.equal(p.length, 2);
}
const points = findPoints([curve('x^2', 8), curve('1', 3), curve('2*x-1', 5)]);
const crosses = ofKind(points, 'cross');
assert.deepEqual(crosses.map(p => p.ids), [[8, 3], [8, 3], [8, 5], [3, 5]]);
assert.ok(crosses.every(p => Math.abs(p.y - 1) < 1e-7));
expect(points, 'cross', [-1, 1, 1, 1]);
expect(findPoints([curve('x+(x-0.123)^2'), curve('x', 2)]), 'cross', [0.123]);
for (const source of ['0', 'floor(x)', '1/(x-0.123)', '1/(x-0.123)^2', 'floor(x)+0.5']) {
    assert.deepEqual(findPoints([curve(source)]), [], source);
}
for (const source of ['x', 'x+1e-10', 'x+(x-0.123)^2+1e-12', 'x+1/(x-0.123)']) {
    expect(findPoints([curve(source), curve('x', 2)]), 'cross', []);
}
expect(findPoints([curve('(x-0.123)^2+1e-12')]), 'root', []);
expect(findPoints([curve('abs(x-0.123)+1e-13')]), 'root', []);
assert.deepEqual(findPoints([curve('(x+1)-1-x')]), []);
expect(findPoints([curve('sin(x)^2+cos(x)^2'), curve('1', 2)]), 'cross', []);
const gap = curve('x-0.003');
gap.y[501] = null;
assert.deepEqual(findPoints([gap]), []);
const dense = Array.from({ length: 6 }, (_, i) => curve(`sin(${100+i}*x)`, i + 1));
assert.equal(findPoints(dense).length, 64);
console.log('Math points: roots, extrema, pair IDs, tangencies, gaps, poles, near misses and limits passed');
