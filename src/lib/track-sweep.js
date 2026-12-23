import {makeTrack} from './physics-tracks.js';

export const limits = {speed:[-1e4,1e4], mu:[0,10], mass:[1e-6,1e6], g:[0,1000]};

// One independent trial per yield so edits can cancel between trials.
export function* sweep(c, key, from, to, count, seconds) {
    const [min,max] = Object.hasOwn(limits,key) ? limits[key] : [];
    if (!(Number.isFinite(from) && Number.isFinite(to) && min <= from && from < to && to <= max &&
        Number.isInteger(count) && count >= 2 && count <= 21 && Number.isInteger(seconds) && seconds >= 1 && seconds <= 10) ||
        (c.mode === 'drive' && (key === 'speed' || key === 'mu'))) throw new RangeError('Invalid sweep');
    let previous;
    for (let i=0; i<count; i++) {
        const value = i === count-1 ? to : from+(to-from)*i/(count-1);
        if (value <= previous) throw new RangeError('Indistinguishable samples');
        previous = value;
        const track = makeTrack(key === 'speed' ? {...c,speeds:[value]} : {...c,[key]:value});
        const p = track.spawn();
        let peak = Math.abs(p.N);
        for (let j=0; j<seconds*240; j++) {
            track.step(p,1/240);
            peak = Math.max(peak,Math.abs(p.N));
        }
        const speed = Math.hypot(p.vx,p.vy);
        if (!Number.isFinite(speed) || !Number.isFinite(peak)) throw new RangeError('Invalid result');
        yield [value,peak,speed,p.release?.t ?? null];
    }
}
