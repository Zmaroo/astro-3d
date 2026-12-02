import { ASTEROID_NAMES, type AsteroidPositions } from "./asteroids";

export type AsteroidVector = [number, number, number];
type AsteroidSamples = AsteroidPositions<(AsteroidVector | null)[]>;

export interface AsteroidWindow {
    start: number;
    stepHours: number;
    count: number;
    positions: AsteroidSamples;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

export function asteroidWindowStart(epoch: number): number | null {
    if (!Number.isFinite(epoch)) return null;
    const start = Math.floor(epoch / WEEK) * WEEK - DAY;
    const year = new Date(start).getUTCFullYear();
    return year >= 1 && year <= 9999 ? start : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAsteroidSample(value: unknown): value is AsteroidVector | null {
    return value === null || (
        Array.isArray(value) && value.length === 3
        && value.every((coordinate: unknown) => typeof coordinate === "number" && Number.isFinite(coordinate))
    );
}

export async function fetchAsteroidWindow(start: number, signal: AbortSignal): Promise<AsteroidWindow> {
    const stepHours = 6;
    const count = 37;
    const response = await fetch("/api/natal/asteroid-positions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start: new Date(start).toISOString(), stepHours, count }),
        signal,
    });
    const result: unknown = await response.json();
    if (response.status === 422 && isRecord(result) && result.code === "date_out_of_range") {
        return { start, stepHours, count, positions: {} };
    }
    if (!response.ok) throw new Error("Could not load asteroid positions.");
    if (!isRecord(result) || typeof result.start !== "string" || Date.parse(result.start) !== start
        || result.stepHours !== stepHours || result.count !== count || !isRecord(result.positions)) {
        throw new Error("Invalid asteroid position response.");
    }
    const positions: AsteroidSamples = {};
    for (const name of ASTEROID_NAMES) {
        const samples = result.positions[name];
        if (samples === undefined) continue;
        if (!Array.isArray(samples) || samples.length !== count || !samples.every(isAsteroidSample)) {
            throw new Error("Invalid asteroid position samples.");
        }
        positions[name] = samples;
    }
    return { start, stepHours, count, positions };
}

export function asteroidPositionsAt(window: AsteroidWindow, epoch: number): AsteroidPositions<AsteroidVector> {
    const offset = (epoch - window.start) / (window.stepHours * HOUR);
    if (offset < 0 || offset > window.count - 1) return {};

    const index = Math.floor(offset);
    const fraction = offset - index;
    const interpolated: AsteroidPositions<AsteroidVector> = {};
    for (const name of ASTEROID_NAMES) {
        const samples = window.positions[name];
        const before = samples?.[index];
        if (!before) continue;
        if (fraction === 0) {
            interpolated[name] = before;
            continue;
        }
        const after = samples?.[index + 1];
        if (after) {
            interpolated[name] = [
                before[0] + fraction * (after[0] - before[0]),
                before[1] + fraction * (after[1] - before[1]),
                before[2] + fraction * (after[2] - before[2]),
            ];
        }
    }
    return interpolated;
}
