import assert from 'node:assert/strict';
import { formula } from '../src/lib/math-lab.js';
import { polynomial, polynomialLimit } from '../src/lib/math-polynomial.js';

assert.equal(polynomialLimit('(x^2-1)/(x-1)',1),'2');
assert.equal(polynomialLimit('((x+2)^2/(3*(x+2)^2))','-2'),'1/3');
assert.equal(polynomialLimit('x^3/x^2',0),'0');
assert.equal(polynomialLimit('x/3+2',2),'8/3');
for (const input of ['1/x','x/x^2','x/(x-x)','sin(x)/x']) {
    assert.throws(()=>polynomialLimit(input,0),/^Error: unsupported$/);
}

const cases = [
    ['solve','x^2=2','x = -sqrt(2), sqrt(2)'],
    ['solve','2*x^2+3*x=1','x = (-3-sqrt(17))/4, (-3+sqrt(17))/4'],
    ['solve','x^2/2=1/3','x = -sqrt(6)/3, sqrt(6)/3'],
    ['solve','-2x^2+3x-1=0','x = 1/2, 1'],
    ['solve','(x+2)^2','x = -2'],
    ['solve','3x+1=x/2','x = -2/5'],
    ['solve','(x+2)^2=x^2','x = -1'],
    ['solve','x^2+1=0','none'], ['solve','2=3','none'], ['solve','x=x','all'],
    ['solve','0.1+0.2=0.3','all'], ['solve','9007199254740993=9007199254740992','none'],
    ['factor','x^2-5x+6','(x-2)*(x-3)'], ['factor','-x^2','-x^2'],
    ['factor','2x^2+4x+2','2*(x+1)^2'], ['factor','x^2+1','x^2+1'],
    ['expand','(x+1)^3','x^3+3*x^2+3*x+1'], ['expand','(x+1)(x-1)','x^2-1'],
    ['simplify','0.1x+0.2x-3x/10','0'], ['simplify','(x^2+1)/(-3)','-1/3*x^2-1/3'],
    ['simplify','0.10000000000000001-0.1','1/100000000000000000'],
    ['diff','(x-1)^3/3','x^2-2*x+1'], ['diff','5','0'],
    ['integrate','x^2-3x+2','1/3*x^3-3/2*x^2+2*x'], ['integrate','0','0']
];
for (const [op,input,expected] of cases) {
    const result = polynomial(op,input);
    assert.equal(result,expected,`${op} ${input}`);
    if (op !== 'solve') formula(result,false);
}
const rejects = ['','a','y=x','x=1=2','x=','x# comment','x<3','sqrt(2)','sin(x)','pi','x/0','0/x','x/(x-1)','x^-1','x^(1/2)','x^x','x^21','(x^20)^2','((10^20)^20)^20','('.repeat(35)+'x'+')'.repeat(35),'1'.repeat(161),'x;foo()','x%','x!','[x]','{x>0:x}'];
for (const input of rejects) assert.throws(()=>polynomial('solve',input),/^Error: unsupported$/,input);
for (const [op,input] of [['solve','x^3'],['factor','x^3'],['diff','x=2'],['other','x'],['expand','(x+1)^20']]) {
    assert.throws(()=>polynomial(op,input),/^Error: unsupported$/);
}
let checked = 0;
for (let a=-3; a<=3; a++) for (let b=-4; b<=4; b++) for (let c=-3; c<=3; c++) {
    const input = `${a}*x^2+(${b})*x+(${c})`;
    const factor = formula(polynomial('factor',input),false);
    for (const x of [-2,-0.5,0,1,3]) assert.ok(Math.abs(factor(x)-(a*x*x+b*x+c)) < 1e-10,input);
    assert.equal(polynomial('diff',polynomial('integrate',input)),polynomial('simplify',input));
    checked++;
}
console.log(`Polynomial: ${cases.length} exact results, ${rejects.length+5} rejections, ${checked} factor and calculus round trips passed.`);
