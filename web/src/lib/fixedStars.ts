export const FIXED_STAR_NAMES = [
    "Aldebaran", "Antares", "Arcturus", "Fomalhaut", "Polaris", "Regulus", "Sirius", "Spica",
] as const;

export type FixedStarName = typeof FIXED_STAR_NAMES[number];
export type FixedStarLongitudes = Partial<Record<FixedStarName, number>>;

export function selectedFixedStarNames(query: URLSearchParams): FixedStarName[] {
    const requested = new Set(query.getAll("fixedStar"));
    return FIXED_STAR_NAMES.filter((name) => requested.has(name));
}
