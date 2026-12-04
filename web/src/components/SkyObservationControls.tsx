"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { HALLEY_VISITS, type HalleyVisitId } from "@/lib/halleyVisits";
import { SKY_MAP, type HubbleView } from "@/lib/skyObservations";
import { SKY_CATEGORIES, SKY_TARGETS, type SkyCategory, type SkyTargetId, type SkyTargetInfo } from "@/lib/skyTargets";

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

function TargetDetails({ target, distanceAu }: { target: SkyTargetInfo; distanceAu?: number }) {
    const { name, description, image, distanceLy, source, sourceLabel, views } = target;
    const stellarDistance = distanceLy == null ? null : new Intl.NumberFormat("en", {
        notation: distanceLy >= 10_000 ? "compact" : "standard",
        compactDisplay: "long",
        maximumFractionDigits: 2,
    }).format(distanceLy);

    return (
        <div className="space-y-2">
            <h3 className="text-sm font-semibold text-white">{name}</h3>
            {stellarDistance && <p className="text-xs text-cyan-100">About {stellarDistance} light-years away</p>}
            {distanceAu !== undefined && (
                <p className="font-mono text-xs text-cyan-100">{distanceAu.toFixed(2)} AU from Earth</p>
            )}
            {description && <p className="text-xs leading-relaxed text-neutral-300">{description}</p>}
            {views && <ObservationImages key={target.id} name={name} views={views} />}
            {image && (
                <figure className="overflow-hidden rounded-lg border border-white/10 bg-black">
                    <Image
                        src={image.src}
                        alt={name}
                        width={image.width}
                        height={image.height}
                        className="h-auto max-h-60 w-full object-contain"
                        unoptimized
                    />
                    <figcaption className="space-y-1.5 px-2.5 py-2 text-xs leading-snug text-cyan-200">
                        {image.description && <p className="text-neutral-300">{image.description}</p>}
                        <a href={image.source} className="underline underline-offset-2">{image.credit}</a>
                    </figcaption>
                </figure>
            )}
            {source && (
                <a href={source} className="inline-block text-xs text-cyan-200 underline underline-offset-2">
                    {sourceLabel ?? "Object data"}
                </a>
            )}
        </div>
    );
}

export function SkyObservationControls({
    open, category, selected, onCategoryChange, onToggle, onLocate, showOrbitTrails, onToggleOrbitTrails,
    plutoAvailable, halleyAvailable, onJumpToHalley, distanceAu, followingPlanet, onReturnToEarth,
}: {
    open: boolean;
    category: SkyCategory;
    selected: SkyTargetId | null;
    plutoAvailable: boolean;
    halleyAvailable: boolean;
    onJumpToHalley: (visit: HalleyVisitId) => void;
    distanceAu?: number;
    followingPlanet: boolean;
    onCategoryChange: (category: SkyCategory) => void;
    onReturnToEarth: () => void;
    onToggle: () => void;
    onLocate: (id: SkyTargetId) => void;
    showOrbitTrails: boolean;
    onToggleOrbitTrails: () => void;
}) {
    const panelId = useId();
    const toggle = useRef<HTMLButtonElement>(null);
    const targets = SKY_TARGETS.filter((target) => target.category === category);
    const observation = targets.find(({ id }) => id === selected);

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
                    aria-label="Sky objects"
                    className="fixed top-16 right-4 max-h-[calc(50dvh-5rem)] w-80 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-xl border border-white/15 bg-neutral-950/95 p-3 shadow-xl backdrop-blur-md md:max-h-[calc(100dvh-9rem)]"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-neutral-200">
                            Objects
                            <select
                                value={category}
                                onChange={(event) => {
                                    const next = SKY_CATEGORIES.find((entry) => entry === event.currentTarget.value);
                                    if (next) onCategoryChange(next);
                                }}
                                className="rounded-lg border border-white/15 bg-neutral-900 px-2 py-2 text-xs text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
                            >
                                {SKY_CATEGORIES.map((entry) => <option key={entry}>{entry}</option>)}
                            </select>
                        </label>
                        {followingPlanet && (
                            <button type="button" onClick={onReturnToEarth} className={`${BROWSE_BUTTON} border-cyan-200/35 text-cyan-100 hover:bg-cyan-950`}>
                                Back to Earth
                            </button>
                        )}
                    </div>
                    <div role="group" aria-label="Find in sky" className="flex flex-wrap gap-1.5">
                        {targets.map(({ id, name }) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => onLocate(id)}
                                aria-pressed={selected === id}
                                title={id === "Pluto" && !plutoAvailable ? "Requires a Pluto position from the ephemeris service" : undefined}
                                className={`${BROWSE_BUTTON} border-white/15 bg-white/5 hover:bg-white/10 aria-pressed:border-cyan-200/60 aria-pressed:bg-cyan-950`}
                            >
                                {name}
                            </button>
                        ))}
                    </div>
                    {category === "Comets" && (
                        <div role="group" aria-label="Jump to a Halley visit" className="flex flex-wrap gap-2">
                            {HALLEY_VISITS.map((visit) => (
                                <button
                                    type="button"
                                    key={visit.id}
                                    onClick={() => onJumpToHalley(visit.id)}
                                    title={`${visit.title}, ${visit.dateLabel} UTC`}
                                    className={`${BROWSE_BUTTON} border-cyan-200/35 text-cyan-100 hover:bg-cyan-950`}
                                >
                                    {visit.label}
                                </button>
                            ))}
                        </div>
                    )}
                    {observation && (
                        <div className="space-y-2 border-t border-white/10 pt-3">
                            {observation.id === "Pluto" && !plutoAvailable && (
                                <p className="text-xs text-amber-200">Pluto’s position is unavailable for this date or service.</p>
                            )}
                            {observation.id === "Halley" && !halleyAvailable && (
                                <p className="text-xs text-amber-200">Halley’s position requires the comet ephemeris service and a supported date.</p>
                            )}
                            <TargetDetails target={observation} distanceAu={distanceAu} />
                        </div>
                    )}
                    {category === "Stars" && (
                        <Link href="/star-neighborhood" className="inline-block text-xs font-semibold text-cyan-200 underline underline-offset-2">
                            Explore nearby stars in 3D
                        </Link>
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
