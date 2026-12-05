import { useEffect, useMemo, useRef, useState } from "react";
import { chartFromPositions, getZodiacSign, type ChartResult } from "@/lib/astrology";
import { aspectKey, aspectLabel, chartPlacements, historicalWindowChanges, type HistoricalWindowChange } from "@/lib/historicalWindowTransitions";
import type { HistoricalTimeWindowInterval, HistoricalTimeWindowStudy } from "@/lib/natalChart";
import { angularDifference, formatDifference } from "./ChartTimingComparison";

type WindowSample = HistoricalTimeWindowStudy["samples"][number];
type SampleInterval = HistoricalTimeWindowInterval & { changes: HistoricalWindowChange[] | null };

function mergeSamples(first: WindowSample[], second: WindowSample[]) {
    const byOffset = new Map(first.map((sample) => [sample.offsetSeconds, sample]));
    for (const sample of second) {
        const previous = byOffset.get(sample.offsetSeconds);
        if (previous?.status !== "calculated") byOffset.set(sample.offsetSeconds, sample);
    }
    return [...byOffset.values()].sort((a, b) => a.offsetSeconds - b.offsetSeconds);
}

function intervalKey({ startOffsetSeconds, endOffsetSeconds }: HistoricalTimeWindowInterval) {
    return `${startOffsetSeconds}:${endOffsetSeconds}`;
}

function intervalLabel({ startOffsetSeconds, endOffsetSeconds }: HistoricalTimeWindowInterval) {
    return `${relativeClockTime(startOffsetSeconds)} to ${relativeClockTime(endOffsetSeconds)}`;
}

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

export default function ChartTimingWindow({ current, study, selectedPoints, onRefine }: {
    current: ChartResult;
    study: HistoricalTimeWindowStudy;
    selectedPoints: readonly string[];
    onRefine: (interval: HistoricalTimeWindowInterval, signal: AbortSignal) => Promise<HistoricalTimeWindowStudy>;
}) {
    const [extraSamples, setExtraSamples] = useState<WindowSample[]>([]);
    const [selection, setSelection] = useState<HistoricalTimeWindowInterval>();
    const [refining, setRefining] = useState(false);
    const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
    const activeRequest = useRef<AbortController | undefined>(undefined);

    useEffect(() => () => activeRequest.current?.abort(), []);

    const samples = useMemo(() => mergeSamples(study.samples, extraSamples), [study.samples, extraSamples]);
    const sampleCharts = useMemo(() => samples.map((sample) => {
        if (sample.status === "unavailable") return null;
        if (sample.offsetSeconds === 0) return current;
        return chartFromPositions(
            sample.longitudes, sample.houseCusps, sample, sample.lunarNodes, sample.asteroids, sample,
        );
    }), [samples, current]);
    const charts = sampleCharts.filter((chart) => chart !== null);
    const unavailable = samples.filter((sample) => sample.status === "unavailable");
    const intervals = useMemo(() => samples.slice(1).map((sample, index): SampleInterval => {
        const previous = sampleCharts[index];
        const next = sampleCharts[index + 1];
        return {
            startOffsetSeconds: samples[index].offsetSeconds,
            endOffsetSeconds: sample.offsetSeconds,
            changes: previous && next ? historicalWindowChanges(previous, next) : null,
        };
    }), [samples, sampleCharts]);
    const changingIntervals = intervals.filter(({ changes }) => changes?.length);
    const containedIntervals = selection ? intervals.filter(({ startOffsetSeconds, endOffsetSeconds }) => (
        startOffsetSeconds >= selection.startOffsetSeconds && endOffsetSeconds <= selection.endOffsetSeconds
    )) : intervals;
    const selectedInterval = containedIntervals.find(({ changes }) => changes?.length)
        ?? containedIntervals[0] ?? changingIntervals[0] ?? intervals[0];
    const refinementAvailable = selectedInterval
        && selectedInterval.endOffsetSeconds - selectedInterval.startOffsetSeconds > 1;
    const spacing = Math.max(0, ...intervals.map(({ startOffsetSeconds, endOffsetSeconds }) => endOffsetSeconds - startOffsetSeconds));

    async function refineSelectedInterval() {
        if (!selectedInterval || !refinementAvailable || activeRequest.current) return;
        const { startOffsetSeconds, endOffsetSeconds } = selectedInterval;
        const interval = { startOffsetSeconds, endOffsetSeconds };
        const controller = new AbortController();
        activeRequest.current = controller;
        setSelection(interval);
        setRefining(true);
        setNotice(undefined);
        try {
            const refined = await onRefine(interval, controller.signal);
            if (controller.signal.aborted) return;
            const original = new Set(samples.map(({ offsetSeconds }) => offsetSeconds));
            const added = refined.samples.filter(({ offsetSeconds }) => !original.has(offsetSeconds)).length;
            setExtraSamples((previous) => mergeSamples(previous, refined.samples));
            setNotice({ text: added
                ? `Added ${added} ${added === 1 ? "sample" : "samples"} to this interval · up to ${refined.maxSampleSpacingSeconds.toLocaleString("en-US", { maximumFractionDigits: 6 })} seconds apart.`
                : "No new sample times were returned for this interval." });
        } catch (error) {
            if (!controller.signal.aborted) {
                setNotice({
                    text: error instanceof Error ? error.message : "Could not refine this interval. Try again.",
                    error: true,
                });
            }
        } finally {
            if (!controller.signal.aborted) {
                activeRequest.current = undefined;
                setRefining(false);
            }
        }
    }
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
                Sample times are up to {spacing.toLocaleString("en-US", { maximumFractionDigits: 6 })} seconds apart in the recorded time convention.
                Changes between samples may be missed.
            </p>
            {selectedInterval && (
                <div className="space-y-2 text-sm">
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-0">
                            <label htmlFor="historical-window-interval" className="mb-1 block font-semibold text-neutral-200">Sample interval</label>
                            <select
                                id="historical-window-interval"
                                value={intervalKey(selectedInterval)}
                                disabled={refining}
                                onChange={(event) => {
                                    const value = event.target.value;
                                    setSelection(intervals.find((interval) => intervalKey(interval) === value));
                                    setNotice(undefined);
                                }}
                                className="max-w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100"
                            >
                                {intervals.map((interval) => (
                                    <option key={intervalKey(interval)} value={intervalKey(interval)}>
                                        {intervalLabel(interval)}
                                        {interval.changes === null ? " · Endpoint unavailable" : interval.changes.length ? " · Changes observed" : ""}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <button
                            type="button"
                            disabled={refining || !refinementAvailable}
                            onClick={refineSelectedInterval}
                            className="rounded border border-purple-400/40 px-3 py-2 font-semibold text-purple-200 hover:bg-purple-500/10 disabled:opacity-60"
                        >
                            Sample this interval more closely
                        </button>
                    </div>
                    <p role={notice?.error ? "alert" : "status"} className={notice?.error ? "text-red-300" : "text-neutral-400"}>
                        {refining ? "Sampling the selected interval…" : notice?.text}
                    </p>
                    {!refinementAvailable && <p className="text-neutral-400">This interval has reached the one-second sampling limit.</p>}
                </div>
            )}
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
            <details className="text-sm text-neutral-300">
                <summary className="cursor-pointer font-semibold text-neutral-100">
                    Sampled transition brackets · {changingIntervals.length}
                </summary>
                <p className="mt-2 text-neutral-400">
                    Each bracket shows changes observed from one calculated sample to the next.
                </p>
                {changingIntervals.length > 0 ? (
                    <ol className="mt-2 space-y-3">
                        {changingIntervals.map((interval) => (
                            <li key={intervalKey(interval)}>
                                <span className="font-semibold text-neutral-200">{intervalLabel(interval)}</span>
                                <ul className="list-disc pl-5">
                                    {interval.changes?.map(({ kind, target, label }) => <li key={`${kind}:${target}`}>{label}</li>)}
                                </ul>
                            </li>
                        ))}
                    </ol>
                ) : <p className="mt-1 text-neutral-400">No changes were observed between adjacent calculated samples.</p>}
                {unavailable.length > 0 && <p className="mt-1 text-neutral-400">Intervals with an unavailable endpoint are omitted.</p>}
            </details>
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
