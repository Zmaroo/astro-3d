"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef, type ComponentRef, type RefObject } from "react";
import { Vector3, type Camera, type Quaternion } from "three";

import { getVisualPosition } from "@/lib/scenePosition";
import { isSolarSystemTarget, SOLAR_SYSTEM_TARGETS, type SkyTargetId, type SolarSystemTargetId } from "@/lib/skyTargets";

import { SkyMarker } from "./SkyMarker";
import { directionToObservation } from "./StarField";

export type SkyFocusRequest = { id: SkyTargetId | "Earth" };
type Positions = Readonly<Partial<Record<SolarSystemTargetId, Vector3>>>;
type ScenePositions = Positions & { readonly Sun: Vector3 };
type Controls = ComponentRef<typeof OrbitControls>;

function changeOrbitTarget(orbit: Controls, camera: Camera, target: Vector3, offset: Vector3) {
    orbit.target.copy(target);
    camera.position.copy(target).add(offset);
}

export function SkyTargetControls({ positions, orientation, request }: {
    positions: ScenePositions;
    orientation: Quaternion;
    request: SkyFocusRequest | null;
}) {
    const controls = useRef<Controls>(null);
    const lastRequest = useRef<SkyFocusRequest | null>(null);
    const earthOffset = useRef<Vector3 | null>(null);
    const tracking = useRef<{ id: SolarSystemTargetId; previous: Vector3 } | null>(null);

    useFrame(({ camera, size }) => {
        const orbit = controls.current;
        if (!orbit) return;

        if (request && lastRequest.current !== request) {
            const { id } = request;
            const offset = camera.position.clone().sub(orbit.target);

            if (id !== "Earth" && isSolarSystemTarget(id)) {
                const position = positions[id];
                const target = SOLAR_SYSTEM_TARGETS.find((body) => body.id === id);
                if (!position || !target) return;
                lastRequest.current = request;
                const positionOnScreen = getVisualPosition(position);
                earthOffset.current ??= offset;
                tracking.current = { id, previous: positionOnScreen };
                const fitRadius = id === "Saturn" ? target.radius * 1.65 : target.radius;
                // Start on the lit side. View the comet from an angle so its tail is visible.
                const litView = positions.Sun.clone().normalize();
                if (id === "Halley") {
                    litView.copy(positions.Sun).sub(position).normalize();
                    litView.addScaledVector(new Vector3().crossVectors(camera.up, litView), 0.75);
                }
                litView.addScaledVector(camera.up, 0.25);
                changeOrbitTarget(orbit, camera, positionOnScreen, litView.setLength(Math.max(3.2, fitRadius * 4.2)));
            } else {
                lastRequest.current = request;
                const previousEarthOffset = earthOffset.current ?? offset;
                if (tracking.current || id === "Earth") {
                    changeOrbitTarget(orbit, camera, new Vector3(), previousEarthOffset);
                }
                tracking.current = null;
                earthOffset.current = null;
                const direction = id === "Earth" ? null : directionToObservation(id, orientation);
                if (direction) {
                    // Keep the distant marker clear of Earth in the center of the orbit view.
                    const up = camera.up.clone().addScaledVector(direction, -camera.up.dot(direction)).normalize();
                    const offset = (size.width < 640 ? 8 : 12) * Math.PI / 180;
                    direction.multiplyScalar(Math.cos(offset)).addScaledVector(up, Math.sin(offset));
                    camera.position.copy(orbit.target).addScaledVector(direction, -previousEarthOffset.length());
                }
            }
            orbit.update();
            return;
        }

        const followed = tracking.current;
        if (!followed) return;
        const position = positions[followed.id];
        if (!position) return;
        const next = getVisualPosition(position);
        const delta = next.clone().sub(followed.previous);
        if (delta.lengthSq() === 0) return;
        followed.previous.copy(next);
        orbit.target.add(delta);
        camera.position.add(delta);
        orbit.update();
    }, -0.5);

    return <OrbitControls ref={controls} enableDamping />;
}

export function SolarSystemMarkers({ category, positions, selected, onSelect, portal }: {
    category: "Planets" | "Comets";
    positions: Positions;
    selected: SkyTargetId | null;
    onSelect: (id: SkyTargetId) => void;
    portal: RefObject<HTMLElement>;
}) {
    return SOLAR_SYSTEM_TARGETS.filter((target) => target.category === category).map(({ id, name, radius }) => {
        const position = positions[id];
        if (!position) return null;
        const display = getVisualPosition(position);
        display.y += radius * 1.1 + 0.5;
        return (
            <SkyMarker
                key={id}
                portal={portal}
                name={name}
                position={display}
                pressed={selected === id}
                onSelect={() => onSelect(id)}
            />
        );
    });
}
