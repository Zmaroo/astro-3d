export const ASTEROID_NAMES = ["Ceres", "Pallas", "Juno", "Vesta"] as const;
export const NATAL_SMALL_BODY_NAMES = [...ASTEROID_NAMES, "Chiron"] as const;

export type AsteroidName = typeof ASTEROID_NAMES[number];
export type NatalSmallBodyName = typeof NATAL_SMALL_BODY_NAMES[number];

export type AsteroidPositions<T> = Partial<Record<AsteroidName, T>>;
export type NatalSmallBodyPositions = Partial<Record<NatalSmallBodyName, NatalAsteroidPosition>>;

export interface NatalAsteroidPosition {
    longitude: number;
    speed: number;
}

export function selectedAsteroidNames(query: URLSearchParams): NatalSmallBodyName[] {
    const requested = new Set(query.getAll("asteroid"));
    return NATAL_SMALL_BODY_NAMES.filter((name) => requested.has(name));
}

export function appendAsteroids(query: URLSearchParams, names: readonly NatalSmallBodyName[]) {
    for (const name of names) query.append("asteroid", name);
    return query;
}

export function asteroidAsset(name: AsteroidName, extension: "glb" | "webp") {
    return `/asteroids/${name.toLowerCase()}.${extension}`;
}
