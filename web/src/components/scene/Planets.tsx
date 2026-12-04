"use client";

import React, { Suspense, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { SCENE_CONFIG } from "@/lib/config";
import { orbitMonthAnchor } from "@/lib/orbitTrails";
import { getVisualPosition } from "@/lib/scenePosition";
import type { SceneBody } from "@/lib/scenePlanetPositions";
import { ObjectLabel } from "./ObjectLabel";
import { PlanetOrbit } from "./PlanetOrbit";
import { useOrbitTrails } from "./useOrbitTrails";

function configurePlutoTexture(texture: THREE.Texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
}

function Pluto({ position }: { position: THREE.Vector3 }) {
    const group = useRef<THREE.Group>(null);
    const [hovered, setHovered] = useState(false);
    const texture = useTexture("/textures/pluto/pluto-albedo.webp", configurePlutoTexture);

    useFrame(() => {
        group.current?.position.copy(getVisualPosition(position));
    }, -1);

    return (
        <group
            ref={group}
            name="Pluto"
            onPointerOver={(event) => {
                event.stopPropagation();
                setHovered(true);
            }}
            onPointerOut={(event) => {
                event.stopPropagation();
                setHovered(false);
            }}
        >
            <mesh>
                <sphereGeometry args={[SCENE_CONFIG.pluto.scale, 32, 32]} />
                <meshStandardMaterial map={texture} roughness={0.9} />
            </mesh>
            <ObjectLabel name="Pluto" visible={hovered} offset={[0, 0.6, 0]} />
        </group>
    );
}

export function Planets({ simDate, positions, sunLightRef, showOrbitTrails }: {
    simDate: Date;
    showOrbitTrails: boolean;
    positions: Readonly<Record<SceneBody, THREE.Vector3> & { Pluto?: THREE.Vector3 }>;
    sunLightRef: React.RefObject<THREE.DirectionalLight | null>;
}) {
    const [hoveredName, setHoveredName] = useState<string | null>(null);
    const orbitAnchor = showOrbitTrails ? orbitMonthAnchor(simDate) : null;
    const orbitTrails = useOrbitTrails(orbitAnchor);

    // Load Textures
    const textures = useTexture([
        "/textures/mercury/mercury-albedo.jpg",
        "/textures/venus/venus-atmosphere.jpg",
        "/textures/mars/mars-albedo.jpg",
        "/textures/jupiter/jupiter-albedo.jpg",
        "/textures/saturn/saturn-albedo.jpg",
        "/textures/uranus/uranus-albedo.jpg",
        "/textures/neptune/neptune-albedo.jpg",
        "/textures/saturn/saturn-ring.png",
        "/textures/sun/sun-albedo.jpg",
    ]);

    // Planet Data
    const planetMeshes = useMemo(() => [
        { name: "Mercury", config: SCENE_CONFIG.planets.Mercury, tex: textures[0] },
        { name: "Venus", config: SCENE_CONFIG.planets.Venus, tex: textures[1] },
        { name: "Mars", config: SCENE_CONFIG.planets.Mars, tex: textures[2] },
        { name: "Jupiter", config: SCENE_CONFIG.planets.Jupiter, tex: textures[3] },
        { name: "Saturn", config: SCENE_CONFIG.planets.Saturn, tex: textures[4], ringTex: textures[7] },
        { name: "Uranus", config: SCENE_CONFIG.planets.Uranus, tex: textures[5] },
        { name: "Neptune", config: SCENE_CONFIG.planets.Neptune, tex: textures[6] },
    ] as const, [textures]);

    // Refs for updating positions
    const groupRef = useRef<THREE.Group>(null!);

    // Update sunlight before Earth's shader observes the light direction.
    useFrame(() => {
        if (!groupRef.current) return;

        // Update Sun Position
        const sunPos = getVisualPosition(positions.Sun);

        // Light follows Sun
        if (sunLightRef.current) {
            sunLightRef.current.position.copy(sunPos);
        }

        const sunGroup = groupRef.current.getObjectByName("Sun");
        if (sunGroup) sunGroup.position.copy(sunPos);

        // Planets
        planetMeshes.forEach((p) => {
            const group = groupRef.current.getObjectByName(p.name);
            if (group) {
                group.position.copy(getVisualPosition(positions[p.name]));
            }
        });
    }, -1);

    return (
        <group ref={groupRef}>
            {/* SUN */}
            <group
                name="Sun"
                onPointerOver={(event) => {
                    event.stopPropagation();
                    setHoveredName("Sun");
                }}
                onPointerOut={(event) => {
                    event.stopPropagation();
                    setHoveredName(null);
                }}
            >
                <mesh>
                    <sphereGeometry args={[1.5, 32, 32]} />
                    <meshBasicMaterial map={textures[8]} />
                </mesh>
                <ObjectLabel name="Sun" visible={hoveredName === "Sun"} offset={[0, 2, 0]} />
            </group>

            {planetMeshes.map((p) => (
                <group
                    key={p.name}
                    name={p.name}
                    onPointerOver={(event) => {
                        event.stopPropagation();
                        setHoveredName(p.name);
                    }}
                    onPointerOut={(event) => {
                        event.stopPropagation();
                        setHoveredName(null);
                    }}
                >
                    <mesh scale={p.config.scale}>
                        <sphereGeometry args={[1, 32, 32]} />
                        <meshStandardMaterial map={p.tex} roughness={0.7} />
                        {p.name === "Saturn" && (
                            <mesh rotation={[Math.PI / 2.5, 0, 0]}>
                                <ringGeometry args={[1.4, 2.2, 64]} />
                                <meshStandardMaterial
                                    map={p.ringTex}
                                    side={THREE.DoubleSide}
                                    transparent
                                    opacity={0.8}
                                />
                            </mesh>
                        )}
                    </mesh>
                    <ObjectLabel name={p.name} visible={hoveredName === p.name} />
                </group>
            ))}

            {positions.Pluto && (
                <Suspense fallback={null}>
                    <Pluto position={positions.Pluto} />
                </Suspense>
            )}

            {orbitAnchor !== null && planetMeshes.map(({ name }) => (
                <PlanetOrbit key={name} name={name} anchor={orbitAnchor} trail={orbitTrails?.[name]} />
            ))}
        </group>
    );
}
