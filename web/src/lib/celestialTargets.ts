export interface CelestialImage {
    src: string;
    width: number;
    height: number;
    credit: string;
    source: string;
}

export interface CelestialTarget {
    id: string;
    name: string;
    category: "Stars" | "Galaxies" | "Black holes" | "Planet systems";
    ra: number;
    dec: number;
    distanceLy: number | null;
    description: string;
    source: string;
    sourceLabel: string;
    image?: CelestialImage;
}

// Fixed ICRS sky directions in degrees. Stellar positions use the J2000 epoch.
export const CELESTIAL_TARGETS = [
    {
        id: "proxima-centauri",
        name: "Proxima Centauri",
        category: "Stars",
        ra: 217.4289422,
        dec: -62.6794902,
        distanceLy: 4.25,
        description: "The closest star beyond the Sun is a red dwarf in the Alpha Centauri system. Hubble’s image shows its light as an unresolved point.",
        source: "https://esahubble.org/images/potw1343a/",
        sourceLabel: "ESA/Hubble observation",
        image: {
            src: "/textures/celestial/proxima-centauri.webp",
            width: 604,
            height: 592,
            credit: "ESA/Hubble & NASA",
            source: "https://esahubble.org/images/potw1343a/",
        },
    },
    {
        id: "barnards-star",
        name: "Barnard’s Star",
        category: "Stars",
        ra: 269.452077,
        dec: 4.693365,
        distanceLy: 5.96,
        description: "This nearby red dwarf moves unusually quickly across the sky. Astronomers have measured four small planets orbiting it.",
        source: "https://science.nasa.gov/universe/exoplanets/discovery-alert-four-little-planets-one-big-step/",
        sourceLabel: "NASA discovery summary",
    },
    {
        id: "sirius",
        name: "Sirius",
        category: "Stars",
        ra: 101.2871553,
        dec: -16.7161159,
        distanceLy: 8.61,
        description: "Sirius A is the brightest star in Earth’s night sky. Its white-dwarf companion, Sirius B, appears as a faint dot to its lower left in the Hubble image.",
        source: "https://arxiv.org/abs/1703.10625",
        sourceLabel: "Sirius astrometry study",
        image: {
            src: "/textures/celestial/sirius.webp",
            width: 369,
            height: 403,
            credit: "NASA, ESA, H. Bond (STScI), and M. Barstow (University of Leicester)",
            source: "https://esahubble.org/images/heic0516a/",
        },
    },
    {
        id: "epsilon-eridani",
        name: "Epsilon Eridani",
        category: "Stars",
        ra: 53.2326873,
        dec: -9.4582587,
        distanceLy: 10.5,
        description: "A nearby star in Eridanus with a debris disk and a giant planet. Infrared observations reveal warm dust around the star.",
        source: "https://science.nasa.gov/universe/exoplanets/sofia-confirms-nearby-planetary-system-is-similar-to-our-own/",
        sourceLabel: "NASA SOFIA observations",
    },
    {
        id: "vega",
        name: "Vega",
        category: "Stars",
        ra: 279.2347348,
        dec: 38.783689,
        distanceLy: 25,
        description: "The brightest star in Lyra and one corner of the Summer Triangle. Infrared telescopes have mapped a broad disk of dust around it.",
        source: "https://science.nasa.gov/solar-system/skywatching/night-sky-network/summer-triangle-corner-vega/",
        sourceLabel: "NASA star guide",
    },
    {
        id: "polaris",
        name: "Polaris",
        category: "Stars",
        ra: 37.9541663,
        dec: 89.2640963,
        distanceLy: 446.5,
        description: "The North Star sits close to the north celestial pole. Hubble resolved a close companion in this triple-star system.",
        source: "https://arxiv.org/abs/2407.09641",
        sourceLabel: "CHARA and Gaia study",
    },
    {
        id: "m33",
        name: "Triangulum Galaxy",
        category: "Galaxies",
        ra: 23.4919167,
        dec: 30.6716833,
        distanceLy: 3_000_000,
        description: "A nearby spiral galaxy also called Messier 33. Hubble’s mosaic resolves stars and clusters in its central region and inner arms.",
        source: "https://esahubble.org/images/heic1901a/",
        sourceLabel: "ESA/Hubble mosaic",
        image: {
            src: "/textures/celestial/m33.webp",
            width: 1280,
            height: 720,
            credit: "NASA, ESA, and M. Durbin, J. Dalcanton, and B. F. Williams (University of Washington)",
            source: "https://esahubble.org/images/heic1901a/",
        },
    },
    {
        id: "m51",
        name: "Whirlpool Galaxy",
        category: "Galaxies",
        ra: 202.4680833,
        dec: 47.213175,
        distanceLy: 25_000_000,
        description: "Messier 51’s spiral arms are traced by stars, dust and gas. Its smaller companion appears beside the tip of one arm.",
        source: "https://esahubble.org/images/heic0506a/",
        sourceLabel: "ESA/Hubble image",
        image: {
            src: "/textures/celestial/m51.webp",
            width: 1280,
            height: 888,
            credit: "NASA, ESA, S. Beckwith (STScI), and The Hubble Heritage Team (STScI/AURA)",
            source: "https://esahubble.org/images/heic0506a/",
        },
    },
    {
        id: "sgr-a",
        name: "Sagittarius A*",
        category: "Black holes",
        ra: 266.4168333,
        dec: -29.0078444,
        distanceLy: 27_000,
        description: "The Milky Way’s central black hole has about four million times the Sun’s mass. The Event Horizon Telescope reconstructed this radio image of the emission around its shadow.",
        source: "https://www.eso.org/public/news/eso2208-eht-mw/",
        sourceLabel: "ESO and EHT discovery release",
        image: {
            src: "/textures/celestial/sgr-a.webp",
            width: 1280,
            height: 1280,
            credit: "EHT Collaboration",
            source: "https://www.eso.org/public/images/eso2208-eht-mwa/",
        },
    },
    {
        id: "m87",
        name: "M87*",
        category: "Black holes",
        ra: 187.7059167,
        dec: 12.3911222,
        distanceLy: 55_000_000,
        description: "The central black hole in the galaxy Messier 87. The Event Horizon Telescope’s 1.3 mm observations revealed a bright ring of emission around its shadow.",
        source: "https://www.eso.org/public/news/eso1907/",
        sourceLabel: "ESO and EHT discovery release",
        image: {
            src: "/textures/celestial/m87.webp",
            width: 1280,
            height: 746,
            credit: "EHT Collaboration",
            source: "https://www.eso.org/public/images/eso1907a/",
        },
    },
    {
        id: "trappist-1",
        name: "TRAPPIST-1",
        category: "Planet systems",
        ra: 346.626375,
        dec: -5.0434611,
        distanceLy: 41,
        description: "Seven confirmed, Earth-sized planets orbit this ultra-cool dwarf star. The marker locates their host star in Aquarius.",
        source: "https://exoplanetarchive.ipac.caltech.edu/overview/TRAPPIST-1",
        sourceLabel: "NASA Exoplanet Archive",
    },
] as const satisfies readonly CelestialTarget[];

export type CelestialTargetId = typeof CELESTIAL_TARGETS[number]["id"];
