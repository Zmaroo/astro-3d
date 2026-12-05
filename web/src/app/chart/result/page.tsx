"use client";

import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { asteroidAsset } from "@/lib/asteroids";
import { chartFromPositions, getZodiacSign, type ChartResult } from "@/lib/astrology";
import { DERIVED_POINTS } from "@/lib/derivedPoints";
import { getSignInterpretation, getPlanetInterpretation, getAspectInterpretation } from "@/lib/interpretation";
import {
    ECLIPTIC_FRAMES, HISTORICAL_DELTA_T_MODELS, HISTORICAL_TIME_SCALES, HOUSE_SYSTEMS, ZODIAC_MODES,
    UNCONFIRMED_NATAL_POSITION_SETTINGS, formatNatalPositionSettings, matchesNatalPositionSettings,
    type HistoricalScale, type HistoricalTimeWindowInterval, type HistoricalTimingAlternative,
    type HouseSystem, type NatalApiError, type NatalChartResponse,
} from "@/lib/natalChart";
import {
    chartResultLink, formatBirthTime, formatHistoricalBirthTime, houseComparisonLink, natalChartRequest,
    readNatalChartLink, type NatalChartInput,
} from "@/lib/natalChartLink";
import ChartTimingComparison from "./ChartTimingComparison";
import ChartTimingWindow from "./ChartTimingWindow";

type LoadState =
    | { status: "loading" }
    | { status: "ready"; response: NatalChartResponse; chart: ChartResult }
    | { status: "error"; error: NatalApiError };

function PointPlacementTable({ headingId, pointLabel, placements }: {
    headingId: string;
    pointLabel: string;
    placements: readonly { name: string; sign: string; signDegree: number; house: number }[];
}) {
    return (
        <table aria-labelledby={headingId} className="w-full text-sm">
            <thead>
                <tr className="text-left text-neutral-500 border-b border-white/10">
                    <th scope="col" className="pb-2">{pointLabel}</th>
                    <th scope="col" className="pb-2">Sign</th>
                    <th scope="col" className="pb-2 text-right">Degree</th>
                    <th scope="col" className="pb-2 text-right">House</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
                {placements.map(({ name, sign, signDegree, house }) => (
                    <tr key={name}>
                        <th scope="row" className="py-2 pr-2 text-left text-neutral-300 font-medium">{name}</th>
                        <td className="py-2 text-neutral-400">{sign}</td>
                        <td className="py-2 text-neutral-500 text-right font-mono">
                            {(Math.floor(signDegree * 100) / 100).toFixed(2)}°
                        </td>
                        <td className="py-2 text-neutral-500 text-right">{house}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function timeScaleLabel(scale: HistoricalScale) {
    return HISTORICAL_TIME_SCALES.find(({ id }) => id === scale)?.label;
}

function deltaTModelLabel(model: NatalChartResponse["deltaTModel"]) {
    if (model === "default") return "Engine default";
    return HISTORICAL_DELTA_T_MODELS.find(({ id }) => id === model)?.label;
}

function chartRequest(input: NatalChartInput) {
    const { lunarNodes, asteroids, fixedStars, derivedPoints } = input;
    return {
        ...natalChartRequest(input),
        lunarNodes,
        ...(asteroids.length ? { asteroids } : {}),
        ...(fixedStars.length ? { fixedStars } : {}),
        ...(derivedPoints.length ? { derivedPoints } : {}),
    };
}

async function refineTimeWindow(
    input: NatalChartInput,
    current: NatalChartResponse,
    interval: HistoricalTimeWindowInterval,
    signal: AbortSignal,
) {
    const response = await fetch("/api/natal/chart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...chartRequest(input), historicalTimeWindowRefinement: interval }),
        signal,
    });
    const data: NatalChartResponse | NatalApiError = await response.json();
    if ("code" in data) throw new Error(data.message);
    if (data.engineVersion !== current.engineVersion || data.kernel?.sha256 !== current.kernel.sha256) {
        throw new Error("The chart service changed. Reload the chart before sampling again.");
    }
    const refined = response.ok && data.historical && data.timingSensitivity?.timeWindow;
    const { startOffsetSeconds, endOffsetSeconds } = interval;
    if (!refined || !refined.samples.some(({ offsetSeconds }) => offsetSeconds === startOffsetSeconds)
        || !refined.samples.some(({ offsetSeconds }) => offsetSeconds === endOffsetSeconds)
        || !refined.samples.some(({ offsetSeconds }) => offsetSeconds > startOffsetSeconds && offsetSeconds < endOffsetSeconds)
        || refined.samples.some(({ offsetSeconds }) => !Number.isFinite(offsetSeconds)
            || offsetSeconds < startOffsetSeconds || offsetSeconds > endOffsetSeconds)) {
        throw new Error("The chart service could not refine this interval. Restart it with the updated Astro-3D code.");
    }
    return refined;
}

function ChartLoading() {
    return <div className="min-h-screen flex items-center justify-center text-white bg-black" role="status">Calculating chart…</div>;
}

function ChartError({ message, editHref, alternatives = [] }: {
    message: string;
    editHref: string;
    alternatives?: { href: string; label: string }[];
}) {
    return (
        <div className="min-h-screen bg-black text-white p-6 flex items-center justify-center">
            <div className="w-full max-w-md bg-neutral-900 p-8 rounded-2xl border border-white/10">
                <h1 className="text-2xl font-bold mb-4">Couldn’t calculate this chart</h1>
                <p className="text-neutral-300 mb-6" role="alert">{message}</p>
                <div className="flex flex-wrap gap-4 text-sm font-bold">
                    <Link href={editHref} className="text-purple-300 hover:text-purple-200">Edit birth details</Link>
                    {alternatives.map(({ href, label }) => (
                        <Link key={label} href={href} className="text-purple-300 hover:text-purple-200">{label}</Link>
                    ))}
                </div>
            </div>
        </div>
    );
}

function TimingDetails({ input, response, chart }: { input: NatalChartInput; response: NatalChartResponse; chart: ChartResult }) {
    const convention = response.historical
        ? timeScaleLabel(response.historical.scale)
        : response.timePolicy === "civil-time-as-ut1"
            ? "Civil time treated as approximate UT1"
            : "Coordinated Universal Time (UTC) converted to terrestrial time (TT)";
    const timingSensitivity = response.historical ? response.timingSensitivity : undefined;
    const automaticAlternatives = timingSensitivity?.alternatives ?? [];
    const recordedTime = timingSensitivity?.recordedTime;
    const timeWindow = timingSensitivity?.timeWindow;
    const alternatives = automaticAlternatives.filter((alternative) => !(
        alternative.status === "calculated" && recordedTime?.status === "calculated"
        && alternative.scale === recordedTime.scale && alternative.deltaTModel === recordedTime.deltaTModel
        && Math.abs(alternative.ut1OffsetSeconds - recordedTime.ut1OffsetSeconds) <= 1e-6
    ));
    const epoch = input.epoch;

    return (
        <section aria-labelledby="chart-timing-heading" className="mb-8 rounded-2xl border border-white/10 bg-neutral-900/50 p-6">
            <h2 id="chart-timing-heading" className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400">Timing details</h2>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
                <div className="sm:col-span-2">
                    <dt className="text-neutral-400">Applied time convention</dt>
                    <dd>{convention}</dd>
                </div>
                <div>
                    <dt className="text-neutral-400">Applied ΔT model</dt>
                    <dd>{deltaTModelLabel(response.deltaTModel)} · ΔT {response.deltaTSeconds.toFixed(3)} s</dd>
                </div>
            </dl>
            {"historical" in epoch && epoch.historicalTimeWindow && (
                timeWindow ? (
                    <ChartTimingWindow current={chart} study={timeWindow}
                        onRefine={(interval, signal) => refineTimeWindow(input, response, interval, signal)} selectedPoints={[
                        ...input.asteroids,
                        ...input.fixedStars,
                        ...DERIVED_POINTS.filter(({ id }) => input.derivedPoints.includes(id)).map(({ label }) => label),
                    ]} />
                ) : (
                    <div className="mt-5 space-y-2">
                        <h3 className="font-semibold text-neutral-200">Historical time window</h3>
                        <p className="text-sm text-neutral-400">The chart service did not return samples for this time window.</p>
                    </div>
                )
            )}
            {timingSensitivity && automaticAlternatives.length === 0 && (
                <p className="mt-3 text-sm text-neutral-400">The available ΔT models agree at this date.</p>
            )}
            {"historical" in epoch && alternatives.length > 0 && (
                <div className="mt-5 space-y-4">
                    <div>
                        <h3 className="font-semibold text-neutral-200">Compare timing assumptions</h3>
                        <p className="mt-1 text-sm text-neutral-400">
                            The comparison flags changes in signs, houses, point availability, or aspects, and Ascendant shifts of at least 1°.
                        </p>
                    </div>
                    {alternatives.map((alternative) => {
                        const key = `${alternative.scale}-${alternative.deltaTModel}`;
                        const label = `${timeScaleLabel(alternative.scale)} · ${deltaTModelLabel(alternative.deltaTModel)}`;
                        const alternativeEpoch = {
                            ...epoch,
                            historical: { ...epoch.historical, scale: alternative.scale },
                            deltaTModel: alternative.deltaTModel,
                        };
                        return (
                            <TimingScenario key={key} input={input} current={chart}
                                alternative={alternative} alternativeEpoch={alternativeEpoch} label={label} />
                        );
                    })}
                </div>
            )}
            {"historical" in epoch && epoch.historicalComparison && (
                <div className="mt-5 space-y-4">
                    <div>
                        <h3 className="font-semibold text-neutral-200">Compare recorded times</h3>
                        <p className="mt-1 text-sm text-neutral-400">
                            Primary reading · {formatHistoricalBirthTime(epoch.historical)} · {timeScaleLabel(epoch.historical.scale)}
                        </p>
                    </div>
                    {recordedTime ? (
                        <TimingScenario input={input} current={chart} alternative={recordedTime}
                            label={`${recordedTime.dateTime.replace("T", " ")} · ${timeScaleLabel(recordedTime.scale)}`}
                            alternativeEpoch={{
                                historical: { ...epoch.historical, dateTime: recordedTime.dateTime, scale: recordedTime.scale },
                                deltaTModel: recordedTime.deltaTModel,
                                historicalComparison: { dateTime: epoch.historical.dateTime, scale: epoch.historical.scale },
                            }} />
                    ) : (
                        <p className="text-sm text-neutral-400">The chart service did not return a comparison for the alternate reading.</p>
                    )}
                </div>
            )}
        </section>
    );
}

function TimingScenario({ input, current, alternative, alternativeEpoch, label }: {
    input: NatalChartInput;
    current: ChartResult;
    alternative: HistoricalTimingAlternative;
    alternativeEpoch: NatalChartInput["epoch"];
    label: string;
}) {
    if (alternative.status === "unavailable") {
        const houseLabel = HOUSE_SYSTEMS.find(({ id }) => id === input.houseSystem)?.label;
        return (
            <div className="space-y-2 border-t border-white/10 pt-4">
                <h4 className="font-semibold text-neutral-100">{label}</h4>
                <p className="text-sm text-neutral-400">
                    {alternative.code === "house_unavailable" ? `${houseLabel} houses are unavailable for this timing.` : alternative.message}
                </p>
                {alternative.code === "house_unavailable" && (
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                        {availableHouseAlternatives(input.houseSystem).map(({ id, label: houseLabel }) => (
                            <Link key={id} href={chartResultLink(input, alternativeEpoch, id)} className="text-sm font-semibold text-purple-300 hover:text-purple-200">
                                Use {houseLabel} with this timing
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        );
    }
    return (
        <ChartTimingComparison current={current} alternative={{
            label,
            href: chartResultLink(input, alternativeEpoch),
            deltaTSeconds: alternative.deltaTSeconds,
            ut1OffsetSeconds: alternative.ut1OffsetSeconds,
            chart: chartFromPositions(
                alternative.longitudes, alternative.houseCusps, alternative,
                alternative.lunarNodes, alternative.asteroids, alternative,
            ),
        }} />
    );
}

function availableHouseAlternatives(houseSystem: HouseSystem) {
    return HOUSE_SYSTEMS.filter(({ id }) => id !== houseSystem && (id === "porphyry" || id === "whole-sign"));
}

function ChartResultContent() {
    const parsed = readNatalChartLink(useSearchParams());
    if ("message" in parsed) {
        return <ChartError message={parsed.message} editHref={parsed.editHref} />;
    }
    return <NatalChart key={JSON.stringify(parsed.input)} input={parsed.input} editHref={parsed.editHref} />;
}

function NatalChart({ input, editHref }: { input: NatalChartInput; editHref: string }) {
    const { epoch, houseSystem, zodiac, eclipticFrame, lunarNodes, asteroids, fixedStars, derivedPoints } = input;
    const [load, setLoad] = useState<LoadState>({ status: "loading" });
    const [shareStatus, setShareStatus] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        async function fetchChart() {
            try {
                const result = await fetch("/api/natal/chart", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ...chartRequest(input), includeSpeeds: true }),
                    signal: controller.signal,
                });
                const data: NatalChartResponse | NatalApiError = await result.json();
                if (controller.signal.aborted) return;
                if ("code" in data) {
                    setLoad({ status: "error", error: data });
                    return;
                }
                if (result.ok && !matchesNatalPositionSettings(data, input)) {
                    setLoad({
                        status: "error",
                        error: { code: "position_settings_unconfirmed", message: UNCONFIRMED_NATAL_POSITION_SETTINGS },
                    });
                    return;
                }
                if (
                    !result.ok || data.zodiac !== zodiac || data.eclipticFrame !== eclipticFrame || data.lunarNodes?.model !== lunarNodes
                    || ("historical" in epoch
                        ? data.historical?.scale !== epoch.historical.scale || data.deltaTModel !== epoch.deltaTModel
                        : !data.instant)
                ) {
                    throw new Error("Unexpected natal chart response");
                }
                const chart = chartFromPositions(
                    data.longitudes,
                    data.houseCusps,
                    { ascendant: data.ascendant, midheaven: data.midheaven },
                    data.lunarNodes,
                    data.asteroids,
                    data,
                );
                setLoad({ status: "ready", response: data, chart });
            } catch {
                if (!controller.signal.aborted) {
                    setLoad({
                        status: "error",
                        error: { code: "service_unavailable", message: "The chart service couldn’t calculate this chart. Try again in a moment." },
                    });
                }
            }
        }
        void fetchChart();
        return () => controller.abort();
    }, [input, epoch, zodiac, eclipticFrame, lunarNodes]);

    const handleShare = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            setShareStatus("Chart link copied.");
        } catch {
            setShareStatus("Copy the chart link from your address bar.");
        }
    };

    if (load.status === "loading") return <ChartLoading />;
    if (load.status === "error") {
        const alternatives = load.error.code === "house_unavailable"
            ? [
                ...availableHouseAlternatives(houseSystem).map(({ id, label }) => ({
                    label: `Use ${label}`, href: chartResultLink(input, epoch, id),
                })),
                { label: "Compare house systems", href: houseComparisonLink(input) },
            ]
            : [];
        return <ChartError message={load.error.message} editHref={editHref} alternatives={alternatives} />;
    }

    // Interpretations
    const { chart, response } = load;
    const sun = chart.planets.find(p => p.name === "Sun");
    const moon = chart.planets.find(p => p.name === "Moon");
    const rising = getZodiacSign(chart.ascendant);
    const midheaven = getZodiacSign(chart.midheaven);
    const risingInterp = getSignInterpretation(rising.sign);
    const houseLabel = HOUSE_SYSTEMS.find(({ id }) => id === response.houseSystem)?.label;
    const zodiacLabel = ZODIAC_MODES.find(({ id }) => id === response.zodiac)?.label;
    const frameLabel = ECLIPTIC_FRAMES.find(({ id }) => id === response.eclipticFrame)?.label;
    const nodePlacements = chart.lunarNodes;
    const asteroidPlacements = chart.asteroids ?? [];
    const unavailableAsteroids = asteroids.filter((name) => !response.asteroids?.[name]);
    const starPlacements = chart.fixedStars ?? [];
    const unavailableFixedStars = fixedStars.filter((name) => !starPlacements.some((star) => star.name === name));
    const derivedPlacements = chart.derivedPoints ?? [];
    const undefinedVertex = response.derivedPointLongitudes?.vertex === null;
    const unavailableDerivedPoints = DERIVED_POINTS.filter(({ id }) => (
        derivedPoints.includes(id)
        && !(id === "vertex" && undefinedVertex)
        && !derivedPlacements.some((point) => point.id === id)
    ));

    return (
        <div className="min-h-screen bg-black text-white p-4 md:p-12 overflow-y-auto">
            <div className="max-w-4xl mx-auto">
                <header className="mb-12 flex flex-wrap items-end justify-between gap-4 border-b border-white/20 pb-6">
                    <div>
                        <h1 className="text-4xl font-bold bg-gradient-to-r from-purple-400 to-pink-300 bg-clip-text text-transparent">
                            Your Astral Blueprint
                        </h1>
                        <p className="text-neutral-400 mt-2">
                            {response.historical ? formatHistoricalBirthTime(response.historical) : "timeZone" in epoch && (
                                <>
                                    <time dateTime={response.instant}>{formatBirthTime(response.instant, epoch.timeZone)}</time>
                                    {` (${epoch.timeZone})`}
                                </>
                            )}
                        </p>
                        <p className="text-sm text-neutral-400 mt-1">{zodiacLabel} zodiac</p>
                        <p className="text-sm text-neutral-400 mt-1">{formatNatalPositionSettings(input)}</p>
                        {response.kernel && (response.historical || response.kernel.name === "DE441") && (
                            <p className="text-xs text-neutral-400 mt-1">
                                {response.kernel.name}{response.historical && ` · ${frameLabel} ecliptic frame`}
                            </p>
                        )}
                        {response.historical && (response.historical.scale === "ut1" || response.historical.scale === "tt") && (
                            <p className="text-xs text-neutral-400 mt-1">
                                JD {response.historical.julianDate} + {response.historical.fraction} {response.historical.scale.toUpperCase()}
                            </p>
                        )}
                    </div>
                    <div className="text-right">
                        <div className="flex flex-wrap justify-end gap-x-4 gap-y-2">
                            <Link href={houseComparisonLink(input)} className="text-sm font-bold uppercase tracking-wider text-purple-300 hover:text-purple-200">
                                Compare house systems
                            </Link>
                            <button type="button" onClick={handleShare} className="text-sm font-bold uppercase tracking-wider text-purple-400 hover:text-purple-300">
                                Share
                            </button>
                            <Link href="/" className="text-sm font-bold uppercase tracking-wider text-neutral-400 hover:text-white">
                                Close
                            </Link>
                        </div>
                        <p className="text-xs text-neutral-400 mt-1" role="status">{shareStatus}</p>
                        <Link href={editHref} className="text-sm text-purple-300 hover:text-purple-200">
                            Edit birth details
                        </Link>
                    </div>
                </header>

                <TimingDetails input={input} response={response} chart={chart} />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-12">

                    {/* Main Insights */}
                    <section className="space-y-8">
                        <div className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                            <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-500 mb-4">Core Identity</h2>

                            <div className="mb-6">
                                <span className="text-2xl font-bold text-orange-400 block mb-1">Sun in {sun?.sign}</span>
                                <p className="text-neutral-300 leading-relaxed">
                                    {sun?.sign && getSignInterpretation(sun.sign)} {getPlanetInterpretation("Sun")}
                                </p>
                            </div>

                            <div className="mb-6">
                                <span className="text-2xl font-bold text-blue-400 block mb-1">Moon in {moon?.sign}</span>
                                <p className="text-neutral-300 leading-relaxed">
                                    {moon?.sign && getSignInterpretation(moon.sign)} {getPlanetInterpretation("Moon")}
                                </p>
                                <p className="mt-2 text-sm text-neutral-400">
                                    Moon illumination {(response.moonFraction * 100).toFixed(1)}%
                                </p>
                            </div>

                            <div>
                                <span className="text-2xl font-bold text-purple-400 block mb-1">Rising {rising.sign}</span>
                                <p className="text-neutral-300 leading-relaxed">
                                    {risingInterp}
                                </p>
                            </div>
                        </div>

                        <div className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                            <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-500 mb-4">Aspects</h2>
                            <div className="space-y-3">
                                {chart.aspects.map((a) => (
                                    <div key={`${a.planet1}-${a.planet2}`} className="flex flex-col border-b border-white/5 last:border-0 pb-2 mb-2">
                                        <span className="font-bold text-pink-200">{a.planet1} {a.type} {a.planet2}</span>
                                        <span className="text-xs text-neutral-400">Orb {a.orb.toFixed(2)}° · {getAspectInterpretation(a.type)}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>

                    {/* Tables */}
                    <section className="space-y-8">
                        <div className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                            <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-500 mb-4">Placements</h2>
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-neutral-500 border-b border-white/10">
                                        <th className="pb-2">Body</th>
                                        <th className="pb-2">Sign</th>
                                        <th className="pb-2 text-right">Deg</th>
                                        <th className="pb-2 text-right">House</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {chart.planets.map(p => (
                                        <tr key={p.name}>
                                            <th scope="row" className="py-2 text-left text-neutral-300 font-medium">
                                                {p.name}
                                                {p.speed < 0 && (
                                                    <span className="ml-1 text-purple-200" title="Retrograde">
                                                        <span aria-hidden="true">℞</span><span className="sr-only"> retrograde</span>
                                                    </span>
                                                )}
                                            </th>
                                            <td className="py-2 text-neutral-400">{p.sign}</td>
                                            <td className="py-2 text-neutral-500 text-right font-mono">{Math.floor(p.signDegree)}°</td>
                                            <td className="py-2 text-neutral-500 text-right">{p.house}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {nodePlacements && (
                            <div className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                                <h2 id="lunar-nodes-heading" className="text-xs font-bold uppercase tracking-widest text-neutral-500 mb-4">
                                    {nodePlacements.model === "mean" ? "Mean Lunar Nodes" : "True Lunar Nodes"}
                                </h2>
                                <table aria-labelledby="lunar-nodes-heading" className="w-full text-sm">
                                    <thead>
                                        <tr className="text-left text-neutral-500 border-b border-white/10">
                                            <th scope="col" className="pb-2">Node</th>
                                            <th scope="col" className="pb-2">Sign</th>
                                            <th scope="col" className="pb-2 text-right">Degree</th>
                                            <th scope="col" className="pb-2 text-right">House</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {(["north", "south"] as const).map((direction) => {
                                            const node = nodePlacements[direction];
                                            return (
                                                <tr key={direction}>
                                                    <th scope="row" className="py-2 text-left text-neutral-300 font-medium">
                                                        {direction === "north" ? "North Node" : "South Node"}
                                                    </th>
                                                    <td className="py-2 text-neutral-400">{node.sign}</td>
                                                    <td className="py-2 text-neutral-500 text-right font-mono">
                                                        {(Math.floor(node.signDegree * 100) / 100).toFixed(2)}°
                                                    </td>
                                                    <td className="py-2 text-neutral-500 text-right">{node.house}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {asteroids.length > 0 && (
                            <section className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                                <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-400 mb-4">
                                    Small bodies
                                </h2>
                                {asteroidPlacements.length > 0 && (
                                    <ul className="divide-y divide-white/10" aria-label="Small-body placements">
                                        {asteroidPlacements.map((asteroid) => (
                                            <li key={asteroid.name} className="flex items-center gap-3 py-2 text-sm">
                                                {asteroid.name === "Chiron" ? (
                                                    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-lg bg-purple-500/10 text-xl text-purple-200">
                                                        ⚷
                                                    </span>
                                                ) : (
                                                    <Image
                                                        src={asteroidAsset(asteroid.name, "webp")}
                                                        alt=""
                                                        width={44}
                                                        height={44}
                                                        className="size-11 rounded-lg object-cover"
                                                        unoptimized
                                                    />
                                                )}
                                                <div className="grow">
                                                    <div className="font-semibold text-neutral-200">{asteroid.name}</div>
                                                    <div className="text-neutral-400">
                                                        {asteroid.sign} {(Math.floor(asteroid.signDegree * 100) / 100).toFixed(2)}°
                                                    </div>
                                                </div>
                                                <div className="text-right text-neutral-400">
                                                    <div>House {asteroid.house}</div>
                                                    {asteroid.speed < 0 && <div className="text-purple-200">Retrograde</div>}
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {unavailableAsteroids.length > 0 && (
                                    <p className="mt-3 text-sm text-neutral-400">
                                        Positions unavailable for {unavailableAsteroids.join(", ")} in this chart.
                                    </p>
                                )}
                            </section>
                        )}

                        {fixedStars.length > 0 && (
                            <section className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                                <h2 id="fixed-stars-heading" className="text-xs font-bold uppercase tracking-widest text-neutral-400 mb-4">
                                    Fixed stars
                                </h2>
                                {starPlacements.length > 0 && (
                                    <PointPlacementTable headingId="fixed-stars-heading" pointLabel="Star" placements={starPlacements} />
                                )}
                                {unavailableFixedStars.length > 0 && (
                                    <p className="mt-3 text-sm text-neutral-400">
                                        Positions unavailable for {unavailableFixedStars.join(", ")} in this chart.
                                    </p>
                                )}
                            </section>
                        )}

                        {derivedPoints.length > 0 && (
                            <section className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                                <h2 id="derived-points-heading" className="text-xs font-bold uppercase tracking-widest text-neutral-400 mb-4">
                                    Calculated points
                                </h2>
                                {derivedPlacements.length > 0 && (
                                    <PointPlacementTable headingId="derived-points-heading" pointLabel="Point" placements={derivedPlacements} />
                                )}
                                {chart.partOfFortuneSect && (
                                    <p className="mt-3 text-sm text-neutral-400">
                                        Part of Fortune uses the {chart.partOfFortuneSect} formula.
                                    </p>
                                )}
                                {undefinedVertex && (
                                    <p className="mt-3 text-sm text-neutral-400">
                                        Vertex is undefined for this chart’s time and location.
                                    </p>
                                )}
                                {unavailableDerivedPoints.length > 0 && (
                                    <p className="mt-3 text-sm text-neutral-400">
                                        Positions unavailable for {unavailableDerivedPoints.map(({ label }) => label).join(", ")} in this chart.
                                    </p>
                                )}
                            </section>
                        )}

                        <div className="bg-neutral-900/50 p-6 rounded-2xl border border-white/5">
                            <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-500 mb-4">Houses ({houseLabel})</h2>
                            <dl className="grid grid-cols-2 gap-4 mb-4 text-sm">
                                <div>
                                    <dt className="text-neutral-500">Ascendant</dt>
                                    <dd>{rising.sign} {(Math.floor(rising.degree * 100) / 100).toFixed(2)}°</dd>
                                </div>
                                <div>
                                    <dt className="text-neutral-500">Midheaven</dt>
                                    <dd>{midheaven.sign} {(Math.floor(midheaven.degree * 100) / 100).toFixed(2)}°</dd>
                                </div>
                            </dl>
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-neutral-500 border-b border-white/10">
                                        <th className="pb-2">House</th>
                                        <th className="pb-2">Sign</th>
                                        <th className="pb-2 text-right">Degree</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {chart.houses.map(h => (
                                        <tr key={h.number}>
                                            <td className="py-2 text-neutral-300 font-medium">{h.number}</td>
                                            <td className="py-2 text-neutral-400">{h.sign}</td>
                                            <td className="py-2 text-neutral-500 text-right font-mono">{h.degree.toFixed(2)}°</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>

                </div>
            </div>
        </div>
    );
}

export default function ChartResultPage() {
    return (
        <Suspense fallback={<ChartLoading />}>
            <ChartResultContent />
        </Suspense>
    );
}
