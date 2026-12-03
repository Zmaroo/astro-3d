import type { PlanetName } from "./ephemeris";

export const LIVE_CHART_SITE = { latitude: 51.5, longitude: 0 };

const LIVE_CHART_PLANETS: readonly PlanetName[] = [
    "Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune",
];

interface LiveChartPositions {
    instant: number;
    longitudes: Record<PlanetName, number>;
    houseCusps: number[];
    ascendant: number;
    midheaven: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

export async function fetchLiveChart(instant: number, signal: AbortSignal): Promise<LiveChartPositions | null> {
    const date = new Date(instant);
    const year = date.getUTCFullYear();
    if (!Number.isFinite(year) || year < 1 || year > 9999) return null;

    const response = await fetch("/api/natal/chart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            instant: date.toISOString(),
            ...LIVE_CHART_SITE,
            houseSystem: "placidus",
            zodiac: "tropical",
            eclipticFrame: "standard",
        }),
        signal,
    });
    const result: unknown = await response.json();
    if (response.status === 422 && isRecord(result)
        && (result.code === "date_out_of_range" || result.code === "historical_kernel_unavailable")) {
        return null;
    }
    if (!response.ok || !isRecord(result) || typeof result.instant !== "string"
        || Date.parse(result.instant) !== instant
        || result.houseSystem !== "placidus" || result.zodiac !== "tropical" || result.eclipticFrame !== "standard"
        || !isRecord(result.longitudes) || !Array.isArray(result.houseCusps)
        || result.houseCusps.length !== 12 || !result.houseCusps.every(isFiniteNumber)
        || !isFiniteNumber(result.ascendant) || !isFiniteNumber(result.midheaven)) {
        throw new Error("Invalid live chart response.");
    }
    const longitudes = {} as Record<PlanetName, number>;
    for (const name of LIVE_CHART_PLANETS) {
        const longitude = result.longitudes[name];
        if (!isFiniteNumber(longitude)) throw new Error("Invalid live chart longitude.");
        longitudes[name] = longitude;
    }

    return { instant, longitudes, houseCusps: result.houseCusps, ascendant: result.ascendant, midheaven: result.midheaven };
}
