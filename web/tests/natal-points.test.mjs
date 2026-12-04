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

const [time, asteroids, fixedStars, derivedPoints] = await Promise.all(
    ["time", "asteroids", "fixedStars", "derivedPoints"].map(name => compile(name)),
);
const ephemeris = await compile("ephemeris", { "./time": time, three: import.meta.resolve("three") });
const { chartFromPositions } = await import(await compile("astrology", {
    "./time": time, "./asteroids": asteroids, "./fixedStars": fixedStars,
    "./derivedPoints": derivedPoints, "./ephemeris": ephemeris,
}));
const { appendNatalPoints } = await import(await compile("natalChart", { "./asteroids": asteroids }));
const { selectedFixedStarNames } = await import(fixedStars);
const { selectedDerivedPoints } = await import(derivedPoints);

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
    const query = appendNatalPoints(new URLSearchParams(), {
        asteroids: ["Ceres"], fixedStars: selected, derivedPoints: [],
    });
    assert.deepEqual(query.getAll("asteroid"), ["Ceres"]);
    assert.deepEqual(query.getAll("fixedStar"), ["Regulus", "Spica"]);
    assert.deepEqual(selectedFixedStarNames(query), selected);
    assert.deepEqual(selectedFixedStarNames(new URLSearchParams()), []);
});

test("Calculated points use chart houses and aspects, and skip an undefined Vertex", () => {
    const chart = chartFromPositions(longitudes, cusps, { ascendant: 0, midheaven: 272 }, undefined, undefined, {
        derivedPointLongitudes: { "mean-black-moon-lilith": 360, vertex: null, "part-of-fortune": 123 },
        partOfFortuneSect: "night",
    });

    assert.deepEqual(chart.derivedPoints, [
        { id: "mean-black-moon-lilith", name: "Mean Black Moon Lilith", lon: 0, sign: "Aries", signDegree: 0, house: 1 },
        { id: "part-of-fortune", name: "Part of Fortune", lon: 123, sign: "Leo", signDegree: 3, house: 5 },
    ]);
    assert.equal(chart.partOfFortuneSect, "night");
    assert.ok(chart.aspects.some(({ planet1, planet2, type, orb }) => (
        planet1 === "Mean Black Moon Lilith" && planet2 === "Part of Fortune" && type === "Trine" && orb === 3
    )));
    assert.ok(!chart.aspects.some(({ planet1, planet2 }) => [planet1, planet2].includes("Vertex")));

    const defined = chartFromPositions(longitudes, cusps, undefined, undefined, undefined, {
        derivedPointLongitudes: { vertex: 180 },
    });
    assert.equal(defined.derivedPoints[0].house, 7);
    assert.ok(defined.aspects.some(({ planet1, planet2 }) => [planet1, planet2].includes("Vertex")));
});

test("Calculated point links preserve known IDs without duplicates", () => {
    const selected = selectedDerivedPoints(new URLSearchParams(
        "derivedPoint=vertex&derivedPoint=part-of-fortune&derivedPoint=unknown&derivedPoint=vertex&derivedPoint=mean-black-moon-lilith",
    ));
    assert.deepEqual(selected, ["mean-black-moon-lilith", "vertex", "part-of-fortune"]);
    const query = appendNatalPoints(new URLSearchParams({ nodes: "true" }), {
        asteroids: [], fixedStars: ["Spica"], derivedPoints: selected,
    });
    assert.equal(query.get("nodes"), "true");
    assert.deepEqual(query.getAll("fixedStar"), ["Spica"]);
    assert.deepEqual(query.getAll("derivedPoint"), selected);
    assert.deepEqual(selectedDerivedPoints(query), selected);
    assert.deepEqual(selectedDerivedPoints(new URLSearchParams()), []);
});
