import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/sunMoonScene.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { eclipticToScenePosition, fetchSunMoonWindow, sunMoonPositionsAt, sunMoonWindowStart } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

const STEP_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const epoch = Date.parse("2000-01-01T12:00:00Z");
const start = sunMoonWindowStart(epoch);

function sampleWindow(windowStart) {
    const initial = (windowStart - start) / STEP_MS;
    const values = Array.from({ length: 241 }, (_, index) => initial + index);
    return {
        start: windowStart,
        positions: {
            Sun: values.map((value) => [value, 0, 0]),
            Moon: values.map((value) => [1, value, 0 - value]),
        },
    };
}

test("Sun and Moon interpolate together in AU and retain exact endpoint samples", () => {
    const window = sampleWindow(start);
    assert.deepEqual(sunMoonPositionsAt([window], start + 2.5 * STEP_MS), {
        Sun: [2.5, 0, 0], Moon: [1, 2.5, -2.5],
    });
    assert.deepEqual(sunMoonPositionsAt([window], start + 240 * STEP_MS), {
        Sun: [240, 0, 0], Moon: [1, 240, -240],
    });
    assert.equal(sunMoonPositionsAt([window], start + 240 * STEP_MS + 1), null);
    assert.equal(sunMoonPositionsAt([window], start - 1), null);
    assert.equal(sunMoonPositionsAt([window], Number.NaN), null);
    assert.deepEqual(eclipticToScenePosition([2, 3, 5]), [2, 5, -3]);
});

test("A playback window overlaps the next key and an uncached scrub uses fallback", () => {
    const previous = sampleWindow(start);
    const next = sampleWindow(start + 4 * DAY_MS);
    const justAfterBoundary = next.start + DAY_MS / 2 + STEP_MS / 4;
    assert.equal(sunMoonWindowStart(justAfterBoundary), next.start);
    assert.deepEqual(sunMoonPositionsAt([previous], justAfterBoundary), sunMoonPositionsAt([next], justAfterBoundary));

    const scrubbed = justAfterBoundary + 30 * DAY_MS;
    assert.equal(sunMoonPositionsAt([previous, next], scrubbed), null);
    assert.notEqual(sunMoonPositionsAt([sampleWindow(sunMoonWindowStart(scrubbed)), next], scrubbed), null);

    const incomplete = { ...next, positions: { ...next.positions, Moon: [] } };
    assert.equal(sunMoonPositionsAt([incomplete], justAfterBoundary), null);
    assert.deepEqual(sunMoonPositionsAt([incomplete, previous], justAfterBoundary), sunMoonPositionsAt([next], justAfterBoundary));
    assert.equal(sunMoonWindowStart(Number.NaN), null);
    assert.equal(sunMoonWindowStart(Date.parse("+010000-01-01T00:00:00Z")), null);
});

test("A scene batch requires both complete sample lists and the requested time grid", async (t) => {
    const window = sampleWindow(start);
    const request = { start: new Date(start).toISOString(), stepMinutes: 30, count: 241 };
    const signal = new AbortController().signal;
    const response = { ...request, start: request.start.replace(".000Z", "Z"), positions: window.positions };
    t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "/api/natal/scene-positions");
        assert.equal(options.signal, signal);
        assert.deepEqual(JSON.parse(options.body), request);
        return Response.json(response);
    });

    assert.deepEqual(await fetchSunMoonWindow(start, signal), window);
    response.positions = { Sun: window.positions.Sun, Moon: [[1, 2, 3]] };
    await assert.rejects(fetchSunMoonWindow(start, signal), /Invalid scene position batch/);
    response.positions = window.positions;
    response.stepMinutes = 60;
    await assert.rejects(fetchSunMoonWindow(start, signal), /Invalid scene position batch/);
});

test("An out-of-coverage batch returns no engine positions and an outage rejects", async (t) => {
    const signal = new AbortController().signal;
    let response = () => Response.json({ code: "date_out_of_range" }, { status: 422 });
    t.mock.method(globalThis, "fetch", async () => response());

    assert.equal(await fetchSunMoonWindow(start, signal), null);
    response = () => Response.json({ code: "engine_unavailable" }, { status: 503 });
    await assert.rejects(fetchSunMoonWindow(start, signal), /Invalid scene position batch/);
});
