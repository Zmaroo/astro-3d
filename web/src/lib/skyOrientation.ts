import { Matrix4, Quaternion, SRGBColorSpace, Vector3, type Texture } from "three";

import type { SceneRotation, SceneSkyRotation, SceneVector } from "@/lib/scenePlanetPositions";

const DEG = Math.PI / 180;
const J2000_OBLIQUITY = 84381.448 / 3600 * DEG;
const J2000_SKY_ROTATION = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -J2000_OBLIQUITY);

// Equatorial coordinates expressed with the scene's Y-up, −Z-east axes.
// This is also the native orientation of the mirrored Three.js sky texture.
export function equatorialSkyDirection(ra: number, dec: number, radius = 1): SceneVector {
    const alpha = ra * DEG;
    const delta = dec * DEG;
    const plane = radius * Math.cos(delta);
    return [plane * Math.cos(alpha), radius * Math.sin(delta), -plane * Math.sin(alpha)];
}

function eclipticQuaternion([[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]]: SceneRotation): Quaternion {
    // Change basis on both sides of the engine's ICRS-to-ecliptic rotation:
    // (x, y, z) becomes (x, z, −y) for both the sphere and the scene.
    return new Quaternion().setFromRotationMatrix(new Matrix4().set(
        xx, xz, -xy, 0,
        zx, zz, -zy, 0,
        -yx, -yz, yy, 0,
        0, 0, 0, 1,
    ));
}

export function skyOrientation(rotation: SceneSkyRotation | null): Quaternion {
    if (!rotation) return J2000_SKY_ROTATION;
    return eclipticQuaternion(rotation.start).slerp(eclipticQuaternion(rotation.end), rotation.fraction);
}

export function orientSkyTexture(source: Texture): Texture {
    const map = source.clone();
    map.colorSpace = SRGBColorSpace;
    // NASA's image is centered at RA 0h with RA increasing left.
    // Three.js's sphere places 0h at u=.5 with RA increasing right.
    map.repeat.x = -1;
    map.offset.x = 1;
    map.needsUpdate = true;
    return map;
}
