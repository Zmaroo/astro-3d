export type SceneVector = [number, number, number];
export type SunMoonPositions = { Sun: SceneVector; Moon: SceneVector };

export interface SunMoonWindow {
    start: number;
    positions: { Sun: SceneVector[]; Moon: SceneVector[] };
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const WINDOW_MS = 4 * DAY_MS;
const OVERLAP_MS = DAY_MS / 2;
const STEP_MINUTES = 30;
const STEP_MS = STEP_MINUTES * MINUTE_MS;
const SAMPLE_COUNT = (WINDOW_MS + 2 * OVERLAP_MS) / STEP_MS + 1;

export function sunMoonWindowStart(epoch: number): number | null {
    if (!Number.isFinite(epoch)) return null;
    const start = Math.floor(epoch / WINDOW_MS) * WINDOW_MS - OVERLAP_MS;
    const firstYear = new Date(start).getUTCFullYear();
    const lastYear = new Date(start + (SAMPLE_COUNT - 1) * STEP_MS).getUTCFullYear();
    return firstYear >= 1 && lastYear <= 9999 ? start : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSceneVector(value: unknown): value is SceneVector {
    return Array.isArray(value) && value.length === 3
        && value.every((axis: unknown) => typeof axis === "number" && Number.isFinite(axis));
}

function isSampleList(value: unknown): value is SceneVector[] {
    return Array.isArray(value) && value.length === SAMPLE_COUNT && value.every(isSceneVector);
}

export async function fetchSunMoonWindow(start: number, signal: AbortSignal): Promise<SunMoonWindow | null> {
    const response = await fetch("/api/natal/scene-positions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start: new Date(start).toISOString(), stepMinutes: STEP_MINUTES, count: SAMPLE_COUNT }),
        signal,
    });
    const result: unknown = await response.json();
    if (response.status === 422 && isRecord(result) && result.code === "date_out_of_range") return null;
    if (!response.ok || !isRecord(result) || typeof result.start !== "string" || Date.parse(result.start) !== start
        || result.stepMinutes !== STEP_MINUTES || result.count !== SAMPLE_COUNT || !isRecord(result.positions)
        || !isSampleList(result.positions.Sun) || !isSampleList(result.positions.Moon)) {
        throw new Error("Invalid scene position batch.");
    }

    return { start, positions: { Sun: result.positions.Sun, Moon: result.positions.Moon } };
}

function interpolate(before: SceneVector, after: SceneVector, fraction: number): SceneVector {
    return [
        before[0] + fraction * (after[0] - before[0]),
        before[1] + fraction * (after[1] - before[1]),
        before[2] + fraction * (after[2] - before[2]),
    ];
}

export function sunMoonPositionsAt(windows: SunMoonWindow[], epoch: number): SunMoonPositions | null {
    if (!Number.isFinite(epoch)) return null;
    for (const { start, positions } of windows) {
        const offset = (epoch - start) / STEP_MS;
        if (offset < 0 || offset > SAMPLE_COUNT - 1) continue;
        const index = Math.floor(offset);
        const fraction = offset - index;
        const sun = positions.Sun[index];
        const moon = positions.Moon[index];
        if (!sun || !moon) continue;
        if (fraction === 0) return { Sun: sun, Moon: moon };

        const nextSun = positions.Sun[index + 1];
        const nextMoon = positions.Moon[index + 1];
        if (nextSun && nextMoon) {
            return { Sun: interpolate(sun, nextSun, fraction), Moon: interpolate(moon, nextMoon, fraction) };
        }
    }
    return null;
}

export function eclipticToScenePosition([x, y, z]: SceneVector): SceneVector {
    // Match the existing scene axes, with ecliptic north along +Y.
    return [x, z, -y];
}
