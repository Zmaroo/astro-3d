export const DERIVED_POINTS = [
    {
        id: "mean-black-moon-lilith",
        label: "Mean Black Moon Lilith",
        description: "The Moon’s mean apogee, projected onto the ecliptic.",
    },
    {
        id: "true-black-moon-lilith",
        label: "True Black Moon Lilith",
        description: "The apogee of the Moon’s instantaneous orbital ellipse. It can move substantially over a month.",
    },
    {
        id: "interpolated-black-moon-lilith",
        label: "Interpolated Black Moon Lilith",
        description: "A continuous estimate based on the Moon’s actual farthest passages from Earth.",
    },
    {
        id: "vertex",
        label: "Vertex",
        description: "The western crossing of the ecliptic and the vertical circle through due east and west.",
    },
    {
        id: "part-of-fortune",
        label: "Part of Fortune",
        description: "Uses the Ascendant, Sun, and Moon, with a different formula when the Sun is below the horizon.",
    },
] as const;

export type DerivedPointId = typeof DERIVED_POINTS[number]["id"];
export type DerivedPointLongitudes = Partial<Record<DerivedPointId, number | null>>;
export type FortuneSect = "day" | "night";

export function selectedDerivedPoints(query: URLSearchParams): DerivedPointId[] {
    const requested = new Set(query.getAll("derivedPoint"));
    return DERIVED_POINTS.flatMap(({ id }) => requested.has(id) ? [id] : []);
}
