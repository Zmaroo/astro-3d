import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

async function compile(path, references = {}) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    let { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    for (const [specifier, url] of Object.entries(references)) {
        outputText = outputText.replace(JSON.stringify(specifier), JSON.stringify(url));
    }
    return `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
}

const time = await compile("../src/lib/time.ts");
const { houseLabelLongitudes, spreadWheelLabels } = await import(await compile(
    "../src/components/natal/houseWheelGeometry.ts", { "@/lib/time": time },
));

test("wheel labels follow both cusp orders across the zodiac seam", () => {
    const cuspOrder = (direction) => Array.from({ length: 12 }, (_, index) => (370 + direction * index * 30) % 360);
    const centers = (direction) => cuspOrder(direction).map((cusp) => (360 + cusp + direction * 15) % 360);
    assert.deepEqual(houseLabelLongitudes(cuspOrder(1)), centers(1));
    assert.deepEqual(houseLabelLongitudes(cuspOrder(-1)), centers(-1));
});

test("wheel keeps isolated labels fixed while spreading a conjunction across 0°", () => {
    assert.deepEqual(spreadWheelLabels([358, 1, 4, 122, 245], 16), [345, 1, 17, 122, 245]);
});

test("wheel separates all labels when their exact longitude anchors coincide", () => {
    const labels = spreadWheelLabels(Array(10).fill(60), 16).sort((first, second) => first - second);
    assert.equal(new Set(labels).size, 10);
    for (const [index, longitude] of labels.entries()) {
        const next = labels[index + 1] ?? labels[0] + 360;
        assert.ok(next - longitude >= 16);
    }
});
