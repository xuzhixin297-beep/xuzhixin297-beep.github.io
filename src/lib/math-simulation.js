// Each trial selects one equally likely slot, with replacement.
const models = {
    coin: { slots:2, hits:1 }, // heads first
    die: { slots:6, hits:1 },  // face 1 first
    sample: { slots:10, hits:3 } // 3 red, 7 blue
};

export function createSimulation(kind, random = Math.random) {
    if (!Object.hasOwn(models,kind)) throw RangeError('simulation');
    const {slots,hits} = models[kind];
    let total = 0, count = 0, stride = 1, history = [];
    return function run(batch) {
        if (!Number.isInteger(batch) || batch < 0 || batch > 1000) throw RangeError('batch');
        for (let i=0; i<batch; i++) {
            const slot = Math.floor(random()*slots);
            if (slot<hits) count++;
            total++;
            // Preserve trial 1 and thin older points at a uniform spacing.
            if ((total-1)%stride===0) history.push([total,count/total]);
            if (history.length>512) {
                history = history.filter((_,i)=>i%2===0);
                stride *= 2;
            }
        }
        const frequency = total ? count/total : null;
        const points = history.slice();
        if (total && points.at(-1)[0]!==total) points.push([total,frequency]);
        return {total,count,frequency,probability:hits/slots,points};
    };
}
