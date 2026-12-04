import { HALLEY_IMAGE } from "@/lib/halleyImage";
import { SCENE_CONFIG } from "@/lib/config";
import { CELESTIAL_TARGETS } from "@/lib/celestialTargets";
import { SKY_OBSERVATIONS, type HubbleView } from "@/lib/skyObservations";

export const SKY_CATEGORIES = ["Stars", "Galaxies", "Planets", "Comets", "Black holes", "Nebulae", "Planet systems"] as const;
export type SkyCategory = typeof SKY_CATEGORIES[number];

export interface SkyTargetImage {
    src: string;
    width: number;
    height: number;
    credit: string;
    source: string;
    description?: string;
}

export interface SkyTargetInfo {
    id: string;
    name: string;
    category: SkyCategory;
    description?: string;
    distanceLy?: number | null;
    source?: string;
    sourceLabel?: string;
    image?: SkyTargetImage;
    views?: readonly HubbleView[];
}

const solarSystemObjects = [
    { id: "Mercury", name: "Mercury", description: "The smallest planet and the closest to the Sun.", source: "https://science.nasa.gov/mercury/" },
    { id: "Venus", name: "Venus", description: "A rocky planet wrapped in bright clouds and a dense carbon dioxide atmosphere.", source: "https://science.nasa.gov/venus/" },
    { id: "Mars", name: "Mars", description: "Iron-rich dust gives Mars its reddish color.", source: "https://science.nasa.gov/mars/" },
    { id: "Jupiter", name: "Jupiter", description: "The largest planet, with alternating cloud bands and the long-lived Great Red Spot.", source: "https://science.nasa.gov/jupiter/" },
    { id: "Saturn", name: "Saturn", description: "Saturn’s rings contain countless pieces of ice and rock.", source: "https://science.nasa.gov/saturn/" },
    { id: "Uranus", name: "Uranus", description: "An ice giant whose strongly tilted axis makes it rotate on its side.", source: "https://science.nasa.gov/uranus/" },
    { id: "Neptune", name: "Neptune", description: "The outermost of the eight planets, with fast winds and changing cloud bands.", source: "https://science.nasa.gov/neptune/" },
    {
        id: "Pluto",
        name: "Pluto",

        description: "A dwarf planet in the Kuiper Belt. New Horizons photographed its bright, heart-shaped region in 2015.",
        source: "https://science.nasa.gov/dwarf-planets/pluto/",
        image: {
            src: "/textures/pluto/pluto-portrait.webp",
            width: 640,
            height: 360,
            credit: "NASA/Johns Hopkins University Applied Physics Laboratory/Southwest Research Institute",
            source: "https://science.nasa.gov/resource/pluto-in-true-color/",
        },
    },
    {
        id: "Halley",
        name: "Halley’s Comet",
        description: "A periodic comet that orbits the Sun about every 76 years. The scene uses a JPL Horizons orbit and illustrates the coma and ion tail near the Sun.",
        source: "https://science.nasa.gov/solar-system/comets/1p-halley/",
        image: HALLEY_IMAGE,
    },
] as const;

export type SolarSystemTargetId = typeof solarSystemObjects[number]["id"];

export const SOLAR_SYSTEM_TARGETS = solarSystemObjects.map((target) => ({
    ...target,
    category: target.id === "Halley" ? "Comets" as const : "Planets" as const,
    radius: target.id === "Halley" ? 0.18
        : target.id === "Pluto" ? SCENE_CONFIG.pluto.scale : SCENE_CONFIG.planets[target.id].scale,
    sourceLabel: target.id === "Halley" ? "NASA comet guide" : "NASA planet guide",
}));

const hubbleTargets = SKY_OBSERVATIONS.map((target) => ({
    ...target,
    category: target.id === "andromeda" ? "Galaxies" as const : "Nebulae" as const,
}));

export const FIXED_SKY_TARGETS = [...CELESTIAL_TARGETS, ...hubbleTargets];
export type FixedSkyTargetId = typeof FIXED_SKY_TARGETS[number]["id"];
export type SkyTargetId = FixedSkyTargetId | SolarSystemTargetId;

export const SKY_TARGETS: readonly (SkyTargetInfo & { id: SkyTargetId })[] = [...FIXED_SKY_TARGETS, ...SOLAR_SYSTEM_TARGETS];

export function isSolarSystemTarget(id: SkyTargetId): id is SolarSystemTargetId {
    return SOLAR_SYSTEM_TARGETS.some((target) => target.id === id);
}
