"use client";

import { Billboard } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { AdditiveBlending, DoubleSide, IcosahedronGeometry, MathUtils, Quaternion, Vector3 } from "three";

import { getVisualPosition } from "@/lib/scenePosition";

const NUCLEUS_RADIUS = 0.23;
const UP = new Vector3(0, 1, 0);
const DISPLAY_ROTATION_MS = 12 * 86_400_000;
const TAIL_PLANES = [0, Math.PI / 3, 2 * Math.PI / 3] as const;

const UV_VERTEX = `
varying vec2 localUv;

void main() {
    localUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ION_TAIL_FRAGMENT = `
uniform float activity;
varying vec2 localUv;

void main() {
    // Keep interpolation overshoot from feeding a negative base to pow and into bloom.
    float along = clamp(localUv.y, 0.0, 1.0);
    float width = mix(0.36, 0.88, along);
    float across = (localUv.x - 0.5) * 2.0 / width;
    float falloff = exp(-5.0 * across * across) * (1.0 - smoothstep(0.5, 1.0, abs(across)));
    float filaments = 0.75 + 0.25 * sin(across * 20.0 + along * 9.0) * sin(along * 14.0);
    float density = pow(1.0 - along, 1.65) * (0.42 + 0.58 * smoothstep(0.0, 0.13, along));
    float alpha = 0.27 * activity * falloff * filaments * density;
    vec3 color = mix(vec3(0.55, 0.82, 0.96), vec3(0.24, 0.45, 0.80), along);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
}
`;

const COMA_FRAGMENT = `
uniform float activity;
varying vec2 localUv;

void main() {
    float radial = length(localUv * 2.0 - 1.0);
    float density = exp(-3.5 * radial * radial) * (1.0 - smoothstep(0.5, 1.0, radial));
    gl_FragColor = vec4(0.69, 0.86, 0.94, 0.28 * activity * density);
    #include <colorspace_fragment>
}
`;

function createNucleus() {
    const geometry = new IcosahedronGeometry(NUCLEUS_RADIUS, 4);
    const vertices = geometry.getAttribute("position");
    for (let index = 0; index < vertices.count; index++) {
        const x = vertices.getX(index) / NUCLEUS_RADIUS;
        const y = vertices.getY(index) / NUCLEUS_RADIUS;
        const z = vertices.getZ(index) / NUCLEUS_RADIUS;
        const variation = 1 + 0.10 * Math.cos(4 * x + 6 * y) * Math.sin(5 * z + x)
            + 0.05 * Math.sin(17 * x + 9 * z) * Math.cos(14 * y);
        // Giotto measured an elongated nucleus about 15 km long by 9 km wide.
        vertices.setXYZ(
            index,
            x * NUCLEUS_RADIUS * variation * 1.28,
            y * NUCLEUS_RADIUS * variation * 0.78,
            z * NUCLEUS_RADIUS * variation * 0.78,
        );
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
}

export function HalleyComet({ position, sun, simDate }: {
    position: Vector3;
    sun: Vector3;
    simDate: Date;
}) {
    const nucleus = useMemo(() => createNucleus(), []);
    useEffect(() => () => nucleus.dispose(), [nucleus]);

    // Use the physical Sun-to-comet vector before the scene's distance compression.
    const antiSolar = new Vector3().subVectors(position, sun);
    const activity = 1 - MathUtils.smoothstep(antiSolar.length(), 1.2, 4.5);
    const uniforms = useMemo(() => ({ activity: { value: activity } }), [activity]);
    const tailOrientation = new Quaternion().setFromUnitVectors(UP, antiSolar.normalize());
    const rotation = (simDate.getTime() % DISPLAY_ROTATION_MS) / DISPLAY_ROTATION_MS * Math.PI * 2;

    return (
        <group position={getVisualPosition(position)} name="Halley">
            <mesh geometry={nucleus} rotation={[0.28, rotation, 0.38]}>
                <meshStandardMaterial color="#554943" roughness={0.98} emissive="#332827" emissiveIntensity={0.12} />
            </mesh>
            {activity > 0 && (
                <>
                    <Billboard>
                        <mesh>
                            <planeGeometry args={[1.42, 1.42]} />
                            <shaderMaterial
                                vertexShader={UV_VERTEX}
                                fragmentShader={COMA_FRAGMENT}
                                uniforms={uniforms}
                                blending={AdditiveBlending}
                                depthWrite={false}
                                transparent
                            />
                        </mesh>
                    </Billboard>
                    <group quaternion={tailOrientation} scale={[0.68, 0.42 + 1.34 * activity, 0.68]}>
                        {TAIL_PLANES.map((angle) => (
                            <mesh key={angle} position={[0, 0.5, 0]} rotation={[0, angle, 0]}>
                                <planeGeometry args={[1, 1]} />
                                <shaderMaterial
                                    vertexShader={UV_VERTEX}
                                    fragmentShader={ION_TAIL_FRAGMENT}
                                    uniforms={uniforms}
                                    blending={AdditiveBlending}
                                    side={DoubleSide}
                                    depthWrite={false}
                                    transparent
                                />
                            </mesh>
                        ))}
                    </group>
                </>
            )}
        </group>
    );
}
