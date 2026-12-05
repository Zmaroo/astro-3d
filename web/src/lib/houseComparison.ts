import { chartFromPositions, type ChartResult } from "./astrology";
import {
    HOUSE_SYSTEMS, UNCONFIRMED_NATAL_POSITION_SETTINGS, matchesNatalPositionSettings,
    type HouseSystem, type NatalApiError, type NatalChartResponse,
} from "./natalChart";
import { natalChartRequest, type NatalChartInput } from "./natalChartLink";

export const HOUSE_COMPARISON_PLANETS = [
    "Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
] as const;

export type HouseComparisonEntry =
    | { id: HouseSystem; status: "ready"; chart: ChartResult }
    | { id: HouseSystem; status: "unavailable"; message: string };

function utcWithMicroseconds(instant: string) {
    const [seconds, fraction = ""] = instant.slice(0, -1).split(".");
    return `${seconds}.${fraction.padEnd(6, "0")}Z`;
}

function matchesSettings(data: NatalChartResponse, input: NatalChartInput, houseSystem: HouseSystem) {
    if (data.houseSystem !== houseSystem || data.zodiac !== input.zodiac || data.eclipticFrame !== input.eclipticFrame) return false;
    const epoch = input.epoch;
    if ("historical" in epoch) {
        return data.historical?.dateTime === epoch.historical.dateTime
            && data.historical.calendar === epoch.historical.calendar
            && data.historical.scale === epoch.historical.scale
            && data.deltaTModel === epoch.deltaTModel;
    }
    return typeof data.instant === "string" && utcWithMicroseconds(data.instant) === utcWithMicroseconds(epoch.instant);
}

async function loadHouseSystem(input: NatalChartInput, id: HouseSystem, signal: AbortSignal): Promise<HouseComparisonEntry> {
    try {
        const response = await fetch("/api/natal/chart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(natalChartRequest(input, id, { includeHistoricalTimeWindow: false })),
            signal,
        });
        const data: NatalChartResponse | NatalApiError = await response.json();
        if ("code" in data) {
            const message = data.code === "house_unavailable"
                ? "Unavailable for this birth time and location."
                : data.message;
            return { id, status: "unavailable", message };
        }
        if (response.ok && !matchesNatalPositionSettings(data, input)) {
            return { id, status: "unavailable", message: UNCONFIRMED_NATAL_POSITION_SETTINGS };
        }
        if (
            !response.ok || !matchesSettings(data, input, id)
            || !Array.isArray(data.houseCusps) || data.houseCusps.length !== 12 || !data.houseCusps.every(Number.isFinite)
            || !HOUSE_COMPARISON_PLANETS.every((name) => Number.isFinite(data.longitudes?.[name]))
            || !Number.isFinite(data.ascendant) || !Number.isFinite(data.midheaven)
        ) {
            throw new Error("Unexpected natal chart response");
        }
        return { id, status: "ready", chart: chartFromPositions(data.longitudes, data.houseCusps, data) };
    } catch {
        return { id, status: "unavailable", message: "The chart service couldn’t return a comparison for this system." };
    }
}

export async function loadHouseComparison(input: NatalChartInput, signal: AbortSignal): Promise<HouseComparisonEntry[]> {
    const entries: HouseComparisonEntry[] = [];
    // The local service serializes chart requests. Keep its connection queue free.
    for (const { id } of HOUSE_SYSTEMS) {
        if (signal.aborted) break;
        entries.push(await loadHouseSystem(input, id, signal));
    }
    return entries;
}
