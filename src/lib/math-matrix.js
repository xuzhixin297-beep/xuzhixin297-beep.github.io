// Use the decimal values shown in the six inputs. Exact fractions keep a
// dependent row distinct from a very small but nonzero pivot.
function fraction(n, d = 1n) {
    let a = n < 0n ? -n : n, b = d < 0n ? -d : d;
    while (b) [a,b] = [b,a%b];
    const gcd = d < 0n ? -a : a;
    return {n:n/gcd, d:d/gcd};
}
function decimal(value) {
    const [digits, exponent = 0] = String(value).split('e');
    const power = Number(exponent) - (digits.split('.')[1]?.length ?? 0);
    const n = BigInt(digits.replace('.',''));
    return power >= 0 ? fraction(n*10n**BigInt(power)) : fraction(n,10n**BigInt(-power));
}
const divide = (x,y) => fraction(x.n*y.d,x.d*y.n);
const multiply = (x,y) => fraction(x.n*y.n,x.d*y.d);
const subtract = (x,y) => fraction(x.n*y.d-y.n*x.d,x.d*y.d);
const text = ({n,d}) => d===1n ? String(n) : `${n}/${d}`;

// Gauss–Jordan on [A | v]. Each snapshot follows one elementary operation.
export function eliminate({a,b,c,d,vx,vy}) {
    const rows = [[a,b,vx],[c,d,vy]].map(row => row.map(decimal));
    const steps = [];
    const record = operation => steps.push({operation, rows:rows.map(row => row.map(text))});
    record('[A | v]');
    let rank = 0;
    for (let col=0; col<2; col++) {
        if (!rows[rank][col].n) {
            if (rank || !rows[1][col].n) continue;
            rows.reverse();
            record('R₁ ↔ R₂');
        }
        const pivot = rows[rank][col];
        const other = 1-rank;
        const [p,q] = rank ? ['R₂','R₁'] : ['R₁','R₂'];
        if (pivot.n !== pivot.d) {
            rows[rank] = rows[rank].map(x => divide(x,pivot));
            record(`${p} ← ${p} ÷ (${text(pivot)})`);
        }
        const factor = rows[other][col];
        if (factor.n) {
            rows[other] = rows[other].map((x,i) => subtract(x,multiply(factor,rows[rank][i])));
            record(`${q} ← ${q} − (${text(factor)})${p}`);
        }
        rank++;
    }
    const contradiction = rows.find(([x,y,r]) => !x.n && !y.n && r.n);
    if (contradiction) return {steps,kind:'none',result:`0 = ${text(contradiction[2])}`};
    const [[x,y,r],[,,s]] = rows;
    if (rank===2) return {steps,kind:'unique',result:`x = (${text(r)}, ${text(s)})`};
    const family = !rank ? '(s, t)' : !x.n ? `(t, ${text(r)})` :
        `(${text(r)}${y.n ? ` − (${text(y)})t` : ''}, t)`;
    return {steps,kind:'infinite',result:`x = ${family}, ${rank ? 't' : 's, t'} ∈ ℝ`};
}
