export const dt = 1 / 240;
export const maxBalls = 12;
export const limits = {
    x: [-100, 100], y: [-100, 100], z: [-100, 100],
    vx: [-100, 100], vy: [-100, 100], vz: [-100, 100], mass: [0.01, 100]
};
export const settings = {
    gravity: [-30, 30], G: [0, 10], speed: [0.1, 3], yaw: [-180, 180], pitch: [-90, 90]
};

export function orbit() {
    return { gravity: 0, G: 1, speed: 1, yaw: 30, pitch: 28, balls: [
        {x: -2, y: 0, z: 0, vx: 0, vy: -0.8, vz: -0.6, mass: 8},
        {x: 2, y: 0, z: 0, vx: 0, vy: 0.8, vz: 0.6, mass: 8}
    ] };
}

function numbers(input, bounds) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const result = {};
    for (const [key, [min, max]] of Object.entries(bounds)) {
        if (!Object.hasOwn(input, key)) return null;
        const n = input[key];
        if (!Number.isFinite(n) || n < min || n > max) return null;
        result[key] = n;
    }
    return result;
}

// Construct a fresh, whitelisted configuration before touching any live state.
export function readSpace(value) {
    try {
        const result = numbers(value, settings);
        if (!result || !Object.hasOwn(value, 'balls')) return null;
        const balls = value.balls;
        if (!Array.isArray(balls) || !balls.length || balls.length > maxBalls) return null;
        result.balls = [];
        const count = balls.length;
        for (let i = 0; i < count; i++) {
            const ball = numbers(balls[i], limits);
            if (!ball) return null;
            result.balls.push(ball);
        }
        return result;
    } catch { return null; }
}

// Velocity Verlet in kick–drift–kick form. Symmetric impulses conserve total
// momentum in isolation. Plummer softening (0.2 m) bounds close encounters.
function kick(balls, {gravity, G}) {
    for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        a.vz -= gravity * dt / 2;
        if (!G) continue;
        for (let j = i + 1; j < balls.length; j++) {
            const b = balls[j];
            const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
            const f = G * dt / 2 / (x*x + y*y + z*z + 0.04) ** 1.5;
            const p = f * b.mass, q = f * a.mass;
            a.vx += p*x; a.vy += p*y; a.vz += p*z;
            b.vx -= q*x; b.vy -= q*y; b.vz -= q*z;
        }
    }
}

export function step(balls, config) {
    kick(balls, config);
    for (const b of balls) {
        b.x += dt*b.vx; b.y += dt*b.vy; b.z += dt*b.vz;
    }
    kick(balls, config);
}

// Orthographic camera: right, up, depth toward viewer.
export function camera({yaw, pitch}) {
    const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a), u = Math.cos(b), v = Math.sin(b);
    return ({x, y, z}) => {
        const d = x*s + y*c;
        return [x*c - y*s, z*u + d*v, z*v - d*u];
    };
}
