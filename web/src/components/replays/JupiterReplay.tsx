"use client";

import Image from "next/image";
import { useEffect, useId, useState } from "react";

const OBSERVATION_YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2024] as const;
const LAST_FRAME = OBSERVATION_YEARS.length - 1;
const SOURCE = "https://esahubble.org/images/heic2416b/";
const CREDIT = "NASA, ESA, A. Simon (GSFC), M. Wong (UC Berkeley), J. DePasquale (STScI)";
const BUTTON = "rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm font-medium text-neutral-200 outline-offset-4 transition-colors hover:border-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-40 disabled:hover:bg-white/5";

function framePath(frame: number): string {
    return `/textures/replays/jupiter/heic2416b-${OBSERVATION_YEARS[frame]}.webp`;
}

export function JupiterReplay() {
    const [frame, setFrame] = useState(0);
    const [playRequested, setPlayRequested] = useState(false);
    const titleId = useId();
    const sliderId = useId();
    const playing = playRequested && frame < LAST_FRAME;
    const year = OBSERVATION_YEARS[frame];

    useEffect(() => {
        if (!playing) return;
        const timer = window.setInterval(() => setFrame((current) => Math.min(current + 1, LAST_FRAME)), 1200);
        return () => window.clearInterval(timer);
    }, [playing]);

    useEffect(() => {
        if (frame < LAST_FRAME) {
            const next = new window.Image();
            next.src = framePath(frame + 1);
        }
    }, [frame]);

    function selectFrame(next: number) {
        setPlayRequested(false);
        setFrame(next);
    }

    function togglePlayback() {
        if (playing) {
            setPlayRequested(false);
            return;
        }
        if (frame === LAST_FRAME) setFrame(0);
        setPlayRequested(true);
    }

    return (
        <section aria-labelledby={titleId} className="space-y-4">
            <header className="space-y-2">
                <h1 id={titleId} className="text-3xl font-semibold tracking-tight sm:text-5xl">Jupiter through Hubble</h1>
                <p className="max-w-2xl text-sm text-neutral-300">
                    Follow the bands and the Great Red Spot, the orange oval south of the equator, across nine observations.
                </p>
            </header>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
                <figure className="overflow-hidden rounded-2xl border border-white/10 bg-black">
                    <div className="grid place-items-center">
                        <Image
                            width={668}
                            height={590}
                            src={framePath(frame)}
                            alt={`Hubble’s ${year} view of Jupiter, showing its cloud bands and Great Red Spot`}
                            style={{ width: "auto", height: "auto" }}
                            className="max-h-[43dvh] max-w-full object-contain lg:max-h-[63dvh]"
                            loading="eager"
                            unoptimized
                        />
                    </div>
                    <figcaption className="border-t border-white/10 px-4 py-3 text-xs leading-relaxed text-neutral-300">
                        <a href={SOURCE} className="text-amber-200 underline underline-offset-2">{CREDIT}</a>
                        <span className="block">Hubble WFC3/UVIS · F395N, F502N, F631N</span>
                    </figcaption>
                </figure>

                <div className="space-y-3 rounded-xl border border-white/10 bg-neutral-950/90 p-4">
                    <div className="flex items-center justify-between gap-3">
                        <label htmlFor={sliderId} className="text-sm font-medium text-neutral-200">Observation year</label>
                        <output htmlFor={sliderId} aria-live={playing ? "off" : "polite"} className="font-mono text-2xl tabular-nums text-amber-200">
                            {year}
                        </output>
                    </div>
                    <input
                        id={sliderId}
                        type="range"
                        min={0}
                        max={LAST_FRAME}
                        step={1}
                        value={frame}
                        aria-valuetext={String(year)}
                        onChange={(event) => selectFrame(event.currentTarget.valueAsNumber)}
                        className="block h-6 w-full cursor-pointer accent-amber-300 outline-offset-4 focus-visible:outline-2 focus-visible:outline-amber-300"
                    />
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={BUTTON} onClick={() => selectFrame(frame - 1)} disabled={frame === 0}>Earlier</button>
                        <button type="button" className={BUTTON} onClick={togglePlayback}>{playing ? "Pause snapshots" : "Play snapshots"}</button>
                        <button type="button" className={BUTTON} onClick={() => selectFrame(frame + 1)} disabled={frame === LAST_FRAME}>Later</button>
                    </div>
                    <p className="text-xs text-neutral-400">2015–2024 · The slider steps through published snapshots at uneven intervals.</p>
                </div>
            </div>
        </section>
    );
}
