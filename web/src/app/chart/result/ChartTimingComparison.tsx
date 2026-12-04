import Link from "next/link";
import { getZodiacSign, type ChartResult } from "@/lib/astrology";

export interface TimingOutcome {
    label: string;
    href: string;
    chart: ChartResult;
    deltaTSeconds: number;
    ut1OffsetSeconds: number;
}

function angularDifference(from: number, to: number) {
    return Math.abs(((to - from + 540) % 360) - 180);
}

function formatAngle(longitude: number) {
    const { sign, degree } = getZodiacSign(longitude);
    return `${sign} ${(Math.floor(degree * 100) / 100).toFixed(2)}°`;
}

function formatDifference(degrees: number) {
    if (degrees === 0) return "0°";
    if (degrees >= 0.01) return `${degrees.toFixed(3)}°`;
    const arcseconds = degrees * 3600;
    return arcseconds < 0.01 ? "<0.01″" : `${arcseconds.toFixed(2)}″`;
}

function housePlacements(chart: ChartResult) {
    const placements = new Map(chart.planets.map(({ name, house }) => [name, house]));
    if (chart.lunarNodes) {
        placements.set("North Node", chart.lunarNodes.north.house);
        placements.set("South Node", chart.lunarNodes.south.house);
    }
    for (const { name, house } of chart.asteroids ?? []) placements.set(name, house);
    for (const { name, house } of chart.fixedStars ?? []) placements.set(name, house);
    for (const { name, house } of chart.derivedPoints ?? []) placements.set(name, house);
    return placements;
}

export default function ChartTimingComparison({ current, alternative }: {
    current: ChartResult;
    alternative: TimingOutcome;
}) {
    const currentHouses = housePlacements(current);
    const alternativeHouses = housePlacements(alternative.chart);
    const points = new Set([...currentHouses.keys(), ...alternativeHouses.keys()]);
    const houseChanges = [...points].flatMap((name) => {
        const from = currentHouses.get(name);
        const to = alternativeHouses.get(name);
        if (from === to) return [];
        if (from === undefined) return [{ name, message: `${name} is available in house ${to}` }];
        if (to === undefined) return [{ name, message: `${name} is unavailable with this timing` }];
        return [{ name, message: `${name} moves from house ${from} to ${to}` }];
    });
    const cuspChanges = current.houses.map(({ degree }, index) => (
        angularDifference(degree, alternative.chart.houses[index].degree)
    ));
    const maxCuspChange = Math.max(0, ...cuspChanges);
    const ascendantChange = angularDifference(current.ascendant, alternative.chart.ascendant);
    const currentSign = getZodiacSign(current.ascendant).sign;
    const alternativeSign = getZodiacSign(alternative.chart.ascendant).sign;
    const alternativeSect = alternative.chart.partOfFortuneSect;
    const fortuneSectChanges = current.partOfFortuneSect && alternativeSect && current.partOfFortuneSect !== alternativeSect;
    const chartChanges = currentSign !== alternativeSign || ascendantChange >= 1 || houseChanges.length > 0 || fortuneSectChanges;
    const ut1Offset = `${alternative.ut1OffsetSeconds > 0 ? "+" : ""}${alternative.ut1OffsetSeconds.toFixed(3)} s`;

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
            {fortuneSectChanges && (
                <p className="text-sm text-neutral-300">Part of Fortune changes to the {alternativeSect} formula.</p>
            )}
            <Link href={alternative.href} className="inline-block text-sm font-semibold text-purple-300 hover:text-purple-200">
                Open chart with {alternative.label}
            </Link>
        </div>
    );
}
