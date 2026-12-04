import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import ts from "typescript";

const source = await readFile(new URL("../src/lib/spicaReplay.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { interpolatedClearance, starIsVisible, utcTime } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);
const { epochUtc, sites, durationSeconds, sampleStepSeconds } = JSON.parse(
    await readFile(new URL("../src/lib/spicaReplayData.json", import.meta.url), "utf8")
);

test("The two sites retain their observed contacts and the terrain model recovers all of them", () => {
    assert.equal(durationSeconds, 300);
    assert.deepEqual(sites.map(({ observedContacts }) => observedContacts.length), [10, 8]);
    for (const { observedContacts, models } of sites) {
        assert.equal(models.terrain.contacts.length, observedContacts.length);
        assert.equal(models.sphere.contacts.length, 0);
        assert.ok(models.sphere.clearanceMeters.every((clearance) => clearance > 0));
        for (const [index, predicted] of models.terrain.contacts.entries()) {
            const observation = observedContacts[index];
            assert.equal(predicted.observedId, observation.id);
            assert.equal(predicted.kind, observation.kind);
            assert.ok(Math.abs(predicted.seconds - observation.seconds - predicted.residualSeconds) < 0.000002);
            assert.equal(starIsVisible(models.terrain.contacts, predicted.seconds), predicted.kind === "R");
        }
    }
});

test("The short Dunham 1 reappearance remains visible in the subsecond replay", () => {
    const { contacts, clearanceMeters } = sites[0].models.terrain;
    const reappearance = contacts.find((contact) => contact.observedId === "R4");
    const disappearance = contacts.find((contact) => contact.observedId === "D5");
    const middle = (reappearance.seconds + disappearance.seconds) / 2;
    assert.equal(utcTime(epochUtc, reappearance.seconds, true), "10:57:27.559");
    assert.ok(Math.abs(disappearance.seconds - reappearance.seconds - 0.09414) < 0.000002);
    assert.equal(starIsVisible(contacts, reappearance.seconds - 0.01), false);
    assert.equal(starIsVisible(contacts, middle), true);
    assert.equal(starIsVisible(contacts, disappearance.seconds), false);
    assert.ok(interpolatedClearance(clearanceMeters, sampleStepSeconds, middle) > 0);
});
