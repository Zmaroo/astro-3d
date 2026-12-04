"use client";

import { useId } from "react";

import { interpolatedClearance, utcTime } from "@/lib/spicaReplay";

export function LunarLimbDiagram({ epoch, duration, seconds, step, smooth, limb, visible }: {
    epoch: string;
    duration: number;
    seconds: number;
    step: number;
    smooth: readonly number[];
    limb: readonly number[];
    visible: boolean;
}) {
    const skyGradient = useId();
    const moonGradient = useId();
    const width = 820;
    const height = 330;
    const starY = 113;
    const span = 22;
    const start = Math.min(duration - span, Math.max(0, seconds - span / 2));
    const end = start + span;
    const pixelsPerMeter = 0.062;
    const starClearance = interpolatedClearance(smooth, step, seconds);
    const segments = Math.ceil(span / step);
    const points = Array.from({ length: segments + 1 }, (_, index) => {
        const fraction = index / segments;
        const time = start + span * fraction;
        const relief = interpolatedClearance(smooth, step, time) - interpolatedClearance(limb, step, time);
        const y = starY + (starClearance - relief) * pixelsPerMeter;
        return `${(fraction * width).toFixed(2)} ${y.toFixed(2)}`;
    });
    const edge = `M ${points.join(" L ")}`;
    const starX = (seconds - start) / span * width;

    return (
        <figure>
            <div className="overflow-hidden rounded-xl border border-slate-700 bg-[#070d17]">
                <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="block h-auto min-h-36 w-full"
                    role="img"
                    aria-label={visible ? "The model shows Spica above the lunar limb." : "The model shows Spica blocked by the lunar limb."}
                >
                    <defs>
                        <linearGradient id={skyGradient} x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop stopColor="#040913" />
                            <stop offset="1" stopColor="#101e31" />
                        </linearGradient>
                        <linearGradient id={moonGradient} x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop stopColor="#7492ac" stopOpacity=".88" />
                            <stop offset="1" stopColor="#14243a" />
                        </linearGradient>
                    </defs>
                    <rect width={width} height={height} fill={`url(#${skyGradient})`} />
                    <path d={`M 0 ${starY} H ${width}`} stroke="#93c5d8" strokeOpacity=".24" strokeDasharray="3 9" />
                    <path d={`${edge} L ${width} ${height} L 0 ${height} Z`} fill={`url(#${moonGradient})`} />
                    <path d={edge} fill="none" stroke="#c1d4de" strokeWidth="1.6" />
                    {visible ? (
                        <g transform={`translate(${starX} ${starY})`}>
                            <circle r="14" fill="#fce1a5" fillOpacity=".1" />
                            <circle r="8" fill="#fce1a5" fillOpacity=".2" />
                            <path d="M -11 0 H 11 M 0 -11 V 11" stroke="#fce1a5" strokeOpacity=".6" />
                            <circle r="3.5" fill="#fff5d7" />
                        </g>
                    ) : (
                        <circle cx={starX} cy={starY} r="6" stroke="#ebf2fa" strokeDasharray="2 3" opacity=".58" fill="none" />
                    )}
                </svg>
            </div>
            <figcaption className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs leading-relaxed text-slate-400">
                <span>Magnified clearance diagram along Spica’s path.</span>
                <span className="font-mono tabular-nums">{utcTime(epoch, start)}–{utcTime(epoch, end)} UTC</span>
            </figcaption>
        </figure>
    );
}
