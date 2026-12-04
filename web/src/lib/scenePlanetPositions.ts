export type SceneVector = [number, number, number];
export const SCENE_BODIES = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"] as const;
export type SceneBody = typeof SCENE_BODIES[number];
export const OPTIONAL_SCENE_BODIES = ["Pluto", "Halley"] as const;
export type OptionalSceneBody = typeof OPTIONAL_SCENE_BODIES[number];
export type ScenePlanetPositions = Record<SceneBody, SceneVector> & Partial<Record<OptionalSceneBody, SceneVector>>;
export type SceneRotation = [SceneVector, SceneVector, SceneVector];
type RequiredScenePlanetSamples = Record<SceneBody, SceneVector[]>;
type ScenePlanetSamples = RequiredScenePlanetSamples & Partial<Record<OptionalSceneBody, SceneVector[]>>;

export interface SceneSkyRotation {
    start: SceneRotation;
    end: SceneRotation;
    fraction: number;
}

interface ScenePlanetState {
    positions: ScenePlanetPositions;
    skyRotation: SceneSkyRotation | null;
}

export interface ScenePlanetWindow {
    start: number;
    positions: ScenePlanetSamples;
    icrsToEcliptic?: [SceneRotation, SceneRotation];
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const WINDOW_MS = 4 * DAY_MS;
const OVERLAP_MS = DAY_MS / 2;
const STEP_MINUTES = 30;
const STEP_MS = STEP_MINUTES * MINUTE_MS;
const SAMPLE_COUNT = (WINDOW_MS + 2 * OVERLAP_MS) / STEP_MS + 1;

export function scenePlanetWindowStart(epoch: number): number | null {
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

function isSceneRotation(value: unknown): value is SceneRotation {
    return Array.isArray(value) && value.length === 3 && value.every(isSceneVector);
}

function isSampleList(value: unknown): value is SceneVector[] {
    return Array.isArray(value) && value.length === SAMPLE_COUNT && value.every(isSceneVector);
}

function isSampleSet(value: unknown): value is RequiredScenePlanetSamples & Record<string, unknown> {
    return isRecord(value) && SCENE_BODIES.every((body) => isSampleList(value[body]));
}

export async function fetchScenePlanetWindow(start: number, signal: AbortSignal): Promise<ScenePlanetWindow | null> {
    const response = await fetch("/api/natal/scene-positions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start: new Date(start).toISOString(), stepMinutes: STEP_MINUTES, count: SAMPLE_COUNT, includePluto: true, includeHalley: true }),
        signal,
    });
    const result: unknown = await response.json();
    if (response.status === 422 && isRecord(result) && result.code === "date_out_of_range") return null;
    if (!response.ok || !isRecord(result) || typeof result.start !== "string" || Date.parse(result.start) !== start
        || result.stepMinutes !== STEP_MINUTES || result.count !== SAMPLE_COUNT || !isSampleSet(result.positions)) {
        throw new Error("Invalid scene position batch.");
    }

    const { Pluto, Halley, ...requiredPositions } = result.positions;
    const positions: ScenePlanetSamples = requiredPositions;
    if (isSampleList(Pluto)) positions.Pluto = Pluto;
    if (isSampleList(Halley)) positions.Halley = Halley;
    const rotations = result.icrsToEcliptic;
    const window: ScenePlanetWindow = { start, positions };
    if (Array.isArray(rotations) && rotations.length === 2
        && isSceneRotation(rotations[0]) && isSceneRotation(rotations[1])) {
        window.icrsToEcliptic = [rotations[0], rotations[1]];
    }
    return window;
}

function interpolate(before: SceneVector, after: SceneVector, fraction: number): SceneVector {
    return [
        before[0] + fraction * (after[0] - before[0]),
        before[1] + fraction * (after[1] - before[1]),
        before[2] + fraction * (after[2] - before[2]),
    ];
}

function completePositions(positions: Partial<ScenePlanetPositions>): positions is ScenePlanetPositions {
    return SCENE_BODIES.every((body) => positions[body] !== undefined);
}

export function scenePlanetPositionsAt(windows: ScenePlanetWindow[], epoch: number): ScenePlanetState | null {
    if (!Number.isFinite(epoch)) return null;
    for (const { start, positions, icrsToEcliptic } of windows) {
        const offset = (epoch - start) / STEP_MS;
        if (offset < 0 || offset > SAMPLE_COUNT - 1) continue;
        const index = Math.floor(offset);
        const nextIndex = Math.ceil(offset);
        const fraction = offset - index;
        const result: Partial<ScenePlanetPositions> = {};
        for (const body of SCENE_BODIES) {
            const before = positions[body]?.[index];
            const after = positions[body]?.[nextIndex];
            if (!before || !after) break;
            result[body] = fraction === 0 ? before : interpolate(before, after, fraction);
        }
        if (completePositions(result)) {
            for (const body of OPTIONAL_SCENE_BODIES) {
                const before = positions[body]?.[index];
                const after = positions[body]?.[nextIndex];
                if (before && after) result[body] = fraction === 0 ? before : interpolate(before, after, fraction);
            }
            return {
                positions: result,
                skyRotation: icrsToEcliptic ? {
                    start: icrsToEcliptic[0],
                    end: icrsToEcliptic[1],
                    fraction: offset / (SAMPLE_COUNT - 1),
                } : null,
            };
        }
    }
    return null;
}

export function eclipticToScenePosition([x, y, z]: SceneVector): SceneVector {
    // Match the existing scene axes, with ecliptic north along +Y.
    return [x, z, -y];
}
