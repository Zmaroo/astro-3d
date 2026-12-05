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
const astrology = await compile("astrology", {
    "./time": time, "./asteroids": asteroids, "./fixedStars": fixedStars,
    "./derivedPoints": derivedPoints, "./ephemeris": ephemeris,
});
const { chartFromPositions } = await import(astrology);
const natalChart = await compile("natalChart", { "./asteroids": asteroids });
const { appendNatalPoints, matchesNatalPositionSettings } = await import(natalChart);
const { selectedFixedStarNames } = await import(fixedStars);
const { selectedDerivedPoints } = await import(derivedPoints);
const natalChartLink = await compile("natalChartLink", {
    "./asteroids": asteroids, "./derivedPoints": derivedPoints, "./fixedStars": fixedStars, "./natalChart": natalChart,
});
const { chartResultLink, houseComparisonLink, natalChartRequest, readNatalChartLink } = await import(natalChartLink);
const { loadHouseComparison } = await import(await compile("houseComparison", {
    "./astrology": astrology, "./natalChart": natalChart, "./natalChartLink": natalChartLink,
}));

const longitudes = {
    Sun: 359, Moon: 161, Mercury: 10, Venus: 52, Mars: 72, Jupiter: 101,
    Saturn: 210, Uranus: 300, Neptune: 145, Pluto: 46,
};
const cusps = Array.from({ length: 12 }, (_, index) => index * 30);

test("Historical time window settings survive result, edit, and house comparison links", () => {
    const query = new URLSearchParams({
        historical: "1715-04-22T09:09:03", calendar: "julian", scale: "local-apparent",
        earlierMinutes: "0.25", laterMinutes: "4", lat: "51.51438", lon: "-0.10922", house: "placidus",
    });
    const parsed = readNatalChartLink(query);
    assert.ok(parsed.input, parsed.message);
    const expected = { earlierMinutes: 0.25, laterMinutes: 4 };
    assert.deepEqual(natalChartRequest(parsed.input).historicalTimeWindow, expected);
    assert.equal(
        Object.hasOwn(natalChartRequest(parsed.input, "equal", { includeHistoricalTimeWindow: false }), "historicalTimeWindow"),
        false,
    );
    for (const link of [chartResultLink(parsed.input), houseComparisonLink(parsed.input), parsed.editHref]) {
        const { searchParams } = new URL(link, "http://localhost");
        assert.equal(searchParams.get("earlierMinutes"), "0.25");
        assert.equal(searchParams.get("laterMinutes"), "4");
        assert.deepEqual(natalChartRequest(readNatalChartLink(searchParams).input).historicalTimeWindow, expected);
    }
});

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
        "derivedPoint=vertex&derivedPoint=part-of-fortune&derivedPoint=unknown&derivedPoint=vertex"
        + "&derivedPoint=mean-black-moon-lilith&derivedPoint=true-black-moon-lilith&derivedPoint=interpolated-black-moon-lilith",
    ));
    assert.deepEqual(selected, [
        "mean-black-moon-lilith", "true-black-moon-lilith", "interpolated-black-moon-lilith", "vertex", "part-of-fortune",
    ]);
    const query = appendNatalPoints(new URLSearchParams({ nodes: "true" }), {
        asteroids: [], fixedStars: ["Spica"], derivedPoints: selected,
    });
    assert.equal(query.get("nodes"), "true");
    assert.deepEqual(query.getAll("fixedStar"), ["Spica"]);
    assert.deepEqual(query.getAll("derivedPoint"), selected);
    assert.deepEqual(selectedDerivedPoints(query), selected);
    assert.deepEqual(selectedDerivedPoints(new URLSearchParams()), []);
});

test("True and interpolated Lilith keep separate chart positions and aspect labels", () => {
    const chart = chartFromPositions(longitudes, cusps, undefined, undefined, undefined, {
        derivedPointLongitudes: { "true-black-moon-lilith": 1, "interpolated-black-moon-lilith": 59 },
    });
    assert.deepEqual(chart.derivedPoints.map(({ id, name, house }) => ({ id, name, house })), [
        { id: "true-black-moon-lilith", name: "True Black Moon Lilith", house: 1 },
        { id: "interpolated-black-moon-lilith", name: "Interpolated Black Moon Lilith", house: 2 },
    ]);
    assert.ok(chart.aspects.some(({ planet1, planet2, type }) =>
        [planet1, planet2].includes("True Black Moon Lilith") && type === "Conjunction",
    ));
    assert.ok(chart.aspects.some(({ planet1, planet2, type }) =>
        [planet1, planet2].includes("Interpolated Black Moon Lilith") && type === "Sextile",
    ));
});

test("A comparison keeps the exact historical settings and selected points when returning to the chart", () => {
    const query = new URLSearchParams({
        historical: "-0584-05-28T12:00", calendar: "julian", scale: "local-apparent", deltaT: "ancient-compatibility",
        lat: "39", lon: "30", zodiac: "lahiri", frame: "vondrak", house: "alcabitius", nodes: "true",
        position: "geometric", observer: "topocentric", elevation: "-37.5",
        fixedStar: "Regulus", asteroid: "Ceres",
    });
    query.append("derivedPoint", "true-black-moon-lilith");
    query.append("derivedPoint", "interpolated-black-moon-lilith");
    query.append("derivedPoint", "vertex");
    const { input, editHref } = readNatalChartLink(query);
    assert.equal(input.houseSystem, "alcabitius");
    const editor = new URL(editHref, "http://localhost");
    for (const key of ["position", "observer", "elevation"]) {
        assert.equal(editor.searchParams.get(key), query.get(key));
    }
    const compare = new URL(houseComparisonLink(input), "http://localhost");
    assert.equal(compare.pathname, "/chart/compare");
    const { input: fromComparison } = readNatalChartLink(compare.searchParams);
    assert.deepEqual(fromComparison, input);
    const returnLink = new URL(chartResultLink(fromComparison), "http://localhost");
    assert.equal(returnLink.pathname, "/chart/result");
    assert.deepEqual(readNatalChartLink(returnLink.searchParams).input, input);
    assert.deepEqual(natalChartRequest(fromComparison, "whole-sign"), {
        historical: { dateTime: "-0584-05-28T12:00", calendar: "julian", scale: "local-apparent" },
        deltaTModel: "ancient-compatibility", latitude: 39, longitude: 30, houseSystem: "whole-sign", zodiac: "lahiri", eclipticFrame: "vondrak",
        positionMode: "geometric", observer: "topocentric", elevationM: -37.5,
    });
});

test("The comparison preserves a resolved UTC instant at full precision and lets legacy links return to editing", () => {
    const instant = "2055-05-11T04:00:07.807941Z";
    const query = new URLSearchParams({ instant, tz: "UTC", lat: "80", lon: "0", house: "campanus" });
    const { input } = readNatalChartLink(query);
    assert.equal(natalChartRequest(input, "regiomontanus").instant, instant);
    assert.equal(input.positionMode, "apparent");
    assert.equal(input.observer, "geocentric");
    assert.equal(input.elevationM, 0);
    assert.equal(matchesNatalPositionSettings({}, input), true);
    assert.equal(matchesNatalPositionSettings({ observer: "geocentric" }, input), false);
    assert.equal(matchesNatalPositionSettings({}, { ...input, observer: "topocentric" }), false);
    assert.equal(new URL(chartResultLink(input), "http://localhost").searchParams.has("observer"), false);
    const legacy = readNatalChartLink(new URLSearchParams({ date: "2000-01-15T12:00:00", house: "placidus", fixedStar: "Regulus" }));
    assert.match(legacy.message, /birthplace time zone/);
    const editor = new URL(legacy.editHref, "http://localhost");
    assert.equal(editor.searchParams.get("date"), "2000-01-15T12:00:00");
    assert.equal(editor.searchParams.get("fixedStar"), "Regulus");
});

test("The chart link reports invalid position settings with a way to edit them", () => {
    const valid = { instant: "2000-01-15T19:00:00Z", tz: "America/Denver", lat: "39.74", lon: "-104.99", house: "alcabitius" };
    for (const [settings, error] of [
        [{ position: "unknown" }, /invalid position mode/],
        [{ observer: "unknown" }, /invalid observer/],
        [{ elevation: "1609" }, /invalid elevation/],
        [{ observer: "topocentric", elevation: "Infinity" }, /invalid elevation/],
        [{ observer: "topocentric", elevation: "" }, /invalid elevation/],
    ]) {
        const result = readNatalChartLink(new URLSearchParams({ ...valid, ...settings }));
        assert.match(result.message, error);
        assert.equal(new URL(result.editHref, "http://localhost").pathname, "/chart");
    }
});

test("The comparison respects the local service queue and retains every house system when one is unavailable", async (context) => {
    const instant = "2055-05-11T04:00:07.807941Z";
    const { input } = readNatalChartLink(new URLSearchParams({
        instant, tz: "UTC", lat: "80", lon: "0", house: "placidus",
        position: "geometric", observer: "topocentric", elevation: "250",
    }));
    let active = 0;
    let peak = 0;
    context.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "/api/natal/chart");
        const body = JSON.parse(options.body);
        assert.equal(body.instant, instant);
        assert.equal(body.positionMode, "geometric");
        assert.equal(body.observer, "topocentric");
        assert.equal(body.elevationM, 250);
        peak = Math.max(peak, ++active);
        await new Promise((resolve) => setImmediate(resolve));
        active--;
        if (body.houseSystem === "placidus") return Response.json({ code: "house_unavailable" }, { status: 422 });
        return Response.json({
            instant, zodiac: "tropical", eclipticFrame: "standard", houseSystem: body.houseSystem,
            positionMode: body.positionMode, observer: body.observer, elevationM: body.houseSystem === "equal" ? 0 : body.elevationM,
            longitudes, houseCusps: cusps, ascendant: 0, midheaven: 270,
        });
    });
    const rows = await loadHouseComparison(input, new AbortController().signal);
    assert.equal(peak, 1);
    assert.deepEqual(rows.map(({ id }) => id), [
        "placidus", "equal", "equal-mc", "vehlow", "whole-sign",
        "porphyry", "sripati", "alcabitius", "koch", "regiomontanus", "campanus",
    ]);
    assert.equal(rows[0].status, "unavailable");
    assert.equal(rows.find(({ id }) => id === "equal").status, "unavailable");
    assert.equal(rows.filter(({ status }) => status === "ready").length, 9);
});
