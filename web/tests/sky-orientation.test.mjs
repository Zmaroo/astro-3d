import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { BackSide, Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, Texture, Vector3 } from "three";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/skyOrientation.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { equatorialSkyDirection, orientSkyTexture, skyOrientation } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText.replace('"three"', JSON.stringify(import.meta.resolve("three")))).toString("base64")}`
);

test("Bright stars land on their NASA raster coordinates as seen from inside the sphere", () => {
    const map = orientSkyTexture(new Texture());
    map.updateMatrix();
    const sphere = new Mesh(new SphereGeometry(400, 96, 64), new MeshBasicMaterial({ map, side: BackSide }));
    sphere.quaternion.copy(skyOrientation(null));
    sphere.updateMatrixWorld();

    for (const [name, ra, dec, pixelX, pixelY] of [
        ["Sirius", 101.287155, -16.716116, 895, 1214],
        ["Altair", 297.695826, 8.868322, 2757, 923],
        ["Antares", 247.351915, -26.432002, 3329, 1324],
    ]) {
        const direction = new Vector3(...equatorialSkyDirection(ra, dec)).applyQuaternion(sphere.quaternion);
        const [hit] = new Raycaster(new Vector3(), direction).intersectObject(sphere);
        assert.ok(hit?.uv, name);
        const uv = map.transformUv(hit.uv);
        assert.ok(Math.abs(uv.x * 4096 - pixelX) < 2, `${name} x: ${uv.x * 4096}`);
        assert.ok(Math.abs(uv.y * 2048 - pixelY) < 2, `${name} y: ${uv.y * 2048}`);
    }
});

test("Scene frame interpolation rotates the sky from the same equatorial basis as the planets", () => {
    const identity = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const quarterTurn = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];
    const orientation = skyOrientation({ start: identity, end: quarterTurn, fraction: 0.5 });

    const equinox = new Vector3(...equatorialSkyDirection(0, 0)).applyQuaternion(orientation);
    assert.ok(equinox.distanceTo(new Vector3(Math.SQRT1_2, 0, -Math.SQRT1_2)) < 1e-12);

    const pole = new Vector3(...equatorialSkyDirection(0, 90)).applyQuaternion(orientation);
    assert.ok(pole.distanceTo(new Vector3(0, 1, 0)) < 1e-12);
});
