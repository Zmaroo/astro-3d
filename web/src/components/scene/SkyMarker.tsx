"use client";

import { Html } from "@react-three/drei";
import type { RefObject } from "react";
import type { Vector3 } from "three";

import type { SceneVector } from "@/lib/scenePlanetPositions";

export function SkyMarker({ portal, name, position, pressed, onSelect, isHubbleView }: {
    portal: RefObject<HTMLElement>;
    name: string;
    position: SceneVector | Vector3;
    pressed: boolean;
    onSelect: () => void;
    isHubbleView?: boolean;
}) {
    return (
        <Html portal={portal} position={position} center zIndexRange={[20, 10]}>
            <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={onSelect}
                aria-label={isHubbleView ? `Open Hubble view of ${name}` : `Explore ${name}`}
                aria-pressed={pressed}
                title={name}
                className="pointer-events-auto grid size-8 place-items-center rounded-full border border-cyan-100/70 bg-neutral-950/70 text-cyan-100 outline-offset-2 hover:bg-cyan-900 focus-visible:outline-2 aria-pressed:bg-cyan-800"
            >
                <span aria-hidden="true" className="size-2 rotate-45 border border-current" />
            </button>
        </Html>
    );
}
