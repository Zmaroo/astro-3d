import type { PlanetName } from "./ephemeris";
import type { NatalSmallBodyName, NatalSmallBodyPositions } from "./asteroids";

export const HOUSE_SYSTEMS = [
    { id: "placidus", label: "Placidus" },
    { id: "equal", label: "Equal" },
    { id: "whole-sign", label: "Whole Sign" },
    { id: "porphyry", label: "Porphyry" },
    { id: "koch", label: "Koch" },
    { id: "regiomontanus", label: "Regiomontanus" },
    { id: "campanus", label: "Campanus" },
] as const;

export type HouseSystem = typeof HOUSE_SYSTEMS[number]["id"];

export function isHouseSystem(value: unknown): value is HouseSystem {
    return HOUSE_SYSTEMS.some(({ id }) => id === value);
}

export const ZODIAC_MODES = [
    { id: "tropical", label: "Tropical" },
    { id: "lahiri", label: "Lahiri sidereal" },
    { id: "fagan-bradley", label: "Fagan–Bradley sidereal" },
] as const;

export type ZodiacMode = typeof ZODIAC_MODES[number]["id"];

export function isZodiacMode(value: unknown): value is ZodiacMode {
    return ZODIAC_MODES.some(({ id }) => id === value);
}

export type LunarNodeModel = "mean" | "true";

export function isLunarNodeModel(value: unknown): value is LunarNodeModel {
    return value === "mean" || value === "true";
}

export interface NatalLunarNodes {
    model: LunarNodeModel;
    north: number;
    south: number;
}

export type TimeOccurrence = "earlier" | "later";

export interface BirthTimeChoice {
    occurrence: TimeOccurrence;
    instant: string;
    offset: string;
}

export interface NatalApiError {
    code: string;
    message: string;
    choices?: BirthTimeChoice[];
}

export interface NatalChartResponse {
    instant: string;
    houseSystem: HouseSystem;
    zodiac: ZodiacMode;
    longitudes: Record<PlanetName | "Pluto", number>;
    houseCusps: number[];
    ascendant: number;
    midheaven: number;
    moonFraction: number;
    lunarNodes?: NatalLunarNodes;
    asteroids?: NatalSmallBodyPositions;
    unavailableAsteroids?: NatalSmallBodyName[];
    engineVersion: string;
    deltaTSeconds: number;
    timePolicy: "utc-to-tt" | "civil-time-as-ut1";
}
