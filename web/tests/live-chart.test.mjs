import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/liveChart.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { fetchLiveChart } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const date = "2026-12-03T12:00:00Z";
const instant = Date.parse(date);
const longitudes = {
    Sun: 251, Moon: 192, Mercury: 237, Venus: 208, Mars: 155,
    Jupiter: 146, Saturn: 8, Uranus: 63, Neptune: 359,
};
const response = {
    instant: date,
    houseSystem: "placidus",
    zodiac: "tropical",
    eclipticFrame: "standard",
    longitudes: { ...longitudes, Pluto: 302 },
    houseCusps: Array.from({ length: 12 }, (_, index) => index * 30),
    ascendant: 0,
    midheaven: 270,
};

test("The live panel requests one apparent chart at the exact simulated instant and London location", async (t) => {
    const { signal } = new AbortController();
    t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "/api/natal/chart");
        assert.equal(options.signal, signal);
        assert.deepEqual(JSON.parse(options.body), {
            instant: "2026-12-03T12:00:00.000Z",
            latitude: 51.5,
            longitude: 0,
            houseSystem: "placidus",
            zodiac: "tropical",
            eclipticFrame: "standard",
        });
        return Response.json(response);
    });
    assert.deepEqual(await fetchLiveChart(instant, signal), {
        instant, longitudes, houseCusps: response.houseCusps, ascendant: 0, midheaven: 270,
    });
});

test("The live panel rejects a different instant, a different frame, and incomplete positions", async (t) => {
    let payload = response;
    t.mock.method(globalThis, "fetch", async () => Response.json(payload));
    const { signal } = new AbortController();
    for (const changes of [
        { instant: "2026-12-03T12:01:00Z" },
        { eclipticFrame: "vondrak" },
        { longitudes: { ...longitudes, Moon: null } },
        { houseCusps: [0] },
    ]) {
        payload = { ...response, ...changes };
        await assert.rejects(fetchLiveChart(instant, signal), /Invalid live chart/);
    }
});

test("Out-of-coverage dates permit fallback and a temporary service failure can be retried", async (t) => {
    let calls = 0;
    let status = 422;
    t.mock.method(globalThis, "fetch", async () => {
        calls++;
        return Response.json({ code: status === 422 ? "date_out_of_range" : "engine_unavailable" }, { status });
    });
    const { signal } = new AbortController();
    assert.equal(await fetchLiveChart(Number.NaN, signal), null);
    assert.equal(await fetchLiveChart(Date.parse("-001999-01-01T12:00:00Z"), signal), null);
    assert.equal(calls, 0);
    assert.equal(await fetchLiveChart(instant, signal), null);
    status = 503;
    await assert.rejects(fetchLiveChart(instant, signal), /Invalid live chart response/);
});
