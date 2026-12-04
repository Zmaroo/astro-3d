import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

async function compile(name, references = {}) {
    const source = await readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    let code = outputText;
    for (const [importPath, url] of Object.entries(references)) {
        code = code.replace(JSON.stringify(importPath), JSON.stringify(url));
    }
    return `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
}

const [time, asteroids, fixedStars] = await Promise.all(["time", "asteroids", "fixedStars"].map(name => compile(name)));
const ephemeris = await compile("ephemeris", { "./time": time, three: import.meta.resolve("three") });
const { chartFromPositions } = await import(await compile("astrology", {
    "./time": time, "./asteroids": asteroids, "./fixedStars": fixedStars, "./ephemeris": ephemeris,
}));
const { appendNatalPoints } = await import(await compile("natalChart", { "./asteroids": asteroids }));
const { selectedFixedStarNames } = await import(fixedStars);

const longitudes = {
    Sun: 359, Moon: 161, Mercury: 10, Venus: 52, Mars: 72, Jupiter: 101,
    Saturn: 210, Uranus: 300, Neptune: 145, Pluto: 46,
};
const cusps = Array.from({ length: 12 }, (_, index) => index * 30);

test("Natal aspects include all calculated points and wrap across 0°", () => {
    const chart = chartFromPositions(
        longitudes, cusps, { ascendant: 0, midheaven: 272 },
        { model: "true", north: 90, south: 270 },
        { Ceres: { longitude: 122, speed: -0.1 } },
        { planetLongitudeSpeeds: { Mercury: -0.5, Venus: 0.5 }, fixedStarLongitudes: { Regulus: 361 } },
    );
    assert.equal(chart.planets.find(({ name }) => name === "Mercury").speed, -0.5);
    assert.equal(chart.planets.find(({ name }) => name === "Venus").speed, 0.5);
    assert.equal(chart.asteroids[0].speed, -0.1);
    assert.deepEqual(chart.fixedStars, [{ name: "Regulus", lon: 1, sign: "Aries", signDegree: 1, house: 1 }]);

    const aspect = (first, second) => chart.aspects.find(
        ({ planet1, planet2 }) => (planet1 === first && planet2 === second) || (planet1 === second && planet2 === first),
    );
    assert.equal(aspect("Sun", "Regulus")?.orb, 2);
    assert.equal(aspect("Regulus", "Ceres")?.type, "Trine");
    assert.equal(aspect("Venus", "Pluto")?.type, "Conjunction");
    assert.equal(aspect("Uranus", "Ceres")?.type, "Opposition");
    assert.equal(aspect("Ascendant", "Regulus")?.orb, 1);
    assert.equal(aspect("Midheaven", "South Node")?.orb, 2);
    assert.equal(aspect("North Node", "South Node")?.orb, 0);
    assert.equal(aspect("Spica", "Sun"), undefined);
    assert.ok(chart.aspects.every(({ orb }, index) => index === 0 || orb >= chart.aspects[index - 1].orb));
    assert.equal(new Set(chart.aspects.map(({ planet1, planet2 }) => [planet1, planet2].sort().join(":"))).size, chart.aspects.length);
});

test("Fixed-star selections survive query serialization and omit unknown names", () => {
    const selected = selectedFixedStarNames(new URLSearchParams("fixedStar=Spica&fixedStar=Regulus&fixedStar=Spica&fixedStar=Unknown"));
    const query = appendNatalPoints(new URLSearchParams(), { asteroids: ["Ceres"], fixedStars: selected });
    assert.deepEqual(query.getAll("asteroid"), ["Ceres"]);
    assert.deepEqual(query.getAll("fixedStar"), ["Regulus", "Spica"]);
    assert.deepEqual(selectedFixedStarNames(query), selected);
    assert.deepEqual(selectedFixedStarNames(new URLSearchParams()), []);
});
