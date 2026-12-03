import type { SceneVector } from "./scenePlanetPositions";

const PERIOD_DAYS = {
    Mercury: 88,
    Venus: 225,
    Mars: 687,
    Jupiter: 4333,
    Saturn: 10759,
    Uranus: 30687,
    Neptune: 60190,
} as const;

export type OrbitTrailPlanet = keyof typeof PERIOD_DAYS;
export type OrbitTrail = {
    anchorIndex: number;
    positions: SceneVector[];
};
export type OrbitTrailBatch = {
    anchor: number;
    trails: Partial<Record<OrbitTrailPlanet, OrbitTrail>>;
};

export function orbitMonthAnchor(instant: Date): number {
    const anchor = new Date(instant.getTime());
    anchor.setUTCDate(1);
    return anchor.setUTCHours(0, 0, 0, 0);
}

function engineTrailSteps(name: OrbitTrailPlanet): number {
    const steps = Math.max(browserTrailSteps(name), Math.ceil(PERIOD_DAYS[name] / 30));
    return steps + (steps % 2);
}

function browserTrailSteps(name: OrbitTrailPlanet): number {
    return Math.min(360, Math.max(120, Math.round(PERIOD_DAYS[name] / 20)));
}

export function orbitTrailSampleOffsets(name: OrbitTrailPlanet): number[] {
    const period = PERIOD_DAYS[name] * 86_400_000;
    const browserSteps = browserTrailSteps(name);
    const steps = browserSteps + (browserSteps % 2);
    return Array.from({ length: steps + 1 }, (_, i) => (i / steps - 0.5) * period);
}

export function orbitTrailsAt(batches: OrbitTrailBatch[], anchor: number): OrbitTrailBatch | undefined {
    return batches.find((batch) => batch.anchor === anchor);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isOrbitTrail(trail: unknown, planet: OrbitTrailPlanet): trail is OrbitTrail {
    if (!isRecord(trail) || !Array.isArray(trail.positions)) return false;
    const steps = engineTrailSteps(planet);
    return trail.positions.length === steps + 1
        && trail.anchorIndex === steps / 2
        && trail.positions.every((position) => Array.isArray(position)
            && position.length === 3
            && position.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate)));
}

export async function fetchOrbitTrails(anchor: number, signal: AbortSignal): Promise<OrbitTrailBatch> {
    const response = await fetch("/api/natal/orbit-trails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anchor: new Date(anchor).toISOString() }),
        signal,
    });
    if (!response.ok) throw new Error(`Orbit trail request failed (${response.status})`);
    const body: unknown = await response.json();
    if (!isRecord(body) || typeof body.anchor !== "string"
        || Date.parse(body.anchor) !== anchor || !isRecord(body.trails)) {
        throw new Error("Invalid orbit trail response");
    }

    const trails: OrbitTrailBatch["trails"] = {};
    for (const planet of Object.keys(PERIOD_DAYS) as OrbitTrailPlanet[]) {
        const trail = body.trails[planet];
        if (isOrbitTrail(trail, planet)) trails[planet] = trail;
    }
    return { anchor, trails };
}
