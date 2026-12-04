"use client";

import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { BackSide, Vector3, type Group, type Quaternion } from "three";

import { SCENE_CONFIG } from "@/lib/config";
import { SKY_MAP } from "@/lib/skyObservations";
import { equatorialSkyDirection, orientSkyTexture } from "@/lib/skyOrientation";
import { FIXED_SKY_TARGETS, type SkyCategory, type SkyTargetId } from "@/lib/skyTargets";

import { SkyMarker } from "./SkyMarker";

const radius = SCENE_CONFIG.starField.radius;
const markers = FIXED_SKY_TARGETS.map((source) => ({
    ...source,
    position: equatorialSkyDirection(source.ra, source.dec, radius),
}));

export function StarField({ orientation, category, portal, selected, onSelect }: {
    orientation: Quaternion;
    category: SkyCategory | null;
    portal: RefObject<HTMLElement> | null;
    selected: SkyTargetId | null;
    onSelect: (id: SkyTargetId) => void;
}) {
    const sky = useRef<Group>(null);
    const sourceTexture = useTexture(SKY_MAP.texture);
    const texture = useMemo(() => orientSkyTexture(sourceTexture), [sourceTexture]);
    useEffect(() => () => texture.dispose(), [texture]);

    // Apply camera translation after OrbitControls, before the HTML marker projections.
    useFrame(({ camera }) => {
        if (sky.current) camera.getWorldPosition(sky.current.position);
    }, -0.25);

    return (
        <group ref={sky} quaternion={orientation}>
            <mesh renderOrder={-100} raycast={() => null}>
                <sphereGeometry args={[radius, 96, 64]} />
                <meshBasicMaterial map={texture} side={BackSide} depthWrite={false} toneMapped={false} />
            </mesh>
            {portal && markers.filter((marker) => marker.category === category).map((marker) => (
                <SkyMarker
                    key={marker.id}
                    portal={portal}
                    name={marker.name}
                    position={marker.position}
                    pressed={selected === marker.id}
                    onSelect={() => onSelect(marker.id)}
                    isHubbleView={"views" in marker}
                />
            ))}
        </group>
    );
}

export function directionToObservation(id: SkyTargetId, orientation: Quaternion) {
    const marker = markers.find((candidate) => candidate.id === id);
    return marker ? new Vector3(...marker.position).normalize().applyQuaternion(orientation) : null;
}
