import Link from "next/link";
import { getZodiacSign, type AspectData, type ChartResult } from "@/lib/astrology";

export interface TimingOutcome {
    label: string;
    href: string;
    chart: ChartResult;
    deltaTSeconds: number;
    ut1OffsetSeconds: number;
}

export function angularDifference(from: number, to: number) {
    return Math.abs(((to - from + 540) % 360) - 180);
}

function formatAngle(longitude: number) {
    const { sign, degree } = getZodiacSign(longitude);
    return `${sign} ${(Math.floor(degree * 100) / 100).toFixed(2)}°`;
}

export function formatDifference(degrees: number) {
    if (degrees === 0) return "0°";
    if (degrees >= 0.01) return `${degrees.toFixed(3)}°`;
    const arcseconds = degrees * 3600;
    return arcseconds < 0.01 ? "<0.01″" : `${arcseconds.toFixed(2)}″`;
}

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

export default function ChartTimingComparison({ current, alternative }: {
    current: ChartResult;
    alternative: TimingOutcome;
}) {
    const currentPlacements = chartPlacements(current);
    const alternativePlacements = chartPlacements(alternative.chart);
    const points = new Set([...currentPlacements.keys(), ...alternativePlacements.keys()]);
    const houseChanges = [...points].flatMap((name) => {
        const from = currentPlacements.get(name)?.house;
        const to = alternativePlacements.get(name)?.house;
        if (from === to) return [];
        if (from === undefined) return [{ name, message: `${name} is available in house ${to}` }];
        if (to === undefined) return [{ name, message: `${name} is unavailable with this timing` }];
        return [{ name, message: `${name} moves from house ${from} to ${to}` }];
    });
    const signChanges = [...points].flatMap((name) => {
        const from = currentPlacements.get(name)?.sign;
        const to = alternativePlacements.get(name)?.sign;
        return from && to && from !== to ? [{ name, from, to }] : [];
    });
    const currentAspectKeys = new Set(current.aspects.map(aspectKey));
    const alternativeAspectKeys = new Set(alternative.chart.aspects.map(aspectKey));
    const addedAspects = alternative.chart.aspects.filter((aspect) => !currentAspectKeys.has(aspectKey(aspect)));
    const removedAspects = current.aspects.filter((aspect) => !alternativeAspectKeys.has(aspectKey(aspect)));
    const cuspChanges = current.houses.map(({ degree }, index) => (
        angularDifference(degree, alternative.chart.houses[index].degree)
    ));
    const maxCuspChange = Math.max(0, ...cuspChanges);
    const ascendantChange = angularDifference(current.ascendant, alternative.chart.ascendant);
    const alternativeSect = alternative.chart.partOfFortuneSect;
    const fortuneSectChanges = current.partOfFortuneSect && alternativeSect && current.partOfFortuneSect !== alternativeSect;
    const chartChanges = ascendantChange >= 1 || houseChanges.length > 0 || signChanges.length > 0
        || addedAspects.length > 0 || removedAspects.length > 0 || fortuneSectChanges;
    const ut1Difference = Math.abs(alternative.ut1OffsetSeconds) < 0.0005 ? 0 : alternative.ut1OffsetSeconds;
    const ut1Offset = `${ut1Difference > 0 ? "+" : ""}${ut1Difference.toFixed(3)} s`;

    return (
        <div className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h4 className="font-semibold text-neutral-100">{alternative.label}</h4>
                {chartChanges && <p className="text-xs font-semibold text-purple-200">Chart changes</p>}
            </div>
            <dl className="grid gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
                <div>
                    <dt className="text-neutral-400">ΔT</dt>
                    <dd>{alternative.deltaTSeconds.toFixed(3)} s</dd>
                </div>
                <div>
                    <dt className="text-neutral-400">UT1 difference from this chart</dt>
                    <dd>{ut1Offset}</dd>
                </div>
                <div>
                    <dt className="text-neutral-400">Ascendant</dt>
                    <dd>
                        {formatAngle(current.ascendant)} <span aria-hidden="true">→</span><span className="sr-only">to</span>{" "}
                        {formatAngle(alternative.chart.ascendant)} <span className="text-neutral-400">({formatDifference(ascendantChange)} shift)</span>
                    </dd>
                </div>
                <div>
                    <dt className="text-neutral-400">Largest house cusp shift</dt>
                    <dd>{formatDifference(maxCuspChange)}</dd>
                </div>
            </dl>
            {houseChanges.length > 0 ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-neutral-300" aria-label="House placement and availability changes">
                    {houseChanges.map(({ name, message }) => <li key={name}>{message}</li>)}
                </ul>
            ) : <p className="text-sm text-neutral-400">No house placement changes</p>}
            {signChanges.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-neutral-300" aria-label="Sign changes">
                    {signChanges.map(({ name, from, to }) => <li key={name}>{name} moves from {from} to {to}</li>)}
                </ul>
            )}
            {(addedAspects.length > 0 || removedAspects.length > 0) && (
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-neutral-300">
                    {addedAspects.length > 0 && (
                        <div>
                            <p className="font-semibold text-neutral-100">Aspects added</p>
                            <ul aria-label="Aspects added">
                                {addedAspects.map((aspect) => <li key={aspectKey(aspect)}>{aspectLabel(aspect)}</li>)}
                            </ul>
                        </div>
                    )}
                    {removedAspects.length > 0 && (
                        <div>
                            <p className="font-semibold text-neutral-100">Aspects removed</p>
                            <ul aria-label="Aspects removed">
                                {removedAspects.map((aspect) => <li key={aspectKey(aspect)}>{aspectLabel(aspect)}</li>)}
                            </ul>
                        </div>
                    )}
                </div>
            )}
            {fortuneSectChanges && (
                <p className="text-sm text-neutral-300">Part of Fortune changes to the {alternativeSect} formula.</p>
            )}
            <Link href={alternative.href} className="inline-block text-sm font-semibold text-purple-300 hover:text-purple-200">
                Open chart with {alternative.label}
            </Link>
        </div>
    );
}
