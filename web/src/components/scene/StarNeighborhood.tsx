"use client";

import { Html, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import Image from "next/image";
import { useRef, useState, type ComponentRef } from "react";
import { Quaternion, Vector3 } from "three";

import { CELESTIAL_TARGETS, type CelestialImage } from "@/lib/celestialTargets";
import type { SceneVector } from "@/lib/scenePlanetPositions";
import { equatorialSkyDirection } from "@/lib/skyOrientation";

type Neighbor = {
    id: string;
    name: string;
    position: SceneVector;
    distanceLy: number;
    description: string;
    source?: string;
    sourceLabel?: string;
    image?: CelestialImage;
};

const SUN: Neighbor = {
    id: "sun",
    name: "Sun",
    position: [0, 0, 0],
    distanceLy: 0,
    description: "The center of this map and the reference point for all distances.",
};

const NEIGHBORS = [
    SUN,
    ...CELESTIAL_TARGETS.flatMap<Neighbor>((target) => {
        if ((target.category !== "Stars" && target.category !== "Planet systems")
            || target.distanceLy === null || target.distanceLy > 50) return [];
        return [{
            id: target.id,
            name: target.name,
            position: equatorialSkyDirection(target.ra, target.dec, target.distanceLy),
            distanceLy: target.distanceLy,
            description: target.description,
            source: target.source,
            sourceLabel: target.sourceLabel,
            ...("image" in target ? { image: target.image } : {}),
        }];
    }).sort((a, b) => a.distanceLy - b.distanceLy),
];

const OVERVIEW: SceneVector = [42, 30, 63];
const distanceFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

type Flight = {
    elapsed: number;
    duration: number;
    targetFrom: Vector3;
    targetTo: Vector3;
    directionFrom: Vector3;
    directionRotation: Quaternion;
    rotationStep: Quaternion;
    distanceFrom: number;
    distanceTo: number;
};

type Destination = { star: Neighbor | null };

function NeighborhoodScene({ selected, destination, onChoose }: {
    selected: Neighbor;
    destination: Destination;
    onChoose: (star: Neighbor) => void;
}) {
    const orbit = useRef<ComponentRef<typeof OrbitControls>>(null);
    const lastDestination = useRef(destination);
    const flight = useRef<Flight | null>(null);
    const [hoveredId, setHoveredId] = useState<string | null>(null);

    useFrame(({ camera }, delta) => {
        const controls = orbit.current;
        if (!controls) return;

        if (destination !== lastDestination.current) {
            lastDestination.current = destination;
            const targetTo = new Vector3(...(destination.star?.position ?? SUN.position));
            const targetFrom = controls.target.clone();
            const viewOffset = camera.position.clone().sub(targetFrom);
            const distanceFrom = viewOffset.length();
            const directionFrom = viewOffset.normalize();
            const overviewOffset = new Vector3(...OVERVIEW);
            const distanceTo = destination.star ? 12 : overviewOffset.length();
            const directionTo = destination.star ? directionFrom : overviewOffset.normalize();

            controls.enabled = false;
            flight.current = {
                elapsed: 0,
                duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.85,
                targetFrom,
                targetTo,
                directionFrom,
                directionRotation: new Quaternion().setFromUnitVectors(directionFrom, directionTo),
                rotationStep: new Quaternion(),
                distanceFrom,
                distanceTo,
            };
        }

        const active = flight.current;
        if (!active) return;

        active.elapsed += Math.min(delta, 0.05);
        const progress = active.duration === 0 ? 1 : Math.min(active.elapsed / active.duration, 1);
        const ease = progress * progress * (3 - 2 * progress);
        controls.target.lerpVectors(active.targetFrom, active.targetTo, ease);
        active.rotationStep.identity().slerp(active.directionRotation, ease);
        const distance = active.distanceFrom + (active.distanceTo - active.distanceFrom) * ease;
        camera.position.copy(active.directionFrom).applyQuaternion(active.rotationStep).multiplyScalar(distance).add(controls.target);
        camera.lookAt(controls.target);
        if (progress === 1) {
            flight.current = null;
            controls.enabled = true;
            controls.update();
        }
    });

    return (
        <>
            <color attach="background" args={["#070d17"]} />
            <gridHelper args={[100, 10, "#36526a", "#1c2a3e"]} />
            {selected !== SUN && (
                <Line points={[SUN.position, selected.position]} color="#6bd5fa" transparent opacity={0.78} lineWidth={1.4} />
            )}
            {NEIGHBORS.map((star) => {
                const isSun = star === SUN;
                const isSelected = star === selected;
                const highlighted = isSelected || hoveredId === star.id;
                const haloColor = isSun ? "#f8ba63" : "#7be5ff";
                return (
                    <group key={star.id} position={star.position}>
                        <mesh>
                            <sphereGeometry args={[isSun ? 0.44 : 0.32, 14, 10]} />
                            <meshBasicMaterial color={isSun ? "#fff0b4" : "#d9f6ff"} />
                        </mesh>
                        <mesh>
                            <sphereGeometry args={[isSun ? 0.69 : 0.56, 14, 10]} />
                            <meshBasicMaterial color={haloColor} transparent opacity={highlighted ? 0.34 : 0.14} depthWrite={false} />
                        </mesh>
                        <mesh
                            onClick={(event) => {
                                event.stopPropagation();
                                if (event.delta <= 4) onChoose(star);
                            }}
                            onPointerOver={(event) => {
                                event.stopPropagation();
                                setHoveredId(star.id);
                            }}
                            onPointerOut={() => setHoveredId(null)}
                        >
                            <sphereGeometry args={[1, 12, 8]} />
                            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                        </mesh>
                        {highlighted && (
                            <Html center position={[0, 1, 0]} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
                                <span className="pointer-events-none whitespace-nowrap rounded bg-slate-950/90 px-2 py-1 text-xs font-semibold text-cyan-50">
                                    {star.name}
                                </span>
                            </Html>
                        )}
                    </group>
                );
            })}
            <OrbitControls ref={orbit} minDistance={3} maxDistance={145} enablePan={false} enableDamping />
        </>
    );
}

export function StarNeighborhood() {
    const [selected, setSelected] = useState(SUN);
    const [destination, setDestination] = useState<Destination>({ star: null });

    function choose(star: Neighbor) {
        setSelected(star);
        setDestination({ star });
    }

    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
            <figure className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070d17]">
                <div className="h-[25rem] max-h-[65dvh] min-h-[19rem] sm:h-[36rem]">
                    <Canvas
                        camera={{ position: OVERVIEW, fov: 48, near: 0.1, far: 300 }}
                        fallback={<p className="p-4 text-sm text-slate-300">This device needs WebGL to show the 3D view.</p>}
                        dpr={[1, 1.5]}
                        aria-label="Interactive three-dimensional map of nearby stars"
                    >
                        <NeighborhoodScene selected={selected} destination={destination} onChoose={choose} />
                    </Canvas>
                </div>
                <figcaption className="flex flex-wrap justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-4 py-3 text-xs leading-relaxed text-slate-400">
                    <span>Grid spacing 10 light-years</span>
                    <span>Drag to orbit. Scroll or pinch to zoom.</span>
                </figcaption>
            </figure>
            <div className="flex min-w-0 flex-col gap-4">
                <section aria-labelledby="neighbor-selection" className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                        <h2 id="neighbor-selection" className="text-sm font-semibold text-slate-100">Stars</h2>
                        <button
                            type="button"
                            onClick={() => {
                                setSelected(SUN);
                                setDestination({ star: null });
                            }}
                            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                        >
                            Reset view
                        </button>
                    </div>
                    <ul className="space-y-1">
                        {NEIGHBORS.map((star) => (
                            <li key={star.id}>
                                <button
                                    type="button"
                                    onClick={() => choose(star)}
                                    aria-pressed={star === selected}
                                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-transparent px-2.5 py-2.5 text-left text-sm font-medium text-slate-200 hover:border-slate-700 hover:bg-slate-800/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 aria-pressed:border-cyan-300/35 aria-pressed:bg-cyan-950/55 aria-pressed:text-cyan-50"
                                >
                                    <span>{star.name}</span>
                                    <span className="shrink-0 font-mono text-xs tabular-nums text-slate-300">{distanceFormat.format(star.distanceLy)} ly</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
                <section aria-live="polite" className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                    <h2 className="text-lg font-semibold text-slate-50">{selected.name}</h2>
                    <p className="mt-1 text-sm font-medium text-cyan-200">
                        {distanceFormat.format(selected.distanceLy)} light-years from the Sun
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">{selected.description}</p>
                    {selected.source && (
                        <a href={selected.source} className="mt-3 inline-block text-xs font-medium text-cyan-200 underline underline-offset-2 hover:text-white">
                            {selected.sourceLabel}
                        </a>
                    )}
                    {selected.image && (
                        <figure className="mt-3 overflow-hidden rounded-lg border border-slate-700 bg-[#050910]">
                            <Image
                                alt={selected.name}
                                className="h-auto max-h-40 w-full object-contain"
                                height={selected.image.height}
                                src={selected.image.src}
                                width={selected.image.width}
                                unoptimized
                            />
                            <figcaption className="px-2.5 py-2 text-xs leading-relaxed text-slate-400">
                                <a href={selected.image.source} className="underline underline-offset-2">{selected.image.credit}</a>
                            </figcaption>
                        </figure>
                    )}
                </section>
            </div>
        </div>
    );
}
