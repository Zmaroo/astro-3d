import { getZodiacSign, type AspectData, type ChartResult } from "./astrology";

export function chartPlacements(chart: ChartResult) {
    const placements = new Map<string, { sign: string; house?: number }>();
    for (const point of chart.planets) placements.set(point.name, point);
    if (chart.lunarNodes) {
        placements.set("North Node", chart.lunarNodes.north);
        placements.set("South Node", chart.lunarNodes.south);
    }
    for (const point of chart.asteroids ?? []) placements.set(point.name, point);
    for (const point of chart.fixedStars ?? []) placements.set(point.name, point);
    for (const point of chart.derivedPoints ?? []) placements.set(point.name, point);
    placements.set("Ascendant", getZodiacSign(chart.ascendant));
    placements.set("Midheaven", getZodiacSign(chart.midheaven));
    return placements;
}

export function aspectKey({ planet1, planet2, type }: AspectData) {
    return JSON.stringify([[planet1, planet2].sort(), type]);
}

export function aspectLabel({ planet1, planet2, type }: AspectData) {
    return `${planet1} ${type} ${planet2}`;
}

export interface HistoricalWindowChange {
    kind: "sign" | "house" | "point-availability" | "cusp-sign" | "aspect-added" | "aspect-removed" | "fortune-sect";
    target: string;
    label: string;
}

/** Compare two calculated samples in clock order. A difference does not locate the crossing. */
export function historicalWindowChanges(previous: ChartResult, next: ChartResult): HistoricalWindowChange[] {
    const changes: HistoricalWindowChange[] = [];
    const previousPoints = chartPlacements(previous);
    const nextPoints = chartPlacements(next);
    for (const name of new Set([...previousPoints.keys(), ...nextPoints.keys()])) {
        const before = previousPoints.get(name);
        const after = nextPoints.get(name);
        if (!before || !after) {
            changes.push({
                kind: "point-availability", target: name,
                label: `${name} becomes ${after ? "available" : "unavailable"}`,
            });
            continue;
        }
        if (before.sign !== after.sign) {
            changes.push({ kind: "sign", target: name, label: `${name} changes from ${before.sign} to ${after.sign}` });
        }
        if (before.house !== undefined && after.house !== undefined && before.house !== after.house) {
            changes.push({ kind: "house", target: name, label: `${name} moves from house ${before.house} to ${after.house}` });
        }
    }

    for (const [index, before] of previous.houses.entries()) {
        const after = next.houses[index];
        if (after.sign !== before.sign) {
            const house = `House ${before.number} cusp`;
            changes.push({ kind: "cusp-sign", target: house, label: `${house} changes from ${before.sign} to ${after.sign}` });
        }
    }

    const previousAspects = new Map(previous.aspects.map((aspect) => [aspectKey(aspect), aspectLabel(aspect)]));
    const nextAspects = new Map(next.aspects.map((aspect) => [aspectKey(aspect), aspectLabel(aspect)]));
    for (const [key, label] of nextAspects) {
        if (!previousAspects.has(key)) changes.push({ kind: "aspect-added", target: key, label: `Adds ${label}` });
    }
    for (const [key, label] of previousAspects) {
        if (!nextAspects.has(key)) changes.push({ kind: "aspect-removed", target: key, label: `Drops ${label}` });
    }
    if (previous.partOfFortuneSect && next.partOfFortuneSect && previous.partOfFortuneSect !== next.partOfFortuneSect) {
        changes.push({
            kind: "fortune-sect", target: "Part of Fortune",
            label: `Part of Fortune switches to the ${next.partOfFortuneSect} formula`,
        });
    }
    return changes;
}
