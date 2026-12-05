"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { BirthplaceSearch } from "@/components/natal/BirthplaceSearch";
import { NATAL_SMALL_BODY_NAMES, selectedAsteroidNames, type NatalSmallBodyName } from "@/lib/asteroids";
import { DERIVED_POINTS, selectedDerivedPoints, type DerivedPointId } from "@/lib/derivedPoints";
import { FIXED_STAR_NAMES, selectedFixedStarNames, type FixedStarName } from "@/lib/fixedStars";
import {
    ECLIPTIC_FRAMES, HISTORICAL_DELTA_T_MODELS, HISTORICAL_TIME_SCALES, HOUSE_SYSTEMS, MAX_HISTORICAL_WINDOW_MINUTES, NATAL_OBSERVERS, POSITION_MODES,
    ZODIAC_MODES, appendNatalPoints, appendNatalPositionSettings, isEclipticFrame, isHistoricalCalendar,
    isHistoricalDateTime, isHistoricalDeltaTModel, isHistoricalScale, isHouseSystem, isLunarNodeModel,
    isObserver, isPositionMode, isZodiacMode, parseHistoricalTimeWindow,
    type BirthTimeChoice, type HistoricalCalendar, type HistoricalScale, type LunarNodeModel, type TimeOccurrence,
} from "@/lib/natalChart";

const inputClass = "w-full bg-black border border-neutral-700 rounded px-4 py-2 text-white focus:outline-none focus:border-purple-500";
const labelClass = "block text-sm font-bold mb-2 text-neutral-400";

function isTimeChoice(value: unknown): value is BirthTimeChoice {
    return typeof value === "object" && value !== null
        && "occurrence" in value && (value.occurrence === "earlier" || value.occurrence === "later")
        && "instant" in value && typeof value.instant === "string"
        && "offset" in value && typeof value.offset === "string";
}

function BirthChartForm({ params }: { params: URLSearchParams }) {
    const router = useRouter();
    const [date, setDate] = useState(params.get("date") ?? "");
    const [timeZone, setTimeZone] = useState(params.get("tz") ?? "");
    const [isHistorical, setIsHistorical] = useState(params.has("historical"));
    const [historicalDate, setHistoricalDate] = useState(params.get("historical") ?? "");
    const requestedCalendar = params.get("calendar");
    const [calendar, setCalendar] = useState<HistoricalCalendar>(
        isHistoricalCalendar(requestedCalendar) ? requestedCalendar : "gregorian",
    );
    const requestedScale = params.get("scale");
    const [scale, setScale] = useState<HistoricalScale>(
        isHistoricalScale(requestedScale) ? requestedScale : "ut1",
    );
    const [compareHistorical, setCompareHistorical] = useState(params.get("compareHistorical") ?? "");
    const requestedComparisonScale = params.get("compareScale");
    const [compareScale, setCompareScale] = useState<HistoricalScale | "">(
        isHistoricalScale(requestedComparisonScale) ? requestedComparisonScale : "",
    );
    const [earlierMinutes, setEarlierMinutes] = useState(params.get("earlierMinutes") ?? "");
    const [laterMinutes, setLaterMinutes] = useState(params.get("laterMinutes") ?? "");
    const requestedDeltaT = params.get("deltaT");
    const [deltaTModel, setDeltaTModel] = useState(isHistoricalDeltaTModel(requestedDeltaT) ? requestedDeltaT : "de441-adjusted");
    const requestedFrame = params.get("frame");
    const [eclipticFrame, setEclipticFrame] = useState(isEclipticFrame(requestedFrame) ? requestedFrame : "standard");
    const [lat, setLat] = useState(params.get("lat") ?? "");
    const [lon, setLon] = useState(params.get("lon") ?? "");
    const [appliedPlace, setAppliedPlace] = useState("");
    const requestedHouse = params.get("house") ?? "";
    const [house, setHouse] = useState(isHouseSystem(requestedHouse) ? requestedHouse : "placidus");
    const requestedZodiac = params.get("zodiac");
    const [zodiac, setZodiac] = useState(isZodiacMode(requestedZodiac) ? requestedZodiac : "tropical");
    const requestedPosition = params.get("position");
    const requestedObserver = params.get("observer");
    const [positionMode, setPositionMode] = useState(isPositionMode(requestedPosition) ? requestedPosition : "apparent");
    const [observer, setObserver] = useState(isObserver(requestedObserver) ? requestedObserver : "geocentric");
    const [elevation, setElevation] = useState(params.get("elevation") ?? "");
    const requestedNodes = params.get("nodes");
    const [nodes, setNodes] = useState<LunarNodeModel | "">(
        isLunarNodeModel(requestedNodes) ? requestedNodes : "",
    );
    const [asteroids, setAsteroids] = useState<NatalSmallBodyName[]>(() => selectedAsteroidNames(params));
    const [fixedStars, setFixedStars] = useState<FixedStarName[]>(() => selectedFixedStarNames(params));
    const [derivedPoints, setDerivedPoints] = useState<DerivedPointId[]>(() => selectedDerivedPoints(params));
    const [timeZones, setTimeZones] = useState(["UTC"]);
    const [choices, setChoices] = useState<BirthTimeChoice[]>([]);
    const [occurrence, setOccurrence] = useState<TimeOccurrence>();
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    function clearTimeResolution() {
        setChoices([]);
        setOccurrence(undefined);
        setError("");
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const latitude = Number(lat);
        const longitude = Number(lon);
        if (lat.trim() === "" || lon.trim() === "" || !Number.isFinite(latitude)
            || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
            setError("Enter a latitude from −90 to 90 and a longitude from −180 to 180.");
            return;
        }
        const elevationM = observer === "topocentric" ? Number(elevation) : 0;
        if (!Number.isFinite(elevationM)) {
            setError("Enter a valid elevation in meters.");
            return;
        }

        function openChart(timeInput: Record<string, string>) {
            const query = new URLSearchParams({
                ...timeInput,
                lat: String(latitude),
                lon: String(longitude),
                house,
                zodiac,
            });
            if (nodes) query.set("nodes", nodes);
            if (isHistorical) {
                if (eclipticFrame !== "standard") query.set("frame", eclipticFrame);
                if (deltaTModel !== "de441-adjusted") query.set("deltaT", deltaTModel);
            }
            appendNatalPositionSettings(query, { positionMode, observer, elevationM });
            router.push(`/chart/result?${appendNatalPoints(query, { asteroids, fixedStars, derivedPoints })}`);
        }

        if (isHistorical) {
            const dateTime = historicalDate.trim();
            if (!isHistoricalDateTime(dateTime)) {
                setError("Enter a historical date and time in the format shown.");
                return;
            }
            const alternate = compareHistorical.trim();
            if (alternate && !isHistoricalDateTime(alternate)) {
                setError("Enter the alternate date and time in the same format as the primary reading.");
                return;
            }
            const window = parseHistoricalTimeWindow(earlierMinutes || null, laterMinutes || null);
            if ((earlierMinutes || laterMinutes) && !window) {
                setError("Enter at least one positive time window limit. Each side can be up to 720 minutes.");
                return;
            }
            setError("");
            openChart({
                historical: dateTime,
                calendar,
                scale,
                ...(alternate ? { compareHistorical: alternate, compareScale: compareScale || scale } : {}),
                ...(window ? { earlierMinutes: String(window.earlierMinutes), laterMinutes: String(window.laterMinutes) } : {}),
            });
            return;
        }

        const birthplaceZone = timeZone.trim();
        if (birthplaceZone === "") {
            setError("Enter the time zone at the birthplace.");
            return;
        }

        setError("");
        setLoading(true);
        try {
            const response = await fetch("/api/natal/resolve-time", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ localTime: date, timeZone: birthplaceZone, occurrence }),
            });
            const result: unknown = await response.json();
            if (typeof result !== "object" || result === null) {
                throw new Error("Invalid time resolution response.");
            }

            if (response.status === 409 && "code" in result && result.code === "ambiguous_time"
                && "choices" in result && Array.isArray(result.choices)) {
                const timeChoices = result.choices.filter(isTimeChoice);
                if (timeChoices.length === 2) {
                    setChoices(timeChoices);
                    setOccurrence(undefined);
                    return;
                }
            }
            if (!response.ok) {
                const message = "message" in result && typeof result.message === "string"
                    ? result.message : "Could not resolve the birth time. Check the date and time zone.";
                setError(message);
                return;
            }
            if (!("instant" in result) || typeof result.instant !== "string") {
                throw new Error("The chart service did not return a birth instant.");
            }

            openChart({ instant: result.instant, tz: birthplaceZone });
        } catch {
            setError("Could not reach the chart service. Try again in a moment.");
        } finally {
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} aria-busy={loading}>
            <fieldset className="space-y-6" disabled={loading}>
                <div>
                    <label htmlFor="birth-time-input" className={labelClass}>Time input</label>
                    <select
                        id="birth-time-input"
                        value={isHistorical ? "historical" : "birthplace"}
                        onChange={(event) => {
                            setIsHistorical(event.target.value === "historical");
                            clearTimeResolution();
                        }}
                        className={inputClass}
                    >
                        <option value="birthplace">Local birth time</option>
                        <option value="historical">Historical date</option>
                    </select>
                </div>

                <BirthplaceSearch
                    appliedLabel={appliedPlace}
                    onSelect={(place) => {
                        setLat(String(place.latitude));
                        setLon(String(place.longitude));
                        setTimeZone(place.timeZone);
                        setAppliedPlace(place.label);
                        clearTimeResolution();
                    }}
                />

                {isHistorical ? (
                    <>
                        <div>
                            <label htmlFor="historical-date" className={labelClass}>Historical date and time</label>
                            <input
                                id="historical-date"
                                name="historical"
                                type="text"
                                placeholder="1500-07-01T12:00"
                                aria-describedby="historical-date-help"
                                autoComplete="off"
                                spellCheck={false}
                                required
                                value={historicalDate}
                                onChange={(event) => {
                                    setHistoricalDate(event.target.value);
                                    setError("");
                                }}
                                className={inputClass}
                            />
                            <p id="historical-date-help" className="mt-2 text-sm text-neutral-400">
                                Use YYYY-MM-DDTHH:mm. Year 0000 is 1 BCE and -1999 is 2000 BCE.
                                The extended DE441 kernel is required for dates before 702 BCE.
                            </p>
                        </div>
                        <div className="grid gap-4">
                            <div>
                                <label htmlFor="historical-calendar" className={labelClass}>Calendar</label>
                                <select
                                    id="historical-calendar"
                                    name="calendar"
                                    value={calendar}
                                    onChange={(event) => {
                                        if (isHistoricalCalendar(event.target.value)) setCalendar(event.target.value);
                                    }}
                                    className={inputClass}
                                >
                                    <option value="gregorian">Proleptic Gregorian</option>
                                    <option value="julian">Julian</option>
                                </select>
                            </div>
                            <div>
                                <label htmlFor="historical-scale" className={labelClass}>Recorded time convention</label>
                                <select
                                    id="historical-scale"
                                    name="scale"
                                    value={scale}
                                    aria-describedby="historical-scale-help"
                                    onChange={(event) => {
                                        if (isHistoricalScale(event.target.value)) setScale(event.target.value);
                                    }}
                                    className={inputClass}
                                >
                                    {HISTORICAL_TIME_SCALES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                                </select>
                                <p id="historical-scale-help" className="mt-2 text-sm text-neutral-400">
                                    Mean solar time follows an average Sun. Apparent solar time is what a sundial reads.
                                    The chart uses the entered longitude to compare both local conventions.
                                </p>
                            </div>
                            <fieldset className="space-y-3 rounded border border-neutral-700 px-3 pb-3">
                                <legend className="px-1 text-sm font-bold text-neutral-300">Compare recorded times (optional)</legend>
                                <div>
                                    <label htmlFor="compare-historical-date" className={labelClass}>Alternate recorded date and time</label>
                                    <input
                                        id="compare-historical-date"
                                        name="compareHistorical"
                                        type="text"
                                        placeholder="1500-07-01T12:05"
                                        aria-describedby="compare-historical-help"
                                        autoComplete="off"
                                        spellCheck={false}
                                        value={compareHistorical}
                                        onChange={(event) => {
                                            setCompareHistorical(event.target.value);
                                            setError("");
                                        }}
                                        className={inputClass}
                                    />
                                    <p id="compare-historical-help" className="mt-2 text-sm text-neutral-400">
                                        Use the same date format. Both readings use the chart’s calendar, location, and ΔT model.
                                    </p>
                                </div>
                                <div>
                                    <label htmlFor="compare-historical-scale" className={labelClass}>Alternate time convention</label>
                                    <select
                                        id="compare-historical-scale"
                                        name="compareScale"
                                        value={compareScale}
                                        onChange={(event) => {
                                            const selected = event.target.value;
                                            setCompareScale(isHistoricalScale(selected) ? selected : "");
                                        }}
                                        className={inputClass}
                                    >
                                        <option value="">Same as primary reading</option>
                                        {HISTORICAL_TIME_SCALES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                                    </select>
                                </div>
                            </fieldset>
                            <fieldset className="space-y-3 rounded border border-neutral-700 px-3 pb-3">
                                <legend className="px-1 text-sm font-bold text-neutral-300">Historical time window (optional)</legend>
                                <p id="historical-window-help" className="text-sm text-neutral-400">
                                    Sample plausible times around the primary reading in its recorded time convention.
                                    Use up to {MAX_HISTORICAL_WINDOW_MINUTES} minutes on either side. Leave both blank to skip.
                                </p>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                        <label htmlFor="historical-window-earlier" className={labelClass}>Minutes earlier</label>
                                        <input
                                            id="historical-window-earlier"
                                            name="earlierMinutes"
                                            type="number"
                                            min="0"
                                            max={MAX_HISTORICAL_WINDOW_MINUTES}
                                            step="any"
                                            placeholder="0"
                                            aria-describedby="historical-window-help"
                                            value={earlierMinutes}
                                            onChange={(event) => {
                                                setEarlierMinutes(event.target.value);
                                                setError("");
                                            }}
                                            className={inputClass}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="historical-window-later" className={labelClass}>Minutes later</label>
                                        <input
                                            id="historical-window-later"
                                            name="laterMinutes"
                                            type="number"
                                            min="0"
                                            max={MAX_HISTORICAL_WINDOW_MINUTES}
                                            step="any"
                                            placeholder="0"
                                            aria-describedby="historical-window-help"
                                            value={laterMinutes}
                                            onChange={(event) => {
                                                setLaterMinutes(event.target.value);
                                                setError("");
                                            }}
                                            className={inputClass}
                                        />
                                    </div>
                                </div>
                            </fieldset>
                            <div>
                                <label htmlFor="historical-delta-t" className={labelClass}>Earth rotation (ΔT)</label>
                                <select
                                    id="historical-delta-t"
                                    name="deltaT"
                                    value={deltaTModel}
                                    aria-describedby="historical-delta-t-help"
                                    onChange={(event) => {
                                        if (isHistoricalDeltaTModel(event.target.value)) setDeltaTModel(event.target.value);
                                    }}
                                    className={inputClass}
                                >
                                    {HISTORICAL_DELTA_T_MODELS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                                </select>
                                <p id="historical-delta-t-help" className="mt-2 text-sm text-neutral-400">
                                    ΔT estimates the link between Earth rotation and Terrestrial Time. Ancient compatibility uses the
                                    Horizons-based estimate for the earliest dates. The choice can shift the Ascendant and houses.
                                </p>
                            </div>
                            <div>
                                <label htmlFor="historical-frame" className={labelClass}>Ecliptic frame</label>
                                <select
                                    id="historical-frame"
                                    name="frame"
                                    value={eclipticFrame}
                                    aria-describedby="historical-frame-help"
                                    onChange={(event) => {
                                        if (isEclipticFrame(event.target.value)) setEclipticFrame(event.target.value);
                                    }}
                                    className={inputClass}
                                >
                                    {ECLIPTIC_FRAMES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                                </select>
                                <p id="historical-frame-help" className="mt-2 text-sm text-neutral-400">
                                    Vondrák models how the equinox and ecliptic change over thousands of years.
                                    Positions close to a sign or house boundary may change placement.
                                </p>
                            </div>
                        </div>
                    </>
                ) : (
                    <>
                        <div>
                            <label htmlFor="birth-date" className={labelClass}>Birth date and time</label>
                            <input
                                id="birth-date"
                                name="date"
                                type="datetime-local"
                                step="1"
                                required
                                value={date}
                                onChange={(event) => {
                                    setDate(event.target.value);
                                    clearTimeResolution();
                                }}
                                className={inputClass}
                            />
                        </div>

                        <div>
                            <label htmlFor="birth-time-zone" className={labelClass}>Birthplace time zone</label>
                            <input
                                id="birth-time-zone"
                                name="timeZone"
                                list="birth-time-zones"
                                placeholder="America/Denver"
                                aria-describedby="birth-time-zone-help"
                                autoComplete="off"
                                spellCheck={false}
                                required
                                value={timeZone}
                                onFocus={() => {
                                    if (timeZones.length === 1 && typeof Intl.supportedValuesOf === "function") {
                                        setTimeZones(["UTC", ...Intl.supportedValuesOf("timeZone")]);
                                    }
                                }}
                                onChange={(event) => {
                                    setTimeZone(event.target.value);
                                    setAppliedPlace("");
                                    clearTimeResolution();
                                }}
                                className={inputClass}
                            />
                            <datalist id="birth-time-zones">
                                {timeZones.map((zone) => <option key={zone} value={zone} />)}
                            </datalist>
                            <p id="birth-time-zone-help" className="mt-2 text-sm text-neutral-400">
                                Enter the local time and time zone at the birthplace.
                            </p>
                        </div>

                        {choices.length > 0 && (
                            <fieldset className="rounded border border-purple-400/40 p-4">
                                <legend className="px-1 text-sm font-bold text-purple-200">This local time occurred twice</legend>
                                <div className="space-y-3">
                                    {choices.map((choice) => (
                                        <label key={choice.occurrence} className="flex items-center gap-2 text-sm">
                                            <input
                                                type="radio"
                                                name="occurrence"
                                                value={choice.occurrence}
                                                checked={occurrence === choice.occurrence}
                                                onChange={() => setOccurrence(choice.occurrence)}
                                                required
                                            />
                                            {choice.occurrence === "earlier" ? "Earlier" : "Later"} occurrence ({choice.offset})
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                        )}
                    </>
                )}

                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="birth-latitude" className={labelClass}>Latitude</label>
                        <input
                            id="birth-latitude"
                            name="lat"
                            type="number"
                            min="-90"
                            max="90"
                            step="any"
                            required
                            value={lat}
                            onChange={(event) => {
                                setLat(event.target.value);
                                setAppliedPlace("");
                            }}
                            className={inputClass}
                        />
                    </div>
                    <div>
                        <label htmlFor="birth-longitude" className={labelClass}>Longitude</label>
                        <input
                            id="birth-longitude"
                            name="lon"
                            type="number"
                            min="-180"
                            max="180"
                            step="any"
                            required
                            value={lon}
                            onChange={(event) => {
                                setLon(event.target.value);
                                setAppliedPlace("");
                            }}
                            className={inputClass}
                        />
                    </div>
                </div>

                <div>
                    <label htmlFor="birth-house-system" className={labelClass}>House system</label>
                    <select
                        id="birth-house-system"
                        name="house"
                        value={house}
                        onChange={(event) => {
                            const selected = event.target.value;
                            if (isHouseSystem(selected)) setHouse(selected);
                        }}
                        className={inputClass}
                    >
                        {HOUSE_SYSTEMS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                    </select>
                </div>

                <div>
                    <label htmlFor="birth-zodiac" className={labelClass}>Zodiac</label>
                    <select
                        id="birth-zodiac"
                        name="zodiac"
                        value={zodiac}
                        onChange={(event) => {
                            const selected = event.target.value;
                            if (isZodiacMode(selected)) setZodiac(selected);
                        }}
                        className={inputClass}
                    >
                        {ZODIAC_MODES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                    </select>
                </div>

                <details
                    className="rounded border border-neutral-700 bg-black px-4 py-3"
                    open={requestedPosition === "geometric" || requestedObserver === "topocentric"}
                >
                    <summary className="cursor-pointer rounded text-sm font-bold text-purple-300 hover:text-purple-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-400">
                        Position settings
                    </summary>
                    <div className="mt-4 space-y-4">
                        <div>
                            <label htmlFor="birth-position-mode" className={labelClass}>Position calculation</label>
                            <select
                                id="birth-position-mode"
                                name="position"
                                value={positionMode}
                                aria-describedby="birth-position-help"
                                onChange={(event) => {
                                    if (isPositionMode(event.target.value)) setPositionMode(event.target.value);
                                }}
                                className={inputClass}
                            >
                                {POSITION_MODES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                            </select>
                            <p id="birth-position-help" className="mt-2 text-sm text-neutral-400">
                                Apparent positions include light travel time and other viewing corrections. Geometric positions use the bodies at the same instant.
                            </p>
                        </div>
                        <div>
                            <label htmlFor="birth-observer" className={labelClass}>Observer</label>
                            <select
                                id="birth-observer"
                                name="observer"
                                value={observer}
                                aria-describedby="birth-observer-help"
                                onChange={(event) => {
                                    if (isObserver(event.target.value)) setObserver(event.target.value);
                                }}
                                className={inputClass}
                            >
                                {NATAL_OBSERVERS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                            </select>
                            <p id="birth-observer-help" className="mt-2 text-sm text-neutral-400">
                                Geocentric uses Earth&apos;s center. Topocentric uses the birthplace and can shift the Moon&apos;s placement.
                            </p>
                        </div>
                        {observer === "topocentric" && (
                            <div>
                                <label htmlFor="birth-elevation" className={labelClass}>Elevation (meters)</label>
                                <input
                                    id="birth-elevation"
                                    name="elevation"
                                    type="number"
                                    step="any"
                                    placeholder="0"
                                    value={elevation}
                                    aria-describedby="birth-elevation-help"
                                    onChange={(event) => setElevation(event.target.value)}
                                    className={inputClass}
                                />
                                <p id="birth-elevation-help" className="mt-2 text-sm text-neutral-400">
                                    Height above the WGS84 ellipsoid. Leave blank to use 0 m.
                                </p>
                            </div>
                        )}
                    </div>
                </details>

                <div>
                    <label htmlFor="birth-lunar-nodes" className={labelClass}>Lunar nodes (optional)</label>
                    <select
                        id="birth-lunar-nodes"
                        name="nodes"
                        value={nodes}
                        onChange={(event) => {
                            const selected = event.target.value;
                            setNodes(isLunarNodeModel(selected) ? selected : "");
                        }}
                        className={inputClass}
                    >
                        <option value="">Off</option>
                        <option value="mean">Mean nodes</option>
                        <option value="true">True nodes</option>
                    </select>
                    <details className="mt-2 text-sm text-neutral-400">
                        <summary className="cursor-pointer rounded text-purple-300 hover:text-purple-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-400">
                            What are lunar nodes?
                        </summary>
                        <div className="mt-2 space-y-2">
                            <p>The North and South Nodes are opposite points where the Moon&apos;s orbit crosses the plane of Earth&apos;s orbit.</p>
                            <p><strong className="text-neutral-200">Mean nodes</strong> smooth out short-term changes in the Moon&apos;s orbit.</p>
                            <p><strong className="text-neutral-200">True nodes</strong> use the Moon&apos;s orbital plane at the time of birth.</p>
                        </div>
                    </details>
                </div>

                <fieldset>
                    <legend className={labelClass}>Calculated points (optional)</legend>
                    <div className="space-y-2">
                        {DERIVED_POINTS.map(({ id, label, description }) => (
                            <div key={id} className="rounded border border-neutral-700 bg-black p-3">
                                <label className="flex cursor-pointer items-center gap-2 text-sm">
                                    <input
                                        type="checkbox"
                                        name="derivedPoint"
                                        value={id}
                                        checked={derivedPoints.includes(id)}
                                        aria-describedby={`derived-point-${id}-description`}
                                        onChange={(event) => {
                                            const { checked } = event.target;
                                            setDerivedPoints((selected) => checked
                                                ? [...selected, id]
                                                : selected.filter((candidate) => candidate !== id));
                                        }}
                                        className="accent-purple-500"
                                    />
                                    {label}
                                </label>
                                <p id={`derived-point-${id}-description`} className="ml-5 mt-1 text-xs text-neutral-400">
                                    {description}
                                </p>
                            </div>
                        ))}
                    </div>
                </fieldset>

                <fieldset>
                    <legend className={labelClass}>Small bodies (optional)</legend>
                    <div className="grid grid-cols-2 gap-2">
                        {NATAL_SMALL_BODY_NAMES.map((name) => (
                            <label key={name} className="flex cursor-pointer items-center gap-2 rounded border border-neutral-700 bg-black px-3 py-2 text-sm">
                                <input
                                    type="checkbox"
                                    name="asteroid"
                                    value={name}
                                    checked={asteroids.includes(name)}
                                    onChange={(event) => {
                                        const { checked } = event.target;
                                        setAsteroids((selected) => NATAL_SMALL_BODY_NAMES.filter(
                                            (candidate) => candidate === name ? checked : selected.includes(candidate),
                                        ));
                                    }}
                                    className="accent-purple-500"
                                />
                                {name}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <fieldset>
                    <legend className={labelClass}>Fixed stars (optional)</legend>
                    <div className="grid grid-cols-2 gap-2">
                        {FIXED_STAR_NAMES.map((name) => (
                            <label key={name} className="flex cursor-pointer items-center gap-2 rounded border border-neutral-700 bg-black px-3 py-2 text-sm">
                                <input
                                    type="checkbox"
                                    name="fixedStar"
                                    value={name}
                                    checked={fixedStars.includes(name)}
                                    onChange={(event) => {
                                        const { checked } = event.target;
                                        setFixedStars((selected) => FIXED_STAR_NAMES.filter(
                                            (candidate) => candidate === name ? checked : selected.includes(candidate),
                                        ));
                                    }}
                                    className="accent-purple-500"
                                />
                                {name}
                            </label>
                        ))}
                    </div>
                </fieldset>

                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <button
                    type="submit"
                    disabled={!isHistorical && choices.length > 0 && occurrence === undefined}
                    className="w-full py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                    {loading ? "Resolving birth time…" : "Generate Chart"}
                </button>
            </fieldset>
        </form>
    );
}

function BirthChartFormFromLink() {
    const query = useSearchParams().toString();
    return <BirthChartForm key={query} params={new URLSearchParams(query)} />;
}

export default function ChartFormPage() {
    return (
        <div className="min-h-screen bg-black text-white p-8 flex flex-col items-center justify-center">
            <div className="max-w-md w-full bg-neutral-900 p-8 rounded-2xl border border-white/10 shadow-2xl">
                <h1 className="text-3xl font-bold mb-6 bg-gradient-to-r from-purple-400 to-pink-300 bg-clip-text text-transparent">
                    Create Birth Chart
                </h1>

                <Suspense fallback={<p role="status" className="text-sm text-neutral-400">Loading birth chart form…</p>}>
                    <BirthChartFormFromLink />
                </Suspense>

                <div className="mt-6 text-center">
                    <Link href="/" className="text-sm text-neutral-500 hover:text-white transition-colors">← Back to Cosmos</Link>
                </div>
            </div>
        </div>
    );
}
