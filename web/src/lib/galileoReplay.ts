export const GALILEAN_MOONS = [
    { id: "io", name: "Io", color: "#fbd38d" },
    { id: "europa", name: "Europa", color: "#cef4ff" },
    { id: "ganymede", name: "Ganymede", color: "#c4b5fd" },
    { id: "callisto", name: "Callisto", color: "#cbd5e1" },
] as const;

export type GalileanMoonId = typeof GALILEAN_MOONS[number]["id"];

export interface GalileoMoon {
    east_arcsec: number;
    north_arcsec: number;
    status: string;
    center_distance_arcsec: number;
}

interface RecordedMark {
    side: string;
    distance_arcsec?: number;
    measurement_from?: string;
}

export interface GalileoObservation {
    id: string;
    gregorian_date: string;
    sunset_ut1: string;
    ut1: string;
    clock: string;
    clock_offset_minutes: number;
    source: { folio: string; image_url: string };
    observed: {
        markers_east_to_west: RecordedMark[];
        notes: string;
    };
    jupiter: { angular_semidiameter_arcsec: number; altitude_degrees: number };
    moons: Record<GalileanMoonId, GalileoMoon>;
    nominal_comparison: {
        marker_order_matches: boolean;
        markers_east_to_west: { members: string[] }[];
    };
}

export const GALILEO_PLOT = { width: 640, height: 178, halfSpan: 306, midY: 88 } as const;

export function telescopeOffset(east: number, north: number, halfFieldArcsec: number) {
    const pixelsPerArcsec = GALILEO_PLOT.halfSpan / halfFieldArcsec;
    return {
        x: GALILEO_PLOT.width / 2 - east * pixelsPerArcsec,
        y: GALILEO_PLOT.midY - north * pixelsPerArcsec,
    };
}

export function fieldHalfWidth(observations: readonly GalileoObservation[]): number {
    const largestOffset = Math.max(
        ...observations.flatMap(({ moons }) =>
            GALILEAN_MOONS.map(({ id }) => Math.abs(moons[id].east_arcsec)),
        ),
    );
    return Math.max(720, Math.ceil((largestOffset + 20) / 60) * 60);
}

export function modeledTime(ut1: string): string {
    return `${ut1.slice(11, 16)} UT1`;
}

export function formatRecordedGap(arcseconds: number): string {
    const minutes = Math.floor(arcseconds / 60);
    const seconds = arcseconds % 60;
    if (minutes === 0) return `${seconds}″`;
    return seconds === 0 ? `${minutes}′` : `${minutes}′ ${seconds}″`;
}
