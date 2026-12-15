// Equal point masses, massless rods, default total length 2 m. Absolute angles from downward vertical.
export const dt = 1/480;
export function pendulum(n, degrees, total=2, gravity=9.81) {
    if (!Number.isInteger(n) || n<1 || n>6 || !Number.isFinite(degrees)) throw RangeError('Invalid pendulum');
    if (!(total>0 && gravity>=0 && Number.isFinite(total+gravity))) throw RangeError('Invalid environment');
    const length=total/n;
    const state=new Float64Array(2*n);
    state.fill(degrees*Math.PI/180,0,n);
    const matrix=Array.from({length:n},()=>new Float64Array(n+1));
    const tmp=state.slice(), stages=Array.from({length:4},()=>state.slice());

    // Euler–Lagrange equations M(q) q'' = b(q,q'). M is positive definite.
    function derivative(q,out) {
        for(let i=0;i<n;i++) {
            out[i]=q[n+i];
            const row=matrix[i];
            row[n]=-(n-i)*gravity/length*Math.sin(q[i]);
            for(let j=0;j<n;j++) {
                const mass=n-Math.max(i,j), delta=q[i]-q[j];
                row[j]=mass*Math.cos(delta);
                row[n]-=mass*Math.sin(delta)*q[n+j]**2;
            }
        }
        for(let i=0;i<n;i++) for(let j=i+1;j<n;j++) {
            const factor=matrix[j][i]/matrix[i][i];
            for(let k=i+1;k<=n;k++) matrix[j][k]-=factor*matrix[i][k];
        }
        for(let i=n-1;i>=0;i--) {
            let rhs=matrix[i][n];
            for(let j=i+1;j<n;j++) rhs-=matrix[i][j]*out[n+j];
            out[n+i]=rhs/matrix[i][i];
        }
    }
    function step() {
        derivative(state,stages[0]);
        for(let k=1;k<4;k++) {
            for(let i=0;i<2*n;i++) tmp[i]=state[i]+dt*(k===3?1:.5)*stages[k-1][i];
            derivative(tmp,stages[k]);
        }
        const [a,b,c,d]=stages;
        for(let i=0;i<2*n;i++) state[i]+=dt/6*(a[i]+2*b[i]+2*c[i]+d[i]);
    }
    function points() {
        let x=0,y=0;
        return Array.from({length:n},(_,i)=>[x+=length*Math.sin(state[i]),y+=length*Math.cos(state[i])]);
    }
    return {state,step,points};
}
