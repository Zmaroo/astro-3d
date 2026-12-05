import { chartFromPositions, getZodiacSign, type ChartResult } from "@/lib/astrology";
import type { HistoricalTimeWindowStudy } from "@/lib/natalChart";
import { angularDifference, aspectKey, aspectLabel, chartPlacements, formatDifference } from "./ChartTimingComparison";

function relativeClockTime(seconds: number) {
    if (seconds === 0) return "Primary reading";
    const magnitude = Math.abs(seconds);
    const direction = seconds < 0 ? "earlier" : "later";
    if (magnitude % 60 === 0) return `${magnitude / 60} min ${direction}`;
    return `${magnitude.toLocaleString("en-US", { maximumFractionDigits: 6 })} s ${direction}`;
}

function pointRange() {
    return { signs: new Set<string>(), houses: new Set<number>(), count: 0 };
}

function angleRange(charts: ChartResult[], current: ChartResult, angle: "ascendant" | "midheaven") {
    const values = charts.map((chart) => chart[angle]);
    return {
        signs: [...new Set(values.map((value) => getZodiacSign(value).sign))],
        maxShift: Math.max(0, ...values.map((value) => angularDifference(current[angle], value))),
    };
}

export default function ChartTimingWindow({ current, study, selectedPoints }: {
    current: ChartResult;
    study: HistoricalTimeWindowStudy;
    selectedPoints: readonly string[];
}) {
    const samples = [...study.samples].sort((a, b) => a.offsetSeconds - b.offsetSeconds);
    const charts = samples.flatMap((sample) => {
        if (sample.status === "unavailable") return [];
        if (sample.offsetSeconds === 0) return [current];
        return [chartFromPositions(
            sample.longitudes, sample.houseCusps, sample,
            sample.lunarNodes, sample.asteroids, sample,
        )];
    });
    const unavailable = samples.filter((sample) => sample.status === "unavailable");
    const points = new Map(selectedPoints.map((name) => [name, pointRange()]));
    const aspects = new Map<string, { label: string; count: number }>();
    for (const chart of charts) {
        for (const [name, point] of chartPlacements(chart)) {
            if (name === "Ascendant" || name === "Midheaven") continue;
            const range = points.get(name) ?? pointRange();
            range.signs.add(point.sign);
            if (point.house !== undefined) range.houses.add(point.house);
            range.count++;
            points.set(name, range);
        }
        for (const aspect of chart.aspects) {
            const key = aspectKey(aspect);
            const entry = aspects.get(key);
            if (entry) entry.count++;
            else aspects.set(key, { label: aspectLabel(aspect), count: 1 });
        }
    }

    const changingPoints = [...points].filter(([, range]) => (
        range.signs.size > 1 || range.houses.size > 1 || range.count !== charts.length
    ));
    const changingAspects = [...aspects].filter(([, aspect]) => aspect.count !== charts.length);
    const fortuneSects = new Set(charts.map((chart) => chart.partOfFortuneSect).filter(Boolean));
    const axes = [
        { name: "Ascendant", ...angleRange(charts, current, "ascendant") },
        { name: "Midheaven", ...angleRange(charts, current, "midheaven") },
    ];
    const cusps = current.houses.map((cusp, index) => {
        const placements = charts.map((chart) => chart.houses[index]);
        return {
            house: cusp.number,
            signs: [...new Set(placements.map(({ sign }) => sign))],
            maxShift: Math.max(0, ...placements.map(({ degree }) => angularDifference(cusp.degree, degree))),
        };
    });
    const changingCusps = cusps.filter(({ signs }) => signs.length > 1);

    return (
        <section className="mt-5 space-y-3 border-t border-white/10 pt-4" aria-labelledby="historical-time-window-heading">
            <h3 id="historical-time-window-heading" className="font-semibold text-neutral-200">Historical time window</h3>
            <p className="text-sm text-neutral-300">
                {study.earlierMinutes} min earlier to {study.laterMinutes} min later · {charts.length} of {samples.length} sampled charts calculated
            </p>
            <p className="text-sm text-neutral-400">
                Sample times are up to {study.maxSampleSpacingSeconds.toLocaleString("en-US", { maximumFractionDigits: 6 })} seconds apart in the recorded time convention.
                Changes between samples may be missed.
            </p>
            {unavailable.length > 0 && (
                <details className="text-sm text-neutral-300">
                    <summary className="cursor-pointer font-semibold text-amber-200">
                        Incomplete window · {unavailable.length} unavailable {unavailable.length === 1 ? "sample" : "samples"}
                    </summary>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                        {unavailable.map((sample) => (
                            <li key={sample.offsetSeconds}>{relativeClockTime(sample.offsetSeconds)} · {sample.message}</li>
                        ))}
                    </ul>
                </details>
            )}
            {charts.length < 2 ? (
                <p className="text-sm text-neutral-400">At least two calculated samples are needed to compare the window.</p>
            ) : (
                <>
                    <dl className="grid gap-3 text-sm sm:grid-cols-2">
                        {axes.map(({ name, signs, maxShift }) => (
                            <div key={name}>
                                <dt className="font-semibold text-neutral-100">{name}</dt>
                                <dd className="text-neutral-300">Largest sampled shift from primary · {formatDifference(maxShift)}</dd>
                                <dd className="text-neutral-400">Sampled signs · {signs.join(", ")}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="text-sm text-neutral-300">
                        Largest sampled house cusp shift from primary · {formatDifference(Math.max(...cusps.map(({ maxShift }) => maxShift)))}
                    </p>
                    {changingCusps.length > 0 && (
                        <ul className="space-y-1 text-sm text-neutral-300" aria-label="Window cusp sign changes">
                            {changingCusps.map(({ house, signs }) => (
                                <li key={house}>House {house} cusp · {signs.join(", ")}</li>
                            ))}
                        </ul>
                    )}
                    {changingPoints.length > 0 ? (
                        <ul className="space-y-1 text-sm text-neutral-300" aria-label="Window placement and availability changes">
                            {changingPoints.map(([name, range]) => (
                                <li key={name}>
                                    <strong className="font-semibold text-neutral-100">{name}</strong>
                                    {range.signs.size > 1 && ` · Signs ${[...range.signs].join(", ")}`}
                                    {range.houses.size > 1 && ` · Houses ${[...range.houses].join(", ")}`}
                                    {range.count !== charts.length && ` · Available in ${range.count} of ${charts.length} calculated samples`}
                                </li>
                            ))}
                        </ul>
                    ) : <p className="text-sm text-neutral-400">Point placements and availability agree across the calculated samples.</p>}
                    {fortuneSects.size > 1 && (
                        <p className="text-sm text-neutral-300">Part of Fortune uses both day and night formulas across the calculated samples.</p>
                    )}
                    {changingAspects.length > 0 ? (
                        <details className="text-sm text-neutral-300">
                            <summary className="cursor-pointer font-semibold text-neutral-100">
                                {changingAspects.length} {changingAspects.length === 1 ? "aspect varies" : "aspects vary"} across the samples
                            </summary>
                            <ul className="mt-1 list-disc space-y-1 pl-5" aria-label="Window aspect changes">
                                {changingAspects.map(([key, { label, count }]) => (
                                    <li key={key}>{label} · Present in {count} of {charts.length} calculated samples</li>
                                ))}
                            </ul>
                        </details>
                    ) : <p className="text-sm text-neutral-400">Aspects agree across the calculated samples.</p>}
                </>
            )}
        </section>
    );
}
