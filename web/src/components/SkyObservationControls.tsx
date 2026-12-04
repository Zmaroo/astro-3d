"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { SKY_MAP, SKY_OBSERVATIONS, type HubbleView, type SkyObservationId } from "@/lib/skyObservations";

const BROWSE_BUTTON = "rounded-lg border px-2.5 py-2 text-xs font-semibold outline-offset-2 focus-visible:outline-2 focus-visible:outline-cyan-300";

function ObservationImages({ name, views }: { name: string; views: readonly HubbleView[]}) {
    const [bandIndex, setBandIndex] = useState(0);
    const view = views[bandIndex];
    return (
        <div className="space-y-2.5">
            {views.length > 1 && (
                <div role="group" aria-label="Wavelength" className="flex flex-wrap gap-1.5">
                    {views.map(({ id, band }, index) => (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={bandIndex === index}
                            onClick={() => setBandIndex(index)}
                            className={`${BROWSE_BUTTON} border-white/15 bg-white/5 hover:bg-white/10 aria-pressed:border-cyan-200/60 aria-pressed:bg-cyan-950`}
                        >
                            {band}
                        </button>
                    ))}
                </div>
            )}
            <figure className="overflow-hidden rounded-lg border border-white/10 bg-black">
                <Image
                    src={`/textures/sky/${view.id}.webp`}
                    alt={`${name} observed by Hubble in ${view.band.toLowerCase()}`}
                    width={view.width}
                    height={view.height}
                    className="h-auto max-h-64 w-full object-contain"
                    unoptimized
                />
                <figcaption className="space-y-1 px-2.5 py-2 text-xs text-neutral-300">
                    <p>{view.description}</p>
                    <p>
                        <a href={`https://esahubble.org/images/${view.id}/`} className="text-cyan-200 underline underline-offset-2">
                            {view.credit}
                        </a>
                    </p>
                </figcaption>
            </figure>
            <p className="text-xs text-neutral-300">
                {view.observed} · {view.instrument} · {view.band}
            </p>
            <p className="text-xs text-neutral-400">{view.filters}</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-cyan-200 underline underline-offset-2">
                <a href={view.archive}>Observation data</a>
                <a href="https://esahubble.org/public/copyright/">Image license</a>
            </div>
        </div>
    );
}

export function SkyObservationControls({ open, selected, onToggle, onLocate, showOrbitTrails, onToggleOrbitTrails }: {
    open: boolean;
    selected: SkyObservationId | null;
    onToggle: () => void;
    onLocate: (id: SkyObservationId) => void;
    showOrbitTrails: boolean;
    onToggleOrbitTrails: () => void;
}) {
    const panelId = useId();
    const toggle = useRef<HTMLButtonElement>(null);
    const observation = SKY_OBSERVATIONS.find(({ id }) => id === selected);

    useEffect(() => {
        if (!open) return;
        function closeOnEscape(event: KeyboardEvent) {
            if (event.key !== "Escape") return;
            onToggle();
            toggle.current?.focus();
        }
        window.addEventListener("keydown", closeOnEscape);
        return () => window.removeEventListener("keydown", closeOnEscape);
    }, [open, onToggle]);

    return (
        <div className="fixed top-4 right-16 z-[51] flex items-center gap-2 text-white sm:right-36">
            <Link
                href="/sky-replays"
                aria-label="Sky replays"
                className={`${BROWSE_BUTTON} min-h-9 border-white/20 bg-black/70 text-sm backdrop-blur-sm hover:border-cyan-200/60`}
            >
                <span className="sm:hidden">Replays</span>
                <span className="hidden sm:inline">Sky replays</span>
            </Link>
            <button
                ref={toggle}
                type="button"
                onClick={onToggle}
                aria-label="Explore sky"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                className={`${BROWSE_BUTTON} min-h-9 border-white/20 bg-black/70 text-sm backdrop-blur-sm hover:border-cyan-200/60 aria-expanded:border-cyan-200/60 aria-expanded:bg-cyan-950/90`}
            >
                <span className="sm:hidden">Sky</span>
                <span className="hidden sm:inline">Explore sky</span>
            </button>
            <button
                type="button"
                onClick={onToggleOrbitTrails}
                aria-label="Orbit trails"
                aria-pressed={showOrbitTrails}
                title="Show planet paths relative to Earth"
                className={`${BROWSE_BUTTON} min-h-9 border-white/20 bg-black/70 text-sm backdrop-blur-sm hover:border-cyan-200/60 aria-pressed:border-cyan-200/60 aria-pressed:bg-cyan-950/90`}
            >
                <span className="sm:hidden">Orbits</span>
                <span className="hidden sm:inline">Orbit trails</span>
            </button>
            {open && (
                <section
                    id={panelId}
                    aria-label="Hubble observations"
                    className="fixed top-16 right-4 max-h-[calc(50dvh-5rem)] w-80 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-xl border border-white/15 bg-neutral-950/95 p-3 shadow-xl backdrop-blur-md md:max-h-[calc(100dvh-9rem)]"
                >
                    <div role="group" aria-label="Find in sky" className="flex flex-wrap gap-1.5">
                        {SKY_OBSERVATIONS.map(({ id, name }) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => onLocate(id)}
                                aria-pressed={selected === id}
                                className={`${BROWSE_BUTTON} border-white/15 bg-white/5 hover:bg-white/10 aria-pressed:border-cyan-200/60 aria-pressed:bg-cyan-950`}
                            >
                                {name}
                            </button>
                        ))}
                    </div>
                    {observation ? (
                        <ObservationImages key={observation.id} name={observation.name} views={observation.views} />
                    ) : (
                        <p className="text-xs text-neutral-300">Choose an object to find it in the sky and see Hubble’s view.</p>
                    )}
                    <p className="border-t border-white/10 pt-2 text-xs text-neutral-400">
                        Sky map by{" "}
                        <a href={SKY_MAP.source} className="underline underline-offset-2">{SKY_MAP.credit}</a>
                    </p>
                </section>
            )}
        </div>
    );
}
