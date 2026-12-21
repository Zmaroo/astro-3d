import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const origin = process.env.ASTRO_3D_TEST_URL ?? "http://127.0.0.1:3000";
const natalEndpoint = new URL("/api/natal/chart", origin);

// Load the production chart rules the same way the Node chart tests do.
async function compile(name, references = {}) {
    const source = await readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    let code = outputText;
    for (const [specifier, url] of Object.entries(references)) {
        code = code.replace(JSON.stringify(specifier), JSON.stringify(url));
    }
    return `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
}

const [time, asteroids, fixedStars, derivedPoints] = await Promise.all(
    ["time", "asteroids", "fixedStars", "derivedPoints"].map((name) => compile(name)),
);
const ephemeris = await compile("ephemeris", { "./time": time, three: import.meta.resolve("three") });
const astrology = await compile("astrology", {
    "./time": time, "./ephemeris": ephemeris, "./asteroids": asteroids,
    "./fixedStars": fixedStars, "./derivedPoints": derivedPoints,
});
const { chartFromPositions } = await import(astrology);
const { historicalWindowChanges } = await import(await compile("historicalWindowTransitions", {
    "./astrology": astrology,
}));

const halfMinute = { earlierMinutes: 0.5, laterMinutes: 0.5 };
const sourceClock = { calendar: "julian", scale: "local-apparent" };
const nuremberg = {
    latitude: 49.45, longitude: 11 + 5 / 60, houseSystem: "placidus",
    derivedPoints: ["interpolated-black-moon-lilith"],
};
const cases = [
    {
        name: "Halley at Crane Court, start of totality",
        source: "https://doi.org/10.1098/rstl.1714.0025",
        payload: {
            historical: { ...sourceClock, dateTime: "1715-04-22T09:09:03" },
            latitude: 51.51438383581459, longitude: -0.1092168657445023,
            houseSystem: "placidus", derivedPoints: ["interpolated-black-moon-lilith"],
        },
        window: halfMinute,
        probes: [[0, 30]],
        repeatChange: { kind: "house", target: "Jupiter" },
    },
    {
        name: "Walther at Nuremberg, first contact",
        source: "https://www.e-rara.ch/zut/content/zoom/5969424",
        payload: {
            ...nuremberg, historical: { ...sourceClock, dateTime: "1485-03-16T15:26:00" },
        },
        window: halfMinute,
        probes: [[-30, 0]],
    },
    {
        name: "Walther at Nuremberg, last contact",
        source: "https://www.e-rara.ch/zut/content/zoom/5969424",
        payload: {
            ...nuremberg, historical: { ...sourceClock, dateTime: "1485-03-16T17:28:00" },
        },
        window: halfMinute,
        probes: [],
    },
    {
        name: "Aligned near-Arctic-circle sign, house, and aspect stress test",
        source: "Constructed DE440 chart with local sidereal angle near 270° at +30 s.",
        payload: {
            historical: { calendar: "gregorian", scale: "ut1", dateTime: "2000-01-01T12:00:00" },
            latitude: 66.54, longitude: -10.582414593854935, houseSystem: "equal",
        },
        window: { earlierMinutes: 0, laterMinutes: 1 },
        probes: [[0, 60]],
        repeatNearSeconds: 30,
    },
    {
        name: "Aligned polar daylight pulse with matching endpoints",
        source: "Constructed DE440 chart with an approximately 9-second geometric daylight interval near polar solar culmination.",
        payload: {
            historical: { calendar: "gregorian", scale: "ut1", dateTime: "2000-01-22T12:00:00" },
            latitude: 70.23162324664182, longitude: 2.874241695179908,
            houseSystem: "equal", derivedPoints: ["part-of-fortune"],
        },
        window: { earlierMinutes: 0, laterMinutes: 1 },
        probes: [[0, 60]],
        repeatChange: { kind: "fortune-sect", target: "Part of Fortune" },
    },
];

async function chartRequest(payload) {
    const response = await fetch(natalEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const chart = await response.json();
    assert.equal(response.status, 200, JSON.stringify(chart));
    assert.equal(chart.engineVersion, "0.29.1");
    return chart;
}

function explicitClockReading(historical, offsetSeconds) {
    // These frozen fixtures stay within one recorded day. No JS calendar or UTC
    // conversion enters the oracle, so each timestamp goes through its own API call.
    const [date, clock] = historical.dateTime.split("T");
    const [hours, minutes, seconds] = clock.split(":").map(Number);
    const shifted = hours * 3600 + minutes * 60 + seconds + offsetSeconds;
    assert.ok(Number.isInteger(shifted) && shifted >= 0 && shifted < 86400);
    const parts = [Math.floor(shifted / 3600), Math.floor((shifted % 3600) / 60), shifted % 60];
    return { ...historical, dateTime: `${date}T${parts.map((part) => String(part).padStart(2, "0")).join(":")}` };
}

function changes(samples) {
    const charts = samples.map((sample) => {
        assert.equal(sample.status, "calculated");
        return chartFromPositions(
            sample.longitudes, sample.houseCusps, sample,
            sample.lunarNodes, sample.asteroids, sample,
        );
    });
    return charts.slice(1).flatMap((next, index) => (
        historicalWindowChanges(charts[index], next).map((change) => ({
            startOffsetSeconds: samples[index].offsetSeconds,
            endOffsetSeconds: samples[index + 1].offsetSeconds,
            ...change,
        }))
    ));
}

function detected(oracle, measured) {
    return oracle.filter((event) => measured.some((change) => (
        event.kind === change.kind && event.target === change.target && event.label === change.label
        && Math.max(event.startOffsetSeconds, change.startOffsetSeconds)
            < Math.min(event.endOffsetSeconds, change.endOffsetSeconds)
    )));
}

function result(samples, oracle) {
    const measured = changes(samples);
    const matched = new Set(detected(oracle, measured));
    return {
        sampleOffsetsSeconds: samples.map((sample) => sample.offsetSeconds),
        matchedOneSecondChangeCount: matched.size,
        observedBrackets: measured,
        missedOracleChanges: oracle.filter((event) => !matched.has(event)),
    };
}

async function benchmark(testCase) {
    const { name, source, payload, window, probes, repeatNearSeconds, repeatChange } = testCase;
    const request = { ...payload, historicalTimeWindow: window };
    const baseline = (await chartRequest(request)).timingSensitivity.timeWindow.samples;
    const oracleSamples = [];
    const offsets = Array.from(
        { length: 1 + 60 * (window.earlierMinutes + window.laterMinutes) },
        (_, index) => index - window.earlierMinutes * 60,
    );
    for (let start = 0; start < offsets.length; start += 5) {
        oracleSamples.push(...await Promise.all(offsets.slice(start, start + 5).map(async (offsetSeconds) => ({
            ...await chartRequest({
                ...payload, historical: explicitClockReading(payload.historical, offsetSeconds),
            }),
            status: "calculated", offsetSeconds,
        }))));
    }
    const oracle = changes(oracleSamples);
    const refined = new Map(baseline.map((sample) => [sample.offsetSeconds, sample]));
    const ordered = () => [...refined.values()].sort((a, b) => a.offsetSeconds - b.offsetSeconds);

    async function refine(startOffsetSeconds, endOffsetSeconds) {
        const { timingSensitivity } = await chartRequest({
            ...request, historicalTimeWindowRefinement: { startOffsetSeconds, endOffsetSeconds },
        });
        const { samples } = timingSensitivity.timeWindow;
        assert.equal(samples[0].offsetSeconds, startOffsetSeconds);
        assert.equal(samples.at(-1).offsetSeconds, endOffsetSeconds);
        for (const sample of samples) refined.set(sample.offsetSeconds, sample);
    }

    for (const [start, end] of probes) await refine(start, end);
    const firstRefinement = result(ordered(), oracle);
    let repeatBracket;
    if (repeatChange) {
        const change = firstRefinement.observedBrackets.find(({ kind, target }) => (
            kind === repeatChange.kind && target === repeatChange.target
        ));
        assert.ok(change, `${name} did not detect ${repeatChange.target}`);
        repeatBracket = [change.startOffsetSeconds, change.endOffsetSeconds];
    }
    if (repeatNearSeconds !== undefined) {
        const samples = ordered();
        const right = samples.findIndex(({ offsetSeconds }) => offsetSeconds > repeatNearSeconds);
        assert.ok(right > 0);
        repeatBracket = [samples[right - 1].offsetSeconds, samples[right].offsetSeconds];
    }
    if (repeatBracket) await refine(...repeatBracket);
    return {
        name, source, payload, window, probes, repeatBracket,
        oracleSampleCount: oracleSamples.length,
        oracleChanges: oracle,
        initial: result(baseline, oracle),
        firstRefinement,
        repeatRefinement: repeatBracket ? result(ordered(), oracle) : undefined,
    };
}

const reports = [];
for (const testCase of cases) reports.push(await benchmark(testCase));
console.log(JSON.stringify({
    engineVersion: "0.29.1",
    oracleClockStepSeconds: 1,
    bracketMatch: "Same observed change and overlapping recorded-clock sample brackets",
    cases: reports,
}, null, 2));
