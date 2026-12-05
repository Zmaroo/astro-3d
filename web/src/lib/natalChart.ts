import type { PlanetName } from "./ephemeris";
import { appendAsteroids, type NatalSmallBodyName, type NatalSmallBodyPositions } from "./asteroids";
import type { FixedStarLongitudes, FixedStarName } from "./fixedStars";
import type { DerivedPointId, DerivedPointLongitudes, FortuneSect } from "./derivedPoints";

export interface NatalPointSelection {
    asteroids: readonly NatalSmallBodyName[];
    fixedStars: readonly FixedStarName[];
    derivedPoints: readonly DerivedPointId[];
}

export function appendNatalPoints(query: URLSearchParams, selection: NatalPointSelection) {
    appendAsteroids(query, selection.asteroids);
    for (const name of selection.fixedStars) query.append("fixedStar", name);
    for (const id of selection.derivedPoints) query.append("derivedPoint", id);
    return query;
}

export const HOUSE_SYSTEMS = [
    { id: "placidus", label: "Placidus" },
    { id: "equal", label: "Equal" },
    { id: "equal-mc", label: "Equal MC" },
    { id: "vehlow", label: "Vehlow" },
    { id: "whole-sign", label: "Whole Sign" },
    { id: "porphyry", label: "Porphyry" },
    { id: "sripati", label: "Sripati" },
    { id: "alcabitius", label: "Alcabitius" },
    { id: "koch", label: "Koch" },
    { id: "regiomontanus", label: "Regiomontanus" },
    { id: "campanus", label: "Campanus" },
] as const;

export type HouseSystem = typeof HOUSE_SYSTEMS[number]["id"];

export function isHouseSystem(value: unknown): value is HouseSystem {
    return HOUSE_SYSTEMS.some(({ id }) => id === value);
}

export const ZODIAC_MODES = [
    { id: "tropical", label: "Tropical" },
    { id: "lahiri", label: "Lahiri sidereal" },
    { id: "fagan-bradley", label: "Fagan–Bradley sidereal" },
] as const;

export type ZodiacMode = typeof ZODIAC_MODES[number]["id"];

export function isZodiacMode(value: unknown): value is ZodiacMode {
    return ZODIAC_MODES.some(({ id }) => id === value);
}

export const POSITION_MODES = [
    { id: "apparent", label: "Apparent" },
    { id: "geometric", label: "Geometric" },
] as const;

export const NATAL_OBSERVERS = [
    { id: "geocentric", label: "Geocentric" },
    { id: "topocentric", label: "Topocentric" },
] as const;

export type PositionMode = typeof POSITION_MODES[number]["id"];
export type Observer = typeof NATAL_OBSERVERS[number]["id"];

export interface NatalPositionSettings {
    positionMode: PositionMode;
    observer: Observer;
    elevationM: number;
}

export const DEFAULT_NATAL_POSITION_SETTINGS = {
    positionMode: "apparent",
    observer: "geocentric",
    elevationM: 0,
} as const satisfies NatalPositionSettings;

export const UNCONFIRMED_NATAL_POSITION_SETTINGS = "The chart service couldn’t confirm the position settings. Restart it with the updated Astro-3D code.";

export function isPositionMode(value: unknown): value is PositionMode {
    return POSITION_MODES.some(({ id }) => id === value);
}

export function isObserver(value: unknown): value is Observer {
    return NATAL_OBSERVERS.some(({ id }) => id === value);
}

export function appendNatalPositionSettings(query: URLSearchParams, settings: NatalPositionSettings) {
    if (settings.positionMode !== "apparent") query.set("position", settings.positionMode);
    if (settings.observer !== "geocentric") query.set("observer", settings.observer);
    if (settings.observer === "topocentric" && settings.elevationM !== 0) {
        query.set("elevation", String(settings.elevationM));
    }
    return query;
}

export function formatNatalPositionSettings({ positionMode, observer, elevationM }: NatalPositionSettings) {
    const mode = positionMode === "apparent" ? "Apparent" : "Geometric";
    return observer === "geocentric"
        ? `${mode} · Geocentric`
        : `${mode} · Topocentric · ${elevationM.toLocaleString("en-US", { maximumFractionDigits: 3 })} m`;
}

export function matchesNatalPositionSettings(actual: Partial<NatalPositionSettings>, expected: NatalPositionSettings) {
    // Older versions of the chart service use the defaults without echoing the settings.
    const confirmed = "positionMode" in actual || "observer" in actual || "elevationM" in actual
        ? actual
        : DEFAULT_NATAL_POSITION_SETTINGS;
    return confirmed.positionMode === expected.positionMode
        && confirmed.observer === expected.observer
        && confirmed.elevationM === expected.elevationM;
}

export type LunarNodeModel = "mean" | "true";

export function isLunarNodeModel(value: unknown): value is LunarNodeModel {
    return value === "mean" || value === "true";
}

export interface NatalLunarNodes {
    model: LunarNodeModel;
    north: number;
    south: number;
}

export type TimeOccurrence = "earlier" | "later";

export interface BirthTimeChoice {
    occurrence: TimeOccurrence;
    instant: string;
    offset: string;
}

export interface NatalApiError {
    code: string;
    message: string;
    choices?: BirthTimeChoice[];
}

export type HistoricalCalendar = "gregorian" | "julian";

export const HISTORICAL_TIME_SCALES = [
    { id: "ut1", label: "UT1 (Earth rotation)" },
    { id: "tt", label: "TT (Terrestrial Time)" },
    { id: "local-mean", label: "Local mean solar time" },
    { id: "local-apparent", label: "Local apparent solar time" },
] as const;

export type HistoricalScale = typeof HISTORICAL_TIME_SCALES[number]["id"];

export const HISTORICAL_DELTA_T_MODELS = [
    { id: "de441-adjusted", label: "DE441-adjusted" },
    { id: "ancient-compatibility", label: "Ancient compatibility (Horizons)" },
] as const;

export type HistoricalDeltaTModel = typeof HISTORICAL_DELTA_T_MODELS[number]["id"];

export function isHistoricalDeltaTModel(value: unknown): value is HistoricalDeltaTModel {
    return HISTORICAL_DELTA_T_MODELS.some(({ id }) => id === value);
}

export const ECLIPTIC_FRAMES = [
    { id: "standard", label: "Standard" },
    { id: "vondrak", label: "Vondrák long-term" },
] as const;

export type EclipticFrame = typeof ECLIPTIC_FRAMES[number]["id"];

export function isEclipticFrame(value: unknown): value is EclipticFrame {
    return ECLIPTIC_FRAMES.some(({ id }) => id === value);
}

export function isHistoricalCalendar(value: unknown): value is HistoricalCalendar {
    return value === "gregorian" || value === "julian";
}

export function isHistoricalScale(value: unknown): value is HistoricalScale {
    return HISTORICAL_TIME_SCALES.some(({ id }) => id === value);
}

const HISTORICAL_DATE_TIME = /^[+-]?\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?$/;

export function isHistoricalDateTime(value: unknown): value is string {
    return typeof value === "string" && HISTORICAL_DATE_TIME.test(value);
}

export interface HistoricalTime {
    dateTime: string;
    calendar: HistoricalCalendar;
    scale: HistoricalScale;
}

export type HistoricalRecordedTime = Pick<HistoricalTime, "dateTime" | "scale">;

export const MAX_HISTORICAL_WINDOW_MINUTES = 720;

export interface HistoricalTimeWindow {
    earlierMinutes: number;
    laterMinutes: number;
}

export function parseHistoricalTimeWindow(earlier: string | null, later: string | null): HistoricalTimeWindow | null {
    if (earlier?.trim() === "" || later?.trim() === "") return null;
    const earlierMinutes = Number(earlier ?? "0");
    const laterMinutes = Number(later ?? "0");
    const valid = [earlierMinutes, laterMinutes].every((minutes) => (
        Number.isFinite(minutes) && minutes >= 0 && minutes <= MAX_HISTORICAL_WINDOW_MINUTES
    ));
    return valid && (earlierMinutes > 0 || laterMinutes > 0) ? { earlierMinutes, laterMinutes } : null;
}

interface HistoricalEpoch extends HistoricalTime {
    julianDate: number;
    fraction: number;
}

interface NatalChartFields extends Partial<NatalPositionSettings> {
    houseSystem: HouseSystem;
    zodiac: ZodiacMode;
    eclipticFrame: EclipticFrame;
    longitudes: Record<PlanetName | "Pluto", number>;
    planetLongitudeSpeeds?: Partial<Record<PlanetName | "Pluto", number>>;
    houseCusps: number[];
    ascendant: number;
    midheaven: number;
    moonFraction: number;
    lunarNodes?: NatalLunarNodes;
    asteroids?: NatalSmallBodyPositions;
    unavailableAsteroids?: NatalSmallBodyName[];
    fixedStarLongitudes?: FixedStarLongitudes;
    unavailableFixedStars?: FixedStarName[];
    derivedPointLongitudes?: DerivedPointLongitudes;
    partOfFortuneSect?: FortuneSect;
    engineVersion: string;
    kernel: { name: "DE440" | "DE441"; sha256: string; profile?: "de441-historical" | "de441-2000-bce" };
    deltaTSeconds: number;
}

export type HistoricalTimingAlternative = {
    scale: HistoricalScale;
    deltaTModel: HistoricalDeltaTModel;
} & (
    | ({ status: "calculated"; ut1OffsetSeconds: number } & Pick<NatalChartFields,
        "deltaTSeconds" | "ascendant" | "midheaven" | "longitudes" | "houseCusps" | "lunarNodes" | "asteroids"
        | "unavailableAsteroids" | "planetLongitudeSpeeds" | "fixedStarLongitudes" | "unavailableFixedStars"
        | "derivedPointLongitudes" | "partOfFortuneSect"
    >)
    | { status: "unavailable"; code: string; message: string }
);

export interface HistoricalTimeWindowStudy extends HistoricalTimeWindow {
    maxSampleSpacingSeconds: number;
    samples: (HistoricalTimingAlternative & { offsetSeconds: number })[];
}

export interface HistoricalTimeWindowInterval {
    startOffsetSeconds: number;
    endOffsetSeconds: number;
}

export type NatalChartResponse = NatalChartFields & (
    | {
        instant: string;
        historical?: never;
        deltaTModel: "default" | "de441-adjusted";
        timePolicy: "utc-to-tt" | "civil-time-as-ut1";
    }
    | {
        historical: HistoricalEpoch;
        instant?: never;
        deltaTModel: HistoricalDeltaTModel;
        timePolicy: `historical-${HistoricalScale}`;
        timingSensitivity?: {
            alternatives: HistoricalTimingAlternative[];
            recordedTime?: HistoricalTimingAlternative & { dateTime: string };
            timeWindow?: HistoricalTimeWindowStudy;
        };
    }
);
