export const HALLEY_VISITS = [
    {
        id: "1986",
        label: "1986 visit",
        title: "Giotto flyby",
        dateLabel: "March 14, 1986 UTC",
        instant: "1986-03-14T00:03:02Z",
        description: "ESA’s Giotto spacecraft passed about 596 km from the comet’s nucleus.",
    },
    {
        id: "2061",
        label: "2061 return",
        title: "Predicted perihelion",
        dateLabel: "July 28, 2061 UTC",
        instant: "2061-07-28T17:15:49Z",
        description: "JPL predicts that Halley will pass about 0.59 AU from the Sun on its next return.",
    },
] as const;

export type HalleyVisitId = typeof HALLEY_VISITS[number]["id"];

export function findHalleyVisit(id: unknown) {
    return HALLEY_VISITS.find((visit) => visit.id === id);
}
