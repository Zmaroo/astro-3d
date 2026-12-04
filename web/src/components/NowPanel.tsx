"use client";

import { useEffect, useId, useRef, useState } from "react";

import { chartFromPositions, computeChart, getZodiacSign, type ChartResult } from "@/lib/astrology";
import { getSignInterpretation, getAspectInterpretation } from "@/lib/interpretation";
import { fetchLiveChart, LIVE_CHART_SITE } from "@/lib/liveChart";

import { useTime } from "./timeContext";

interface LiveSnapshot {
    instant: number;
    chart: ChartResult;
    source: "engine" | "browser";
}

function browserChart(instant: number): LiveSnapshot {
    return {
        instant,
        chart: computeChart({ date: new Date(instant), lat: LIVE_CHART_SITE.latitude, lon: LIVE_CHART_SITE.longitude }),
        source: "browser",
    };
}

export default function NowPanel() {
    const { simDate, isPaused, seekRevision } = useTime();
    const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
    const [expanded, setExpanded] = useState(false);
    const detailsId = useId();
    const toggle = useRef<HTMLButtonElement>(null);
    const mouseInside = useRef(false);
    const epoch = useRef(simDate.getTime());
    const requestedRevision = useRef(-1);

    useEffect(() => {
        epoch.current = simDate.getTime();
    }, [simDate]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        async function refresh() {
            const instant = epoch.current;
            if (requestedRevision.current !== seekRevision) {
                requestedRevision.current = seekRevision;
                setSnapshot(browserChart(instant));
            }

            let retry = false;
            try {
                const positions = await fetchLiveChart(instant, signal);
                if (signal.aborted) return;
                if (positions) {
                    setSnapshot({
                        instant: positions.instant,
                        chart: chartFromPositions(positions.longitudes, positions.houseCusps, positions),
                        source: "engine",
                    });
                } else {
                    setSnapshot(browserChart(instant));
                }
            } catch {
                if (signal.aborted) return;
                setSnapshot(browserChart(instant));
                retry = true;
            }

            if (!isPaused || retry) timer = setTimeout(refresh, isPaused ? 5000 : 1000);
        }

        // A new seek supersedes the prior request. Coalesce rapid slider events.
        let timer = setTimeout(refresh, 100);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [isPaused, seekRevision]);

    if (!snapshot) return null;
    const { chart, instant, source } = snapshot;
    const chartDate = new Date(instant);

    const sunData = chart.planets.find(p => p.name === "Sun");
    const moonData = chart.planets.find(p => p.name === "Moon");
    const ascSignName = getZodiacSign(chart.ascendant).sign;

    const topAspects = chart.aspects.slice(0, 5);

    return (
        <section
            className={`fixed top-16 left-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-white/10 bg-black/60 text-white shadow-2xl backdrop-blur-md sm:top-4 ${expanded ? "w-80 max-h-[calc(100dvh-15rem)] sm:max-h-[90dvh]" : "w-fit"}`}
            aria-label="Cosmic Waiter"
            data-live-chart-source={source}
            onPointerEnter={(event) => {
                if (event.pointerType !== "mouse") return;
                mouseInside.current = true;
                setExpanded(true);
            }}
            onPointerLeave={(event) => {
                if (event.pointerType !== "mouse") return;
                mouseInside.current = false;
                const focused = document.activeElement;
                if (!event.currentTarget.contains(focused) || !focused?.matches(":focus-visible")) {
                    setExpanded(false);
                }
            }}
            onBlur={(event) => {
                if (!mouseInside.current && !event.currentTarget.contains(event.relatedTarget)) {
                    setExpanded(false);
                }
            }}
            onKeyDown={(event) => {
                if (event.key !== "Escape" || !expanded) return;
                event.stopPropagation();
                toggle.current?.focus();
                setExpanded(false);
            }}
        >
            <h2 className="shrink-0">
                <button
                    ref={toggle}
                    type="button"
                    aria-controls={detailsId}
                    aria-expanded={expanded}
                    onClick={() => setExpanded((open) => !open)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-purple-300"
                >
                    <span className="bg-gradient-to-r from-purple-400 to-pink-300 bg-clip-text text-sm font-bold text-transparent">
                        Cosmic Waiter
                    </span>
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"
                        className={`shrink-0 text-purple-200 motion-safe:transition-transform ${expanded ? "rotate-180" : ""}`}>
                        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                </button>
            </h2>
            <div id={detailsId} hidden={!expanded} className="min-h-0 overflow-y-auto px-4 pt-1 pb-4 scrollbar-hide">
                <p className="text-xs text-neutral-400 mb-4">
                    <time dateTime={chartDate.toISOString()}>{chartDate.toLocaleString()}</time>
                    {source === "browser" && <span> · Browser estimate</span>}
                </p>

                {/* Big 3 */}
                <div className="space-y-3 mb-6">
                    <div className="bg-white/5 p-3 rounded-lg">
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-orange-300 font-bold">Sun</span>
                            <span className="text-sm font-light">{sunData?.sign}</span>
                        </div>
                        <p className="text-xs text-neutral-300 leading-snug">
                            {sunData && getSignInterpretation(sunData.sign)}
                        </p>
                    </div>

                    <div className="bg-white/5 p-3 rounded-lg">
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-blue-300 font-bold">Moon</span>
                            <span className="text-sm font-light">{moonData?.sign}</span>
                        </div>
                        <p className="text-xs text-neutral-300 leading-snug">
                            {moonData && getSignInterpretation(moonData.sign)}
                        </p>
                    </div>

                    <div className="bg-white/5 p-3 rounded-lg">
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-purple-300 font-bold">Rising</span>
                            <span className="text-sm font-light">{ascSignName}</span>
                        </div>
                        <p className="text-xs text-neutral-300 leading-snug">
                            {ascSignName && getSignInterpretation(ascSignName)}
                        </p>
                    </div>
                </div>

                {/* Planets Table */}
                <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-500 mb-2">Planetary Positions</h3>
                <div className="grid grid-cols-2 gap-2 text-xs mb-6">
                    {chart.planets.map((p) => (
                        <div key={p.name} className="flex justify-between border-b border-white/5 py-1">
                            <span className="text-neutral-300">{p.name}</span>
                            <span className="font-mono text-neutral-400">{p.sign} {Math.floor(p.signDegree)}°</span>
                        </div>
                    ))}
                </div>

                {/* Aspects */}
                <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-500 mb-2">Current Vibes</h3>
                <div className="space-y-2">
                    {topAspects.map((a, i) => (
                        <div key={i} className="text-xs bg-black/20 p-2 rounded border border-white/5">
                            <div className="font-bold text-pink-200 mb-0.5">
                                {a.planet1} {a.type} {a.planet2}
                            </div>
                            <div className="text-neutral-400 italic">
                                ...suggests {getAspectInterpretation(a.type)}
                            </div>
                        </div>
                    ))}
                    {topAspects.length === 0 && <div className="text-xs text-neutral-500">No major aspects right now.</div>}
                </div>

                <div className="mt-6 pt-4 border-t border-white/10 text-center">
                    <a href="/chart" className="inline-block px-4 py-2 bg-white text-black text-sm font-bold rounded hover:bg-neutral-200 transition-colors">
                        Create Birth Chart →
                    </a>
                </div>
            </div>
        </section>
    );
}
