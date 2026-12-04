"use client";

import { Html, useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BackSide, Vector3, type Group, type Quaternion } from "three";

import { SCENE_CONFIG } from "@/lib/config";
import { SKY_MAP, SKY_OBSERVATIONS, type SkyObservationId } from "@/lib/skyObservations";
import { equatorialSkyDirection, orientSkyTexture } from "@/lib/skyOrientation";

const radius = SCENE_CONFIG.starField.radius;
const markers = SKY_OBSERVATIONS.map((source) => ({
    ...source,
    position: equatorialSkyDirection(source.ra, source.dec, radius),
}));

export function StarField({ orientation, showMarkers, markerLayer, selected, onSelect }: {
    orientation: Quaternion;
    showMarkers: boolean;
    markerLayer: HTMLDivElement | null;
    selected: SkyObservationId | null;
    onSelect: (id: SkyObservationId) => void;
}) {
    const sky = useRef<Group>(null);
    const portal = useMemo(() => markerLayer && { current: markerLayer }, [markerLayer]);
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
            {showMarkers && portal && markers.map(({ id, name, position }) => (
                <Html key={id} portal={portal} position={position} center zIndexRange={[20, 10]}>
                    <button
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => onSelect(id)}
                        aria-label={`Open Hubble view of ${name}`}
                        aria-pressed={selected === id}
                        className="pointer-events-auto grid size-8 place-items-center rounded-full border border-cyan-100/70 bg-neutral-950/70 text-cyan-100 outline-offset-2 hover:bg-cyan-900 focus-visible:outline-2 aria-pressed:bg-cyan-800"
                    >
                        <span aria-hidden="true" className="size-2 rotate-45 border border-current" />
                    </button>
                </Html>
            ))}
        </group>
    );
}

// Aim the existing orbit camera while preserving its target, distance, and controls.
export function directionToObservation(id: SkyObservationId, orientation: Quaternion) {
    const marker = markers.find((candidate) => candidate.id === id);
    return marker ? new Vector3(...marker.position).normalize().applyQuaternion(orientation) : null;
}
