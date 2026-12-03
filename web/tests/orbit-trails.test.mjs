import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/orbitTrails.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { fetchOrbitTrails, orbitMonthAnchor, orbitTrailSampleOffsets, orbitTrailsAt } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

const anchor = Date.parse("2026-12-01T00:00:00Z");
const day = 86_400_000;

test("A trail month is stable during playback and does not reuse a stale batch after a scrub", () => {
    assert.equal(orbitMonthAnchor(new Date("2026-12-03T17:35:00-07:00")), anchor);
    assert.equal(orbitMonthAnchor(new Date("2026-12-31T23:59:59Z")), anchor);
    assert.equal(orbitMonthAnchor(new Date("0099-03-18T12:00:00Z")), Date.parse("0099-03-01T00:00:00Z"));

    const scrubbedAnchor = orbitMonthAnchor(new Date("1926-02-25T19:30:00Z"));
    const batch = { anchor, trails: {} };
    assert.equal(orbitTrailsAt([batch], anchor), batch);
    assert.equal(orbitTrailsAt([batch], scrubbedAnchor), undefined);
    assert.equal(orbitTrailsAt([batch], Number.NaN), undefined);
});

test("Browser trail sampling keeps its period and a stable center sample", () => {
    for (const [name, period] of [["Mercury", 88], ["Jupiter", 4333], ["Neptune", 60190]]) {
        const offsets = orbitTrailSampleOffsets(name);
        assert.equal(offsets[0], -period * day / 2);
        assert.equal(offsets[(offsets.length - 1) / 2], 0);
        assert.equal(offsets.at(-1), period * day / 2);
        assert.ok(offsets.length <= 361);
    }
});

test("Engine trail responses use only complete trails from the requested month", async (t) => {
    const signal = new AbortController().signal;
    const mercury = { anchorIndex: 60, positions: Array.from({ length: 121 }, () => [1, 2, 3]) };
    const neptune = { anchorIndex: 1004, positions: Array.from({ length: 2009 }, () => [5, 6, 7]) };
    const invalid = structuredClone(mercury);
    invalid.positions[60][1] = null;
    const batch = {
        anchor: "2026-12-01T00:00:00Z",
        trails: { Mercury: mercury, Venus: invalid, Mars: { ...mercury, anchorIndex: 61 }, Jupiter: null, Neptune: neptune },
    };
    t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "/api/natal/orbit-trails");
        assert.equal(options.signal, signal);
        assert.deepEqual(JSON.parse(options.body), { anchor: new Date(anchor).toISOString() });
        return Response.json(batch);
    });

    assert.deepEqual(await fetchOrbitTrails(anchor, signal), {
        anchor, trails: { Mercury: mercury, Neptune: neptune },
    });
    batch.anchor = "2026-11-01T00:00:00Z";
    await assert.rejects(fetchOrbitTrails(anchor, signal), /Invalid orbit trail response/);
});

test("A service outage leaves the browser trails available", async (t) => {
    t.mock.method(globalThis, "fetch", async () => Response.json({}, { status: 503 }));
    await assert.rejects(fetchOrbitTrails(anchor, new AbortController().signal), /503/);
    assert.equal(orbitTrailSampleOffsets("Mercury").length, 121);
});
