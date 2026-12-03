"use client";

import { useMemo, useState } from "react";
import * as THREE from "three";
import { Line } from "@react-three/drei";
import { getPlanetEci } from "@/lib/ephemeris";
import { orbitTrailSampleOffsets, type OrbitTrail, type OrbitTrailPlanet } from "@/lib/orbitTrails";
import { getVisualPosition } from "@/lib/scenePosition";
import { eclipticToScenePosition } from "@/lib/scenePlanetPositions";
import { ObjectLabel } from "./ObjectLabel";

export function PlanetOrbit({ name, anchor, trail }: {
    name: OrbitTrailPlanet;
    anchor: number;
    trail?: OrbitTrail;
}) {
    const [hovered, setHovered] = useState(false);

    const geometry = useMemo(() => {
        if (!Number.isFinite(anchor)) return null;
        const points = trail
            ? trail.positions.map((position) => getVisualPosition(new THREE.Vector3(...eclipticToScenePosition(position))))
            : orbitTrailSampleOffsets(name).map((offset) => getVisualPosition(getPlanetEci(new Date(anchor + offset), name)));
        const labelIndex = trail?.anchorIndex ?? Math.floor(points.length / 2);
        return { points, labelPosition: points[labelIndex] };
    }, [name, anchor, trail]);
    if (!geometry) return null;

    return (
        <group>
            <Line
                points={geometry.points}
                color="white"
                opacity={0.1}
                transparent
                lineWidth={1}
                onPointerOver={(event) => {
                    event.stopPropagation();
                    setHovered(true);
                }}
                onPointerOut={(event) => {
                    event.stopPropagation();
                    setHovered(false);
                }}
            />
            <group position={geometry.labelPosition}>
                <ObjectLabel name={name} visible={hovered} offset={[0, 0.6, 0]} />
            </group>
        </group>
    );
}
