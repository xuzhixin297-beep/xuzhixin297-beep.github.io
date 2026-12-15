import assert from 'node:assert/strict';
import { symbolic } from '../src/lib/math-cas.js';
import { resolveRows } from '../src/lib/math-symbols.js';
import { formula } from '../src/lib/math-lab.js';

const resolve=(...list)=>resolveRows(list.map(text=>({kind:'function',text})));
for (const [expr,answer] of [
    ['solve(x³=1,x)','x = 1'], ['factor(x³-1)','(x-1)*(x^2+x+1)'],
    ['solve([x+y=3,x-y=1],[x,y])','x = 2, y = 1'],
    ['solve([x/2+y=1,x-y=1],[x,y])','x = 4/3, y = 1/3'],
    ['solve([x=y,2x=2y],[x,y])','infinite'],
    ['solve([2=1,y=2],[x,y])','none'],
    ['solve([x=y,x=y+1],[x,y])','none'],
    ['simplify(sin(x)²+cos(x)²)','1'],['limit(sin(3x)/x,x,0)','3'],
    ['limit((1-cos(x))/x²,x,0)','1/2'],['limit((x²-1)/(x-1),x,1)','2'],
    ['integrate(x²,x)','1/3*x^3 + C'],['integrate(cos(x),x)','sin(x) + C'],
    ['expand((x+1)³)','x^3+3*x^2+3*x+1'],['factor(x²-1)','(x+1)*(x-1)']
]) assert.equal(resolve(expr)[0].answer,answer,expr);
const rows=resolve('k=1/3','f(x)=k*x²-2','solve(f(x)=0,x)','g(x)=diff(f(x),x)','g(x)+1','simplify(k+k)');
assert.equal(rows[2].answer,'x = -sqrt(6), sqrt(6)');
assert.equal(rows[3].answer,'2/3*x');
assert.equal(rows[4].relation.explicit(3),3);
assert.equal(rows[5].answer,'2/3');
for (const expr of ['sin(x)+x^3','exp(x)*cos(x)','sin(x^2)','ln(x)/x','sqrt(x)','tan(2*x)','(x+sin(x))^2']) {
    const f=formula(expr,false),d=formula(symbolic(`diff(${expr},x)`),false);
    for (const x of [.2,.4,1.2]) assert.ok(Math.abs(d(x)-(f(x+1e-6)-f(x-1e-6))/2e-6)<1e-6,expr);
}
for(const input of ['solve(x³=2,x)','solve((x-1)*(x³-2),x)','solve([x*y=1,x=y],[x,y])','solve([x/y=1,y=2],[x,y])','limit(1/x,x,0)','diff(abs(x),x)','diff(y=x,x)','integrate(1/x,x)','simplify(sin(x)²+cos(2x)²)','solve(2 3=x,x)']) assert.ok(resolve(input)[0].error,input);
console.log('Symbolic rows, exact references, linear systems, derivatives, limits & rejected inputs passed');
