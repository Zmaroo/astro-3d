export const SKY_MAP = {
    texture: "/textures/sky/deep-star-map-2020.webp",
    source: "https://science.nasa.gov/svs/deep-star-maps-2020/",
    credit: "NASA Goddard Scientific Visualization Studio / Ernie Wright",
} as const;

export interface HubbleView {
    id: string;
    band: string;
    width: number;
    height: number;
    observed: string;
    instrument: string;
    filters: string;
    credit: string;
    description: string;
    archive: string;
}

interface SkyObservation {
    id: string;
    name: string;
    ra: number;
    dec: number;
    views: readonly HubbleView[];
}

// ICRS/J2000 image field centers from the ESA/Hubble product pages.
export const SKY_OBSERVATIONS = [
    {
        id: "pillars",
        name: "Pillars of Creation",
        ra: 274.719667,
        dec: -13.839436,
        views: [
            {
                id: "heic1501a",
                band: "Visible light",
                width: 960,
                height: 1002,
                observed: "September 2014",
                instrument: "WFC3/UVIS",
                filters: "F502N, F657N, F673N",
                credit: "NASA, ESA/Hubble and the Hubble Heritage Team",
                description: "Visible light shows the shapes of the dense pillars of gas and dust.",
                archive: "https://archive.stsci.edu/prepds/heritage/m16/",
            },
            {
                id: "heic1501b",
                band: "Near-infrared",
                width: 960,
                height: 900,
                observed: "September 2014",
                instrument: "WFC3/IR",
                filters: "F110W, F160W",
                credit: "NASA, ESA/Hubble and the Hubble Heritage Team",
                description: "Near-infrared light passes through some of the dust, revealing more stars in and behind the pillars.",
                archive: "https://archive.stsci.edu/prepds/heritage/m16/",
            },
        ],
    },
    {
        id: "ring-nebula",
        name: "Ring Nebula",
        ra: 283.396708,
        dec: 33.028925,
        views: [
            {
                id: "heic1310a",
                band: "Visible light",
                width: 960,
                height: 960,
                observed: "September 19, 2011",
                instrument: "WFC3/UVIS",
                filters: "F469N, F487N, F502N, F645N, F656N, F658N, F673N",
                credit: "NASA, ESA, and C. Robert O’Dell (Vanderbilt University).",
                description: "Glowing gas traces material shed by the dying star at the center.",
                archive: "https://science.nasa.gov/asset/hubble/hubble-captures-a-ring/",
            },
        ],
    },
    {
        id: "andromeda",
        name: "Andromeda Galaxy",
        ra: 10.932417,
        dec: 41.385811,
        views: [
            {
                id: "heic2501a",
                band: "Visible and near-infrared",
                width: 960,
                height: 225,
                observed: "July 2010 – December 2022",
                instrument: "ACS",
                filters: "F475W, F814W",
                credit: "NASA, ESA, B. Williams (University of Washington)",
                description: "The mosaic resolves individual stars across much of our neighboring spiral galaxy.",
                archive: "https://science.nasa.gov/asset/hubble/hubble-m31-phatphast-mosaic/",
            },
        ],
    },
] as const satisfies readonly SkyObservation[];

export type SkyObservationId = typeof SKY_OBSERVATIONS[number]["id"];
