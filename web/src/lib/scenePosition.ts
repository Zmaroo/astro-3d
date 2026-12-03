import type { Vector3 } from "three";

export function getVisualPosition(eci: Vector3): Vector3 {
    const distAu = eci.length();
    if (distAu < 0.01) return eci.clone().multiplyScalar(200);
    const visualDist = 18 * Math.sqrt(distAu);
    return eci.clone().normalize().multiplyScalar(visualDist);
}
