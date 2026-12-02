"use client";

import { useGLTF } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import Image from "next/image";
import { Component, Suspense, useEffect, useState, type ReactNode } from "react";
import { Vector3 } from "three";

import { asteroidPositionsAt, asteroidWindowStart, fetchAsteroidWindow, type AsteroidVector, type AsteroidWindow } from "@/lib/asteroidScene";
import { ASTEROID_NAMES, asteroidAsset, type AsteroidName, type AsteroidPositions } from "@/lib/asteroids";
import { getVisualPosition } from "@/lib/scenePosition";

import { ObjectLabel } from "./ObjectLabel";

const DISPLAY_RADIUS: Record<AsteroidName, number> = {
    Ceres: 0.58,
    Pallas: 0.36,
    Juno: 0.28,
    Vesta: 0.42,
};

export function useAsteroidPositions(epoch: number | null) {
    const [windows, setWindows] = useState<AsteroidWindow[]>([]);
    const [attempt, setAttempt] = useState(0);
    const [failure, setFailure] = useState<{ start: number; attempt: number } | null>(null);
    const start = epoch === null ? null : asteroidWindowStart(epoch);
    const current = windows.find((window) => window.start === start);

    useEffect(() => {
        if (start === null || current) return;
        const controller = new AbortController();
        // Coalesce rapid jumps between weekly cache keys while dragging the timeline.
        const timer = setTimeout(() => {
            void fetchAsteroidWindow(start, controller.signal)
                .then((window) => {
                    if (!controller.signal.aborted) {
                        setWindows((known) => [window, ...known.filter((entry) => entry.start !== start)].slice(0, 4));
                    }
                })
                .catch(() => {
                    if (!controller.signal.aborted) setFailure({ start, attempt });
                });
        }, 120);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [attempt, current, start]);

    let positions: AsteroidPositions<AsteroidVector> = {};
    if (epoch !== null && start !== null) {
        if (current) positions = asteroidPositionsAt(current, epoch);
        else {
            // Overlapping samples keep the previous week useful while the next is arriving.
            for (const window of windows) {
                positions = asteroidPositionsAt(window, epoch);
                if (Object.keys(positions).length) break;
            }
        }
    }
    const failed = !current && failure?.start === start && failure.attempt === attempt;

    return {
        positions,
        pending: start !== null && !current && !failed,
        failed,
        retry: () => setAttempt((value) => value + 1),
    };
}

function AsteroidModel({ name }: { name: AsteroidName }) {
    const { scene } = useGLTF(asteroidAsset(name, "glb"));
    return <primitive object={scene} scale={DISPLAY_RADIUS[name]} />;
}

class AsteroidModelBoundary extends Component<{
    children: ReactNode;
    onFailure: () => void;
}, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch() {
        this.props.onFailure();
    }

    render() {
        return this.state.failed ? null : this.props.children;
    }
}

function AsteroidBody({ name, position, selected, onSelect, onModelFailure }: {
    name: AsteroidName;
    position: AsteroidVector;
    selected: boolean;
    onSelect: (name: AsteroidName) => void;
    onModelFailure: (name: AsteroidName) => void;
}) {
    const [hovered, setHovered] = useState(false);
    const [x, y, z] = position;
    // The scene's vertical axis is ecliptic north. Its negative Z axis points to longitude 90°.
    const visualPosition = getVisualPosition(new Vector3(x, z, -y));
    return (
        <group
            name={name}
            position={visualPosition}
            onPointerOver={(event) => {
                event.stopPropagation();
                setHovered(true);
            }}
            onPointerOut={() => setHovered(false)}
            onClick={(event: ThreeEvent<MouseEvent>) => {
                event.stopPropagation();
                onSelect(name);
            }}
        >
            <AsteroidModelBoundary onFailure={() => onModelFailure(name)}>
                <Suspense fallback={null}>
                    <AsteroidModel name={name} />
                </Suspense>
            </AsteroidModelBoundary>
            <ObjectLabel name={name} visible={hovered || selected} offset={[0, DISPLAY_RADIUS[name] + 0.3, 0]} />
        </group>
    );
}

export function AsteroidBodies({ positions, selected, onSelect, onModelFailure }: {
    positions: AsteroidPositions<AsteroidVector>;
    selected: AsteroidName | null;
    onSelect: (name: AsteroidName) => void;
    onModelFailure: (name: AsteroidName) => void;
}) {
    return ASTEROID_NAMES.map((name) => {
        const position = positions[name];
        if (!position) return null;
        return (
            <AsteroidBody
                key={name}
                name={name}
                position={position}
                selected={selected === name}
                onSelect={onSelect}
                onModelFailure={onModelFailure}
            />
        );
    });
}

export function AsteroidOverlayControls({ enabled, selected, positions, pending, failed, modelFailures, onToggle, onSelect, onRetry }: {
    enabled: boolean;
    selected: AsteroidName | null;
    positions: AsteroidPositions<AsteroidVector>;
    pending: boolean;
    failed: boolean;
    modelFailures: readonly AsteroidName[];
    onToggle: () => void;
    onSelect: (name: AsteroidName) => void;
    onRetry: () => void;
}) {
    const available = ASTEROID_NAMES.filter((name) => positions[name]);

    return (
        <div className="fixed top-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2 text-white">
            <button
                type="button"
                onClick={onToggle}
                aria-label="Asteroids"
                aria-pressed={enabled}
                title="Asteroids"
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-purple-400 ${enabled ? "border-purple-300/60 bg-purple-950/90" : "border-white/20 bg-black/70 hover:border-white/45"}`}
            >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <path d="M8 4.5 12 3l3 2.5 1 4.5-2.5 4-4 .5L6 12 5.5 8z" stroke="currentColor" strokeWidth="1.2" />
                    <path d="m2 9 2-2M2 14l2-2m2 4 1.4-1.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
                <span className="hidden sm:inline">Asteroids</span>
            </button>
            {enabled && (
                <section aria-label="Asteroid overlay" className="w-56 space-y-3 rounded-xl border border-white/15 bg-neutral-950/90 p-3 shadow-xl backdrop-blur-md">
                    <div className="grid grid-cols-2 gap-1.5">
                        {ASTEROID_NAMES.map((name) => (
                            <button
                                key={name}
                                type="button"
                                aria-pressed={selected === name}
                                onClick={() => onSelect(name)}
                                className={`rounded px-2 py-1.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-purple-400 ${selected === name ? "bg-purple-800/65 text-white" : "bg-white/5 text-neutral-200 hover:bg-white/15"}`}
                            >
                                {name}
                            </button>
                        ))}
                    </div>
                    {selected && (
                        <figure className="overflow-hidden rounded-lg bg-black">
                            <Image src={asteroidAsset(selected, "webp")} alt="" width={384} height={384} className="aspect-square w-full object-cover" unoptimized />
                            <figcaption className="flex items-center justify-between px-2 py-1.5 text-xs">
                                <span className="font-semibold">{selected}</span>
                                <span className="text-neutral-400">
                                    {selected === "Ceres" || selected === "Vesta" ? "Dawn-based render" : "Illustrated surface"}
                                </span>
                            </figcaption>
                        </figure>
                    )}
                    {pending && !available.length && <p role="status" className="text-xs text-neutral-300">Loading asteroid positions…</p>}
                    {failed && (
                        <p role="status" className="text-xs text-neutral-300">
                            Couldn’t load asteroid positions.{" "}
                            <button type="button" onClick={onRetry} className="font-semibold text-purple-200 underline">Retry</button>
                        </p>
                    )}
                    {!pending && !failed && available.length === 0 && (
                        <p role="status" className="text-xs text-neutral-300">Asteroid positions are unavailable for this date.</p>
                    )}
                    {available.length > 0 && selected && !positions[selected] && !pending && (
                        <p role="status" className="text-xs text-neutral-300">{selected} has no position available for this date.</p>
                    )}
                    {modelFailures.length > 0 && <p className="text-xs text-neutral-300">3D model unavailable for {modelFailures.join(", ")}.</p>}
                </section>
            )}
        </div>
    );
}
