"use client";

import { useEffect, useRef, useState } from "react";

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
        <div className="fixed top-4 left-4 w-80 max-h-[90vh] overflow-y-auto bg-black/40 backdrop-blur-md text-white rounded-xl border border-white/10 p-4 shadow-2xl z-40 scrollbar-hide" data-live-chart-source={source}>
            <h2 className="text-xl font-bold mb-1 bg-gradient-to-r from-purple-400 to-pink-300 bg-clip-text text-transparent">
                Cosmic Waiter
            </h2>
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
    );
}
