import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import ts from "typescript";

const source = await readFile(new URL("../src/lib/galileoReplay.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { fieldHalfWidth, GALILEAN_MOONS, GALILEO_PLOT, modeledTime, telescopeOffset } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);
const { nominal_close_pair_arcsec, snapshots } = JSON.parse(
    await readFile(new URL("../src/lib/galileoReplayData.json", import.meta.url), "utf8")
);

test("Galileo’s replay preserves the documented configurations separately from the four computed moons", () => {
    const recordSides = new Map([
        ["1610-01-07", ["east", "east", "west"]],
        ["1610-01-13", ["east", "west", "west", "west"]],
        ["1610-01-17", ["east", "west"]],
    ]);
    assert.deepEqual(snapshots.map(({ id }) => id), [
        "1610-01-07",
        "1610-01-13",
        "1610-01-15-hour-3",
        "1610-01-15-hour-7",
        "1610-01-17",
        "1610-01-17-late",
    ]);
    assert.equal(nominal_close_pair_arcsec, 30);
    const last = snapshots.at(-1);
    assert.equal(last.moons.io.status, "occulted");
    assert.ok(last.observed.markers_east_to_west.some(({ distance_arcsec }) => distance_arcsec === 20));
    for (const [date, sides] of recordSides) {
        const snapshot = snapshots.find(({ gregorian_date }) => gregorian_date === date);
        assert.ok(snapshot);
        assert.deepEqual(snapshot.observed.markers_east_to_west.map(({ side }) => side), sides);
        assert.match(snapshot.source.image_url, /^https:\/\/images\.lib\.cam\.ac\.uk\/iiif\//);
    }
    for (const snapshot of snapshots) {
        assert.deepEqual(Object.keys(snapshot.moons).sort(), GALILEAN_MOONS.map(({ id }) => id).sort());
        assert.ok(snapshot.jupiter.angular_semidiameter_arcsec > 10);
        assert.ok(snapshot.jupiter.angular_semidiameter_arcsec < 30);
        for (const moon of Object.values(snapshot.moons)) {
            assert.ok(Math.abs(moon.center_distance_arcsec - Math.hypot(moon.east_arcsec, moon.north_arcsec)) < 0.15);
            assert.ok(["visible", "transiting", "occulted", "eclipsed"].includes(moon.status));
        }
    }
});

test("The display preserves chronological UT1 samples and an east-left, north-up field at fixed scale", () => {
    const halfField = fieldHalfWidth(snapshots);
    const { width, height, midY } = GALILEO_PLOT;
    const center = telescopeOffset(0, 0, halfField);
    const northeast = telescopeOffset(60, 30, halfField);
    assert.equal(center.x, width / 2);
    assert.equal(center.y, midY);
    assert.ok(northeast.x < center.x);
    assert.ok(northeast.y < center.y);
    assert.ok(Math.abs((center.x - northeast.x) / (center.y - northeast.y) - 2) < 1e-10);
    for (const [index, snapshot] of snapshots.entries()) {
        const time = Date.parse(snapshot.ut1);
        const sunset = Date.parse(snapshot.sunset_ut1);
        assert.ok(Number.isFinite(time));
        assert.match(modeledTime(snapshot.ut1), /^\d{2}:\d{2} UT1$/);
        assert.ok(Math.abs((time - sunset) / 60000 - snapshot.clock_offset_minutes) < 0.05);
        if (index > 0) assert.ok(time > Date.parse(snapshots[index - 1].ut1));
        for (const moon of Object.values(snapshot.moons)) {
            const { x, y } = telescopeOffset(moon.east_arcsec, moon.north_arcsec, halfField);
            assert.ok(x > 14 && x < width - 14);
            assert.ok(y > 20 && y < height - 20);
        }
    }
});
