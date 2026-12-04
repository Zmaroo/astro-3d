import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/scenePlanetPositions.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { SCENE_BODIES, eclipticToScenePosition, fetchScenePlanetWindow, scenePlanetPositionsAt, scenePlanetWindowStart } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

const STEP_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const epoch = Date.parse("2000-01-01T12:00:00Z");
const start = scenePlanetWindowStart(epoch);
const startRotation = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const endRotation = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];

function sampleWindow(windowStart) {
    const initial = (windowStart - start) / STEP_MS;
    const values = Array.from({ length: 241 }, (_, index) => initial + index);
    return {
        start: windowStart,
        positions: Object.fromEntries(SCENE_BODIES.map((body, index) => [
            body, values.map((value) => [index, value, index - value]),
        ])),
    };
}

test("All nine bodies interpolate together in AU and retain exact endpoint samples", () => {
    const window = sampleWindow(start);
    const state = scenePlanetPositionsAt([window], start + 2.5 * STEP_MS);
    assert.deepEqual(state.positions, {
        Sun: [0, 2.5, -2.5], Moon: [1, 2.5, -1.5], Mercury: [2, 2.5, -0.5],
        Venus: [3, 2.5, 0.5], Mars: [4, 2.5, 1.5], Jupiter: [5, 2.5, 2.5],
        Saturn: [6, 2.5, 3.5], Uranus: [7, 2.5, 4.5], Neptune: [8, 2.5, 5.5],
    });
    assert.equal(state.skyRotation, null);
    for (const index of [0, 240]) {
        assert.deepEqual(
            scenePlanetPositionsAt([window], start + index * STEP_MS).positions,
            Object.fromEntries(SCENE_BODIES.map((body) => [body, window.positions[body][index]])),
        );
    }
    assert.equal(scenePlanetPositionsAt([window], start + 240 * STEP_MS + 1), null);
    assert.equal(scenePlanetPositionsAt([window], start - 1), null);
    assert.equal(scenePlanetPositionsAt([window], Number.NaN), null);
    assert.deepEqual(eclipticToScenePosition([2, 3, 5]), [2, 5, -3]);
});

test("A playback window overlaps the next key and an uncached scrub uses fallback", () => {
    const previous = sampleWindow(start);
    const next = sampleWindow(start + 4 * DAY_MS);
    const justAfterBoundary = next.start + DAY_MS / 2 + STEP_MS / 4;
    assert.equal(scenePlanetWindowStart(justAfterBoundary), next.start);
    assert.deepEqual(scenePlanetPositionsAt([previous], justAfterBoundary), scenePlanetPositionsAt([next], justAfterBoundary));

    const scrubbed = justAfterBoundary + 30 * DAY_MS;
    assert.equal(scenePlanetPositionsAt([previous, next], scrubbed), null);
    assert.notEqual(scenePlanetPositionsAt([sampleWindow(scenePlanetWindowStart(scrubbed)), next], scrubbed), null);

    const incomplete = { ...next, positions: { ...next.positions, Neptune: [] } };
    assert.equal(scenePlanetPositionsAt([incomplete], justAfterBoundary), null);
    assert.deepEqual(scenePlanetPositionsAt([incomplete, previous], justAfterBoundary), scenePlanetPositionsAt([next], justAfterBoundary));
    assert.equal(scenePlanetWindowStart(Number.NaN), null);
    assert.equal(scenePlanetWindowStart(Date.parse("+010000-01-01T00:00:00Z")), null);
});

test("Sky rotation uses the endpoints of the same window as the positions", () => {
    const previous = { ...sampleWindow(start), icrsToEcliptic: [startRotation, endRotation] };
    const next = sampleWindow(start + 4 * DAY_MS);

    for (const fraction of [0, 0.25, 1]) {
        const instant = start + fraction * 240 * STEP_MS;
        const state = scenePlanetPositionsAt([previous], instant);
        assert.deepEqual(state.skyRotation, { start: startRotation, end: endRotation, fraction });
    }

    const incomplete = { ...next, positions: { ...next.positions, Neptune: [] } };
    const overlap = next.start + 12 * STEP_MS;
    const recovered = scenePlanetPositionsAt([incomplete, previous], overlap);
    assert.deepEqual(recovered.skyRotation, { start: startRotation, end: endRotation, fraction: 0.85 });
    assert.equal(scenePlanetPositionsAt([next, previous], overlap).skyRotation, null);
});

test("A scene batch requires every complete sample list and the requested time grid", async (t) => {
    const window = sampleWindow(start);
    const request = { start: new Date(start).toISOString(), stepMinutes: 30, count: 241, includePluto: true, includeHalley: true };
    const signal = new AbortController().signal;
    const response = { ...request, start: request.start.replace(".000Z", "Z"), positions: window.positions };
    t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "/api/natal/scene-positions");
        assert.equal(options.signal, signal);
        assert.deepEqual(JSON.parse(options.body), request);
        return Response.json(response);
    });

    assert.deepEqual(await fetchScenePlanetWindow(start, signal), window);
    response.icrsToEcliptic = [startRotation, endRotation];
    assert.deepEqual(await fetchScenePlanetWindow(start, signal), { ...window, icrsToEcliptic: response.icrsToEcliptic });
    response.icrsToEcliptic = [startRotation, [[0, 1], [1, 0], [0, 0]]];
    assert.deepEqual(await fetchScenePlanetWindow(start, signal), window);
    const pluto = Array.from({ length: 241 }, (_, index) => [30, index, -2]);
    const halley = Array.from({ length: 241 }, (_, index) => [6, -index, 3]);
    response.positions = { ...window.positions, Pluto: pluto, Halley: halley };
    const complete = await fetchScenePlanetWindow(start, signal);
    assert.deepEqual(scenePlanetPositionsAt([complete], start + 2.5 * STEP_MS).positions.Pluto, [30, 2.5, -2]);
    assert.deepEqual(scenePlanetPositionsAt([complete], start + 240 * STEP_MS).positions.Pluto, pluto[240]);
    assert.deepEqual(scenePlanetPositionsAt([complete], start + 2.5 * STEP_MS).positions.Halley, [6, -2.5, 3]);
    assert.deepEqual(scenePlanetPositionsAt([complete], start + 240 * STEP_MS).positions.Halley, halley[240]);
    response.positions = { ...window.positions, Pluto: [[30, 2, -2]], Halley: [[6, -2, 3]] };
    assert.deepEqual(await fetchScenePlanetWindow(start, signal), window);
    response.positions = { ...window.positions, Neptune: undefined };
    await assert.rejects(fetchScenePlanetWindow(start, signal), /Invalid scene position batch/);
    response.positions = { ...window.positions, Mercury: [[1, 2, 3]] };
    await assert.rejects(fetchScenePlanetWindow(start, signal), /Invalid scene position batch/);
    response.positions = window.positions;
    response.stepMinutes = 60;
    await assert.rejects(fetchScenePlanetWindow(start, signal), /Invalid scene position batch/);
});

test("An out-of-coverage batch returns no engine positions and an outage rejects", async (t) => {
    const signal = new AbortController().signal;
    let response = () => Response.json({ code: "date_out_of_range" }, { status: 422 });
    t.mock.method(globalThis, "fetch", async () => response());

    assert.equal(await fetchScenePlanetWindow(start, signal), null);
    response = () => Response.json({ code: "engine_unavailable" }, { status: 503 });
    await assert.rejects(fetchScenePlanetWindow(start, signal), /Invalid scene position batch/);
});
