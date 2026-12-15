// Endpoints are sample indices. Keep acquisition order, including turns in X.
export function interval(rows, ix, iy, start, end) {
    const dx = rows[end][ix] - rows[start][ix];
    const dy = rows[end][iy] - rows[start][iy];
    let area = 0;
    for (let i = Math.min(start, end); i < Math.max(start, end); i++) {
        const a = rows[i], b = rows[i + 1];
        area += (b[ix] - a[ix]) * (a[iy] + b[iy]) / 2;
    }
    return { slope: dx === 0 ? null : dy / dx, area: end < start ? -area : area };
}

export function measurementError(value, theory) {
    const absolute = Math.abs(value - theory);
    return { absolute, percent: theory === 0 ? null : absolute / Math.abs(theory) * 100 };
}

// Body columns shift when elastic energy is recorded. Match full labels, not offsets.
export function previousCurve(record, xLabel, yLabel) {
    if (!record?.rows.length) return null;
    const ix = record.labels.indexOf(xLabel), iy = record.labels.indexOf(yLabel);
    return ix < 0 || iy < 0 ? null : { rows: record.rows, ix, iy };
}
