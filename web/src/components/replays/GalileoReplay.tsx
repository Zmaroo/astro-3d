"use client";

import { useEffect, useId, useState } from "react";

import replayData from "@/lib/galileoReplayData.json";
import {
    fieldHalfWidth,
    formatRecordedGap,
    GALILEAN_MOONS,
    GALILEO_PLOT,
    modeledTime,
    telescopeOffset,
    type GalileoObservation,
} from "@/lib/galileoReplay";

const OBSERVATIONS: readonly GalileoObservation[] = replayData.snapshots;
const LAST_FRAME = OBSERVATIONS.length - 1;
const FIELD_ARCSEC = fieldHalfWidth(OBSERVATIONS);
const BUTTON = "rounded-lg border border-slate-600 px-3 py-2 text-sm font-medium text-slate-100 hover:border-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:opacity-40";
const STATUS: Record<string, string> = {
    visible: "In view",
    occulted: "Behind Jupiter",
    eclipsed: "In Jupiter’s shadow",
    transiting: "Crossing Jupiter’s disk",
};

function ComputedField({ observation }: { observation: GalileoObservation }) {
    const planetGradient = useId();
    const moons = GALILEAN_MOONS.map((moon) => ({ ...moon, ...observation.moons[moon.id] }));
    const { width, height, midY, halfSpan } = GALILEO_PLOT;
    const jupiterRadius = observation.jupiter.angular_semidiameter_arcsec * halfSpan / FIELD_ARCSEC;
    const closeGroups = observation.nominal_comparison.markers_east_to_west
        .filter(({ members }) => members.length > 1)
        .map(({ members }) => GALILEAN_MOONS.filter(({ id }) => members.includes(id)).map(({ name }) => name).join(" and "));

    return (
        <figure className="overflow-hidden rounded-xl border border-slate-700 bg-[#080e1a]">
            <figcaption className="border-b border-slate-800 px-4 py-3 text-sm font-medium">Computed sky</figcaption>
            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="block h-auto w-full"
                role="img"
                aria-label={`North up and east left. Jupiter and its moons as seen from Padua on ${observation.gregorian_date}. Positions and visibility are also listed below.`}
            >
                <defs>
                    <radialGradient id={planetGradient} cx=".35" cy=".28" r=".65">
                        <stop offset="0%" stopColor="#f8e9cf" />
                        <stop offset="65%" stopColor="#d6b38b" />
                        <stop offset="100%" stopColor="#906e67" />
                    </radialGradient>
                </defs>
                <path d={`M 14 ${midY} H ${width - 14}`} stroke="#46536b" strokeDasharray="3 6" />
                <circle cx={width / 2} cy={midY} r={jupiterRadius} fill={`url(#${planetGradient})`} stroke="#fbe6ce" strokeWidth=".5">
                    <title>Jupiter</title>
                </circle>
                {moons.filter(({ status }) => status === "visible" || status === "transiting").map((moon) => {
                    const { x, y } = telescopeOffset(moon.east_arcsec, moon.north_arcsec, FIELD_ARCSEC);
                    return (
                        <circle key={moon.id} cx={x} cy={y} r={3.4} fill={moon.color} stroke="#080e1a" strokeWidth=".75">
                            <title>{`${moon.name} · ${STATUS[moon.status]}`}</title>
                        </circle>
                    );
                })}
                <g fill="#bbc7da" fontSize="17" fontFamily="system-ui">
                    <text x="18" y="26">East</text>
                    <text x={width - 18} y="26" textAnchor="end">West</text>
                    {[-600, -300, 0, 300, 600].map((east) => {
                        const { x } = telescopeOffset(east, 0, FIELD_ARCSEC);
                        return (
                            <g key={east} transform={`translate(${x} 145)`}>
                                <path d="M 0 -6 V 0" stroke="#6a7b99" />
                                <text y="19" textAnchor="middle">{east === 0 ? "Jupiter" : `${Math.abs(east) / 60}′`}</text>
                            </g>
                        );
                    })}
                </g>
            </svg>
            <div className="space-y-2 border-t border-slate-800 px-4 py-3 text-xs leading-relaxed text-slate-300">
                <p>North up · angular distances to scale · moon markers enlarged</p>
                {closeGroups.length > 0 && (
                    <p>
                        {closeGroups.join(" · ")} {closeGroups.length === 1 ? "may appear as one point" : "may appear as two points"}.
                    </p>
                )}
                <p>
                    With a {replayData.nominal_close_pair_arcsec}″ blend threshold, the computed point count and east–west order{" "}
                    {observation.nominal_comparison.marker_order_matches ? "match" : "differ from"} the record.
                </p>
            </div>
        </figure>
    );
}

function RecordedField({ observation }: { observation: GalileoObservation }) {
    const { markers_east_to_west: marks, notes } = observation.observed;
    const { width, height, midY } = GALILEO_PLOT;
    const eastCount = marks.filter(({ side }) => side === "east").length;
    const westCount = marks.length - eastCount;
    const hasRecordedGaps = marks.some(({ distance_arcsec }) => typeof distance_arcsec === "number");

    return (
        <figure className="overflow-hidden rounded-xl border border-slate-700 bg-[#191612]">
            <figcaption className="border-b border-white/10 px-4 py-3 text-sm font-medium text-amber-100">Galileo’s record</figcaption>
            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="block h-auto w-full"
                role="img"
                aria-label={`Schematic of the recorded marks, ${eastCount} east and ${westCount} west of Jupiter.`}
            >
                <path d={`M 14 ${midY} H ${width - 14}`} stroke="#5e4e3e" strokeDasharray="3 6" />
                <circle cx={width / 2} cy={midY} r="13" fill="#b98d60" stroke="#f8cf9e" />
                {marks.map(({ side }, index) => {
                    const offset = index < eastCount ? index - eastCount : index - eastCount + 1;
                    return <circle key={`${side}-${index}`} cx={width / 2 + 54 * offset} cy={midY} r="5" fill="#ffe6ba" />;
                })}
                <g fill="#ebd4b6" fontSize="17" fontFamily="system-ui">
                    <text x="18" y="26">East</text>
                    <text x={width - 18} y="26" textAnchor="end">West</text>
                    <text x={width / 2} y="164" textAnchor="middle">Jupiter</text>
                </g>
            </svg>
            <div className="space-y-2 border-t border-white/10 px-4 py-3 text-xs leading-relaxed text-amber-50/90">
                <p>{notes}</p>
                {hasRecordedGaps && (
                    <details>
                        <summary className="cursor-pointer rounded text-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2">Recorded distances</summary>
                        <ul className="mt-1 list-disc pl-4">
                            {marks.map(({ side, distance_arcsec, measurement_from }, index) => (
                                typeof distance_arcsec === "number" && (
                                    <li key={`${side}-gap-${index}`}>
                                        {formatRecordedGap(distance_arcsec)}{" "}
                                        {measurement_from === "jupiter"
                                            ? `${side} of Jupiter`
                                            : `between ${side}ern points`}
                                    </li>
                                )
                            ))}
                        </ul>
                    </details>
                )}
                <p>
                    Spacing is schematic.{" "}
                    <a href={observation.source.image_url} className="rounded text-amber-200 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">
                        First edition, {observation.source.folio}
                    </a>
                </p>
            </div>
        </figure>
    );
}

function eastWestOffset(eastArcsec: number): string {
    return `${(Math.abs(eastArcsec) / 60).toFixed(2)}′ ${eastArcsec >= 0 ? "E" : "W"}`;
}

export function GalileoReplay() {
    const [index, setIndex] = useState(0);
    const [playRequested, setPlayRequested] = useState(false);
    const titleId = useId();
    const sliderId = useId();
    const playing = playRequested && index < LAST_FRAME;
    const observation = OBSERVATIONS[index];

    useEffect(() => {
        if (!playing) return;
        const timer = window.setInterval(() => {
            setIndex((current) => Math.min(current + 1, LAST_FRAME));
        }, 2500);
        return () => window.clearInterval(timer);
    }, [playing]);

    function selectFrame(frame: number) {
        setPlayRequested(false);
        setIndex(frame);
    }

    function togglePlayback() {
        if (playing) {
            setPlayRequested(false);
        } else {
            if (index === LAST_FRAME) setIndex(0);
            setPlayRequested(true);
        }
    }

    return (
        <section aria-labelledby={titleId} className="space-y-5">
            <header className="space-y-2">
                <h1 id={titleId} className="text-3xl font-semibold tracking-tight sm:text-5xl">Galileo’s Jupiter observations</h1>
                <p className="max-w-2xl text-sm text-slate-300">
                    Step through Galileo’s January 1610 observations from Padua and compare his record with the calculated sky.
                </p>
            </header>

            <div className="grid gap-4 rounded-xl border border-slate-700 bg-slate-950/80 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="space-y-2">
                    <label htmlFor={sliderId} className="block text-xs font-medium uppercase tracking-wide text-slate-400">Observation</label>
                    <output htmlFor={sliderId} className="block" aria-live={playing ? "off" : "polite"} aria-atomic="true">
                        <span className="block text-lg font-semibold text-cyan-100">
                            January {Number(observation.gregorian_date.slice(8, 10))}, 1610
                        </span>{" "}
                        <span className="block text-xs text-slate-300">{observation.clock} · {modeledTime(observation.ut1)} modeled</span>
                    </output>
                    <input
                        id={sliderId}
                        type="range"
                        min={0}
                        max={LAST_FRAME}
                        step={1}
                        value={index}
                        aria-valuetext={`${observation.gregorian_date}, ${observation.clock}`}
                        className="block h-6 w-full cursor-pointer accent-cyan-300 sm:max-w-sm"
                        onChange={(event) => selectFrame(event.currentTarget.valueAsNumber)}
                    />
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={BUTTON} disabled={index === 0} onClick={() => selectFrame(index - 1)}>Earlier</button>
                    <button type="button" className={BUTTON} onClick={togglePlayback}>{playing ? "Pause" : "Play observations"}</button>
                    <button type="button" className={BUTTON} disabled={index === LAST_FRAME} onClick={() => selectFrame(index + 1)}>Later</button>
                </div>
            </div>

            <div className="grid items-start gap-4 md:grid-cols-2">
                <ComputedField observation={observation} />
                <RecordedField observation={observation} />
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-700">
                <table className="w-full min-w-[19rem] text-left text-sm">
                    <caption className="border-b border-slate-800 px-4 py-3 text-left font-medium">Calculated moon positions</caption>
                    <thead className="bg-slate-900/80 text-xs text-slate-300">
                        <tr>
                            <th scope="col" className="px-4 py-2 font-medium">Moon</th>
                            <th scope="col" className="px-4 py-2 font-medium">Offset</th>
                            <th scope="col" className="px-4 py-2 font-medium">Geometry</th>
                        </tr>
                    </thead>
                    <tbody>
                        {GALILEAN_MOONS.map(({ id, name, color }) => {
                            const moon = observation.moons[id];
                            return (
                                <tr key={id} className="border-t border-slate-800">
                                    <th scope="row" className="px-4 py-2 font-medium">
                                        <span className="mr-2 inline-block size-2 rounded-full" style={{ backgroundColor: color }} />
                                        {name}
                                    </th>
                                    <td className="px-4 py-2 font-mono tabular-nums text-slate-300">{eastWestOffset(moon.east_arcsec)}</td>
                                    <td className="px-4 py-2 text-slate-300">{STATUS[moon.status]}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <p className="max-w-3xl text-xs leading-relaxed text-slate-400">
                Time is reconstructed from Galileo’s evening clock and calculated sunset in Padua. Close moons may have looked like one point of light.
                The geometric view uses{" "}
                <a className="text-cyan-200 underline underline-offset-2" href="https://ssd.jpl.nasa.gov/sats/ephem/files.html">JPL JUP365</a>
                {" "}with DE440.{" "}
                <a className="text-cyan-200 underline underline-offset-2" href="https://brunelleschi.imss.fi.it/galileopalazzostrozzi/oggetto/GalileoGalileiDiarioAutografoOsservazioniGiove.html">Galileo’s observing diary</a>
            </p>
        </section>
    );
}
