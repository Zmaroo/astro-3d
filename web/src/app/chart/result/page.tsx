"use client";

import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { asteroidAsset, selectedAsteroidNames } from "@/lib/asteroids";
import { chartFromPositions, getZodiacSign, type ChartResult } from "@/lib/astrology";
import { DERIVED_POINTS, selectedDerivedPoints } from "@/lib/derivedPoints";
import { selectedFixedStarNames } from "@/lib/fixedStars";
import { getSignInterpretation, getPlanetInterpretation, getAspectInterpretation } from "@/lib/interpretation";
import {
    ECLIPTIC_FRAMES, HISTORICAL_DELTA_T_MODELS, HISTORICAL_TIME_SCALES, HOUSE_SYSTEMS, ZODIAC_MODES, appendNatalPoints, isEclipticFrame, isHistoricalCalendar,
    isHistoricalDateTime, isHistoricalDeltaTModel, isHistoricalScale, isHouseSystem, isLunarNodeModel, isZodiacMode,
    type EclipticFrame, type HistoricalDeltaTModel, type HistoricalScale, type HistoricalTime, type HouseSystem, type LunarNodeModel, type NatalApiError,
    type NatalChartResponse, type NatalPointSelection, type ZodiacMode,
} from "@/lib/natalChart";
import ChartTimingComparison from "./ChartTimingComparison";

type ChartTimeInput = { instant: string; timeZone: string } | {
    historical: HistoricalTime;
    deltaTModel: HistoricalDeltaTModel;
};

interface NatalChartInput extends NatalPointSelection {
    epoch: ChartTimeInput;
    latitude: number;
    longitude: number;
    houseSystem: HouseSystem;
    zodiac: ZodiacMode;
    eclipticFrame: EclipticFrame;
    lunarNodes?: LunarNodeModel;
}

type LoadState =
    | { status: "loading" }
    | { status: "ready"; response: NatalChartResponse; chart: ChartResult }
    | { status: "error"; error: NatalApiError };

const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

function isTimeZone(timeZone: string) {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        return !timeZone.startsWith("+") && !timeZone.startsWith("-");
    } catch {
        return false;
    }
}

function editChartLink(values: Record<string, string | null>, selection: NatalPointSelection) {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(values)) {
        if (value !== null) params.set(name, value);
    }
    const query = appendNatalPoints(params, selection).toString();
    return query ? `/chart?${query}` : "/chart";
}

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

function chartResultLink(input: NatalChartInput, epoch = input.epoch, houseSystem = input.houseSystem) {
    const params = new URLSearchParams({
        lat: String(input.latitude), lon: String(input.longitude), house: houseSystem, zodiac: input.zodiac,
    });
    if ("historical" in epoch) {
        params.set("historical", epoch.historical.dateTime);
        params.set("calendar", epoch.historical.calendar);
        params.set("scale", epoch.historical.scale);
        if (epoch.deltaTModel !== "de441-adjusted") params.set("deltaT", epoch.deltaTModel);
    } else {
        params.set("instant", epoch.instant);
        params.set("tz", epoch.timeZone);
    }
    if (input.lunarNodes) params.set("nodes", input.lunarNodes);
    if (input.eclipticFrame !== "standard") params.set("frame", input.eclipticFrame);
    return `/chart/result?${appendNatalPoints(params, input)}`;
}

function timeScaleLabel(scale: HistoricalScale) {
    return HISTORICAL_TIME_SCALES.find(({ id }) => id === scale)?.label;
}

function deltaTModelLabel(model: NatalChartResponse["deltaTModel"]) {
    if (model === "default") return "Engine default";
    return HISTORICAL_DELTA_T_MODELS.find(({ id }) => id === model)?.label;
}

function localDateTime(instant: string, timeZone: string) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    }).formatToParts(new Date(instant));
    const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${value.year.padStart(4, "0")}-${value.month}-${value.day}T${value.hour}:${value.minute}:${value.second}`;
}

function formatBirthTime(instant: string, timeZone: string) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "longOffset",
    }).format(new Date(instant));
}

function formatHistoricalBirthTime({ dateTime, calendar }: HistoricalTime) {
    const [date, time] = dateTime.split("T");
    const year = Number(date.slice(0, -6));
    const monthIndex = Number(date.slice(-5, -3)) - 1;
    const day = Number(date.slice(-2));
    const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" })
        .format(Date.UTC(2000, monthIndex));
    const eraYear = year <= 0 ? `${1 - year} BCE` : `${year} CE`;
    const calendarLabel = calendar === "gregorian" ? "proleptic Gregorian" : "Julian";
    return `${month} ${day}, ${eraYear} at ${time} (${calendarLabel})`;
}

function coordinate(value: string | null, limit: number) {
    if (!value?.trim()) return null;
    const number = Number(value);
    return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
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
    const alternatives = timingSensitivity?.alternatives ?? [];
    const epoch = input.epoch;
    const houseLabel = HOUSE_SYSTEMS.find(({ id }) => id === input.houseSystem)?.label;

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
            {timingSensitivity && alternatives.length === 0 && (
                <p className="mt-3 text-sm text-neutral-400">The available ΔT models agree at this date.</p>
            )}
            {"historical" in epoch && alternatives.length > 0 && (
                <div className="mt-5 space-y-4">
                    <div>
                        <h3 className="font-semibold text-neutral-200">Compare timing assumptions</h3>
                        <p className="mt-1 text-sm text-neutral-400">
                            The comparison flags Ascendant sign changes, Ascendant shifts of at least 1°, and changes in house placement or point availability.
                        </p>
                    </div>
                    {alternatives.map((alternative) => {
                        const key = `${alternative.scale}-${alternative.deltaTModel}`;
                        const label = `${timeScaleLabel(alternative.scale)} · ${deltaTModelLabel(alternative.deltaTModel)}`;
                        const alternativeEpoch = {
                            historical: { ...epoch.historical, scale: alternative.scale },
                            deltaTModel: alternative.deltaTModel,
                        };
                        if (alternative.status === "unavailable") {
                            return (
                                <div key={key} className="space-y-2 border-t border-white/10 pt-4">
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
                            <ChartTimingComparison key={key} current={chart} alternative={{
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
                    })}
                </div>
            )}
        </section>
    );
}

function availableHouseAlternatives(houseSystem: HouseSystem) {
    return HOUSE_SYSTEMS.filter(({ id }) => id !== houseSystem && (id === "porphyry" || id === "whole-sign"));
}

function ChartResultContent() {
    const params = useSearchParams();
    const instant = params.get("instant");
    const timeZone = params.get("tz");
    const historical = params.get("historical");
    const calendar = params.get("calendar");
    const scale = params.get("scale");
    const deltaT = params.get("deltaT");
    const deltaTModel = deltaT ?? "de441-adjusted";
    const lat = params.get("lat");
    const lon = params.get("lon");
    const houseSystem = params.get("house");
    const zodiac = params.get("zodiac") ?? "tropical";
    const frame = params.get("frame");
    const eclipticFrame = frame ?? "standard";
    const nodes = params.get("nodes");
    const selection = {
        asteroids: selectedAsteroidNames(params),
        fixedStars: selectedFixedStarNames(params),
        derivedPoints: selectedDerivedPoints(params),
    };
    const legacyDate = params.get("date");
    const editValues = { date: legacyDate, tz: timeZone, historical, calendar, scale, deltaT, lat, lon, house: houseSystem, zodiac, frame, nodes };
    const editHref = editChartLink(editValues, selection);

    let epoch: ChartTimeInput;
    if (!isHistoricalDeltaTModel(deltaTModel) || (deltaT !== null && historical === null)) {
        return (
            <ChartError
                message="This link has an invalid ΔT setting. Choose an Earth rotation model under Historical date."
                editHref={editChartLink({ ...editValues, deltaT: null }, selection)}
            />
        );
    }
    if (historical !== null) {
        if (instant !== null || !isHistoricalDateTime(historical) || !isHistoricalCalendar(calendar) || !isHistoricalScale(scale)) {
            return <ChartError message="This link needs one historical date and time, calendar, and time scale." editHref={editHref} />;
        }
        epoch = { historical: { dateTime: historical, calendar, scale }, deltaTModel };
    } else {
        if (!instant && legacyDate) {
            return <ChartError message="This link needs a birthplace time zone. Open the birth details and choose the zone to calculate the chart." editHref={editHref} />;
        }
        if (!instant || !UTC_INSTANT.test(instant) || !Number.isFinite(Date.parse(instant)) || !timeZone || !isTimeZone(timeZone)) {
            return <ChartError message="This link needs a valid birth time and birthplace time zone." editHref={editHref} />;
        }
        epoch = { instant, timeZone };
        editValues.date = localDateTime(instant, timeZone);
    }

    const latitude = coordinate(lat, 90);
    const longitude = coordinate(lon, 180);
    if (latitude === null || longitude === null || !isHouseSystem(houseSystem)) {
        return <ChartError message="This link needs valid coordinates and a house system." editHref={editChartLink(editValues, selection)} />;
    }
    if (!isZodiacMode(zodiac)) {
        return (
            <ChartError
                message="This link has an invalid zodiac. Choose Tropical, Lahiri, or Fagan–Bradley in the birth details."
                editHref={editChartLink({ ...editValues, zodiac: null }, selection)}
            />
        );
    }
    if (!isEclipticFrame(eclipticFrame) || (eclipticFrame === "vondrak" && !("historical" in epoch))) {
        return (
            <ChartError
                message="This link has an invalid ecliptic frame. Choose a frame under Historical date in the birth details."
                editHref={editChartLink({ ...editValues, frame: null }, selection)}
            />
        );
    }
    if (nodes !== null && !isLunarNodeModel(nodes)) {
        return (
            <ChartError
                message="This link has an invalid lunar node setting. Choose Off, Mean, or True in the birth details."
                editHref={editChartLink({ ...editValues, nodes: null }, selection)}
            />
        );
    }

    return (
        <NatalChart
            key={JSON.stringify([epoch, latitude, longitude, houseSystem, zodiac, eclipticFrame, nodes, selection])}
            input={{ epoch, latitude, longitude, houseSystem, zodiac, eclipticFrame, lunarNodes: nodes ?? undefined, ...selection }}
            editHref={editChartLink(editValues, selection)}
        />
    );
}

function NatalChart({ input, editHref }: { input: NatalChartInput; editHref: string }) {
    const { epoch, latitude, longitude, houseSystem, zodiac, eclipticFrame, lunarNodes, asteroids, fixedStars, derivedPoints } = input;
    const [load, setLoad] = useState<LoadState>({ status: "loading" });
    const [shareStatus, setShareStatus] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        async function fetchChart() {
            try {
                const result = await fetch("/api/natal/chart", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        ...("historical" in epoch
                            ? { historical: epoch.historical, deltaTModel: epoch.deltaTModel }
                            : { instant: epoch.instant }),
                        latitude, longitude, houseSystem, zodiac, lunarNodes, includeSpeeds: true,
                        ...(eclipticFrame !== "standard" ? { eclipticFrame } : {}),
                        ...(asteroids.length ? { asteroids } : {}),
                        ...(fixedStars.length ? { fixedStars } : {}),
                        ...(derivedPoints.length ? { derivedPoints } : {}),
                    }),
                    signal: controller.signal,
                });
                const data: NatalChartResponse | NatalApiError = await result.json();
                if (controller.signal.aborted) return;
                if ("code" in data) {
                    setLoad({ status: "error", error: data });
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
    }, [epoch, latitude, longitude, houseSystem, zodiac, eclipticFrame, lunarNodes, asteroids, fixedStars, derivedPoints]);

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
            ? availableHouseAlternatives(houseSystem).map(({ id, label }) => ({
                label: `Use ${label}`, href: chartResultLink(input, epoch, id),
            }))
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
                <header className="mb-12 flex justify-between items-end border-b border-white/20 pb-6">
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
                        <div className="space-x-4">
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
