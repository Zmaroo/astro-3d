export const ASTEROID_NAMES = ["Ceres", "Pallas", "Juno", "Vesta"] as const;

export type AsteroidName = typeof ASTEROID_NAMES[number];

export type AsteroidPositions<T> = Partial<Record<AsteroidName, T>>;

export interface NatalAsteroidPosition {
    longitude: number;
    speed: number;
}

export function selectedAsteroidNames(query: URLSearchParams): AsteroidName[] {
    const requested = new Set(query.getAll("asteroid"));
    return ASTEROID_NAMES.filter((name) => requested.has(name));
}

export function appendAsteroids(query: URLSearchParams, names: readonly AsteroidName[]) {
    for (const name of names) query.append("asteroid", name);
    return query;
}

export function asteroidAsset(name: AsteroidName, extension: "glb" | "webp") {
    return `/asteroids/${name.toLowerCase()}.${extension}`;
}
