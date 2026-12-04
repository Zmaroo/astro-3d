import { normalizeDegrees } from "@/lib/time";

/** Find each house's center in its actual cusp order, including clockwise charts. */
export function houseLabelLongitudes(cusps: readonly number[]): number[] {
    const steps = cusps.map((cusp, index) => cusps[(index + 1) % cusps.length] - cusp);
    const clockwise = steps.filter((step) => step < 0).length === cusps.length - 1
        && steps.some((step) => step > 0);
    const direction = clockwise ? -1 : 1;
    return cusps.map((cusp, index) => (
        normalizeDegrees(cusp + direction * normalizeDegrees(direction * steps[index]) / 2)
    ));
}

/** Leave room for circular labels while keeping exact longitudes as separate anchors. */
export function spreadWheelLabels(longitudes: readonly number[], minimumGap: number): number[] {
    if (longitudes.length < 2) return [...longitudes];

    const sorted = longitudes.map((longitude, index) => ({ longitude: normalizeDegrees(longitude), index }))
        .sort((first, second) => first.longitude - second.longitude);
    let start = 0;
    let emptyArc = 0;
    for (const [index, point] of sorted.entries()) {
        const next = sorted[index + 1]?.longitude ?? sorted[0].longitude + 360;
        if (next - point.longitude > emptyArc) {
            emptyArc = next - point.longitude;
            start = (index + 1) % sorted.length;
        }
    }

    // Cut at the largest gap and reserve spacing across that seam as well.
    const ordered = [
        ...sorted.slice(start),
        ...sorted.slice(0, start).map((point) => ({ ...point, longitude: point.longitude + 360 })),
    ];
    const gap = Math.min(minimumGap, 360 / ordered.length);
    const spareAtSeam = (emptyArc - gap) / 2;
    const lower = ordered[0].longitude - spareAtSeam;
    const upper = ordered[ordered.length - 1].longitude + spareAtSeam - gap * (ordered.length - 1);

    // Subtract the spacing, then pool overlapping neighbors at their center.
    // Isolated labels can keep their original angle.
    const groups: { first: number; count: number; center: number }[] = [];
    for (const [index, point] of ordered.entries()) {
        const group = { first: index, count: 1, center: point.longitude - index * gap };
        let previous = groups.at(-1);
        while (previous && previous.center > group.center) {
            groups.pop();
            group.center = (previous.center * previous.count + group.center * group.count)
                / (previous.count + group.count);
            group.count += previous.count;
            group.first = previous.first;
            previous = groups.at(-1);
        }
        groups.push(group);
    }

    const labels = [...longitudes];
    for (const { first, count, center } of groups) {
        const fittedCenter = Math.min(upper, Math.max(lower, center));
        for (let index = first; index < first + count; index++) {
            labels[ordered[index].index] = normalizeDegrees(fittedCenter + index * gap);
        }
    }
    return labels;
}
