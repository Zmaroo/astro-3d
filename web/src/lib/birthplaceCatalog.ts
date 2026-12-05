import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

import { normalizeBirthplaceQuery, type Birthplace } from "./birthplace";

type City = [
    id: number, name: string, latitude: number, longitude: number, timeZone: string,
    population: number, regionCode: string, districtCode: string, names: string,
];
type PlaceNames = Record<string, [name: string, asciiName: string]>;
type Catalog = {
    countries: Record<string, string>;
    regions: PlaceNames;
    districts: PlaceNames;
    cities: City[];
};

const unzip = promisify(gunzip);
const countryAliases: Record<string, string> = {
    usa: "us", "u s a": "us", "u s": "us",
    uk: "gb", "u k": "gb", "great britain": "gb",
};
const canadianPostalCodes: Record<string, string> = {
    "CA.01": "AB", "CA.02": "BC", "CA.03": "MB", "CA.04": "NB",
    "CA.05": "NL", "CA.07": "NS", "CA.08": "ON", "CA.09": "PE",
    "CA.10": "QC", "CA.11": "SK", "CA.12": "YT", "CA.13": "NT", "CA.14": "NU",
};
let catalogPromise: Promise<Catalog> | undefined;

async function loadCatalog(): Promise<Catalog> {
    const file = await readFile(join(process.cwd(), "data", "geonames-cities.json.gz"));
    return JSON.parse((await unzip(file)).toString("utf8")) as Catalog;
}

function matchesAddress(catalog: Catalog, city: City, qualifiers: string[]): boolean {
    const regionCode = city[6];
    const country = regionCode.slice(0, 2);
    const parts = [
        country, catalog.countries[country], canadianPostalCodes[regionCode] ?? regionCode.slice(3),
        ...(catalog.regions[regionCode] ?? []), ...(catalog.districts[city[7]] ?? []),
    ].map(normalizeBirthplaceQuery);
    return qualifiers.every((qualifier) => (
        parts.includes(qualifier) || parts.includes(countryAliases[qualifier])
    ));
}

function candidateNameRank(names: string, name: string, allowPrefix: boolean): number {
    if (names.startsWith(`\t${name}\t`)) return 0;
    if (names.includes(`\t${name}\t`)) return 1;
    return allowPrefix && names.includes(`\t${name}`) ? 2 : Infinity;
}

export async function searchBirthplaces(query: string): Promise<Birthplace[]> {
    const [name, ...qualifiers] = query.split(",").map(normalizeBirthplaceQuery).filter(Boolean);
    if (!name) return [];
    const catalog = await (catalogPromise ??= loadCatalog().catch((error: unknown) => {
        catalogPromise = undefined;
        throw error;
    }));
    const variants = [{ name, qualifiers, allowPrefix: true }];
    if (qualifiers.length === 0) {
        // Also accept unpunctuated qualifiers such as "Anaconda MT".
        for (let split = name.indexOf(" "); split >= 0; split = name.indexOf(" ", split + 1)) {
            variants.push({ name: name.slice(0, split), qualifiers: [name.slice(split + 1)], allowPrefix: false });
        }
    }

    const matches: { city: City; rank: number }[] = [];
    for (const city of catalog.cities) {
        let best = Infinity;
        for (const variant of variants) {
            const rank = candidateNameRank(city[8], variant.name, variant.allowPrefix);
            if (rank < best && (variant.qualifiers.length === 0 || matchesAddress(catalog, city, variant.qualifiers))) {
                best = rank;
            }
        }
        if (Number.isFinite(best)) matches.push({ city, rank: best });
    }
    matches.sort((a, b) => a.rank - b.rank || b.city[5] - a.city[5] || a.city[0] - b.city[0]);

    return matches.slice(0, 10).map(({ city }) => {
        const [id, cityName, latitude, longitude, timeZone, , region, district] = city;
        const label = [...new Set([
            cityName, catalog.districts[district]?.[0], catalog.regions[region]?.[0], catalog.countries[region.slice(0, 2)],
        ].filter(Boolean))].join(", ");
        return { id, label, latitude, longitude, timeZone };
    });
}
