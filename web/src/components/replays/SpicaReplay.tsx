"use client";

import { useEffect, useState } from "react";

import replayData from "@/lib/spicaReplayData.json";
import { interpolatedClearance, starIsVisible, utcTime, type Contact, type SpicaReplayData } from "@/lib/spicaReplay";

import { LunarLimbDiagram } from "./LunarLimbDiagram";

const { epochUtc, durationSeconds, sampleStepSeconds, sites }: SpicaReplayData = replayData;
const SPEEDS = [
    { value: 0.25, label: "¼×" },
    { value: 1, label: "1×" },
    { value: 8, label: "8×" },
    { value: 30, label: "30×" },
];
const MODELS = [
    { id: "terrain", label: "Lunar terrain" },
    { id: "sphere", label: "Smooth Moon" },
] as const;
const CONTROL = "rounded-md border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:border-cyan-300/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:opacity-40 aria-pressed:border-cyan-300/60 aria-pressed:bg-cyan-950/70 aria-pressed:text-cyan-100";

function ContactTrack({ label, contacts, seconds, color }: {
    label: string;
    contacts: readonly Contact[];
    seconds: number;
    color: string;
}) {
    return (
        <div className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
            <span className="text-xs text-slate-300">{label}</span>
            <div aria-hidden="true" className="relative mx-2 h-3 rounded-sm bg-slate-800">
                {contacts.map(({ kind, seconds: from }, index) => {
                    if (kind !== "D") return null;
                    const to = contacts[index + 1]?.seconds ?? durationSeconds;
                    return (
                        <span
                            key={from}
                            className={`absolute inset-y-0 ${color}`}
                            style={{ left: `${from / durationSeconds * 100}%`, width: `${(to - from) / durationSeconds * 100}%` }}
                        />
                    );
                })}
                <span
                    className="absolute -inset-y-0.5 w-px bg-slate-50"
                    style={{ left: `${seconds / durationSeconds * 100}%` }}
                />
            </div>
        </div>
    );
}

export function SpicaReplay() {
    const [siteIndex, setSiteIndex] = useState(0);
    const [modelId, setModelId] = useState<typeof MODELS[number]["id"]>("terrain");
    const [speed, setSpeed] = useState(SPEEDS[0].value);
    const [playback, setPlayback] = useState({ seconds: sites[0].observedContacts[0].seconds - 1.5, playing: false });
    const { seconds, playing } = playback;
    const site = sites[siteIndex];
    const model = site.models[modelId];
    const visible = starIsVisible(model.contacts, seconds);
    const observedVisible = starIsVisible(site.observedContacts, seconds);
    const clearance = interpolatedClearance(model.clearanceMeters, sampleStepSeconds, seconds);
    const previous = site.observedContacts.findLast((contact) => contact.seconds < seconds - 0.01);
    const next = site.observedContacts.find((contact) => contact.seconds > seconds + 0.01);

    useEffect(() => {
        if (!playing) return;
        let frame: number;
        let last = performance.now();
        function advance(now: number) {
            const elapsed = Math.min(0.1, (now - last) / 1000) * speed;
            last = now;
            setPlayback((state) => {
                if (!state.playing) return state;
                const time = Math.min(durationSeconds, state.seconds + elapsed);
                return { seconds: time, playing: time < durationSeconds };
            });
            frame = requestAnimationFrame(advance);
        }
        frame = requestAnimationFrame(advance);
        return () => cancelAnimationFrame(frame);
    }, [playing, speed]);

    function seek(time: number) {
        setPlayback({ seconds: time, playing: false });
    }

    function togglePlayback() {
        setPlayback((state) => ({
            playing: !state.playing,
            seconds: state.seconds >= durationSeconds ? 0 : state.seconds,
        }));
    }

    return (
        <section aria-labelledby="spica-title">
            <h1 id="spica-title" className="text-3xl font-semibold tracking-tight sm:text-5xl">The Moon grazes Spica</h1>
            <p className="mt-2 text-sm text-slate-300">November 27, 2024 · Near Paint Rock, Texas</p>

            <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
                <div className="min-w-0 space-y-4 rounded-2xl border border-slate-700/70 bg-[#101827] p-3 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-lg font-semibold tabular-nums sm:text-2xl">
                            {utcTime(epochUtc, seconds, true)} <span className="text-xs font-normal text-slate-400">UTC</span>
                        </p>
                        <div className="flex flex-wrap gap-2 text-xs font-medium">
                            <span className="rounded-full border border-amber-300/35 bg-amber-950/40 px-3 py-1.5 text-amber-100">
                                Observed · {observedVisible ? "Visible" : "Hidden"}
                            </span>
                            <span className="rounded-full border border-cyan-300/35 bg-cyan-950/50 px-3 py-1.5 text-cyan-100">
                                Model · {visible ? "Visible" : "Hidden"}
                            </span>
                        </div>
                    </div>

                    <LunarLimbDiagram
                        epoch={epochUtc}
                        duration={durationSeconds}
                        seconds={seconds}
                        step={sampleStepSeconds}
                        smooth={site.models.sphere.clearanceMeters}
                        limb={model.clearanceMeters}
                        visible={visible}
                    />
                    <div className="space-y-2">
                        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
                            <label htmlFor="spica-time" className="text-xs font-medium text-slate-200">Replay time</label>
                            <input
                                id="spica-time"
                                type="range"
                                min={0}
                                max={durationSeconds}
                                step={0.001}
                                value={seconds}
                                aria-valuetext={`${utcTime(epochUtc, seconds, true)} UTC`}
                                onChange={(event) => seek(Number(event.currentTarget.value))}
                                className="h-5 w-full cursor-pointer appearance-auto accent-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                            />
                        </div>
                        <ContactTrack label="Observed" contacts={site.observedContacts} seconds={seconds} color="bg-amber-300/75" />
                        <ContactTrack label="Model" contacts={model.contacts} seconds={seconds} color="bg-cyan-300/75" />
                        <p className="text-xs text-slate-400">Colored intervals show when Spica was hidden.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-700 pt-3">
                        <button type="button" onClick={togglePlayback} className={`${CONTROL} min-w-20 bg-cyan-950/70`}>
                            {playing ? "Pause" : "Play"}
                        </button>
                        <button type="button" className={CONTROL} disabled={!previous} onClick={() => previous && seek(previous.seconds)}>
                            Previous contact
                        </button>
                        <button type="button" className={CONTROL} disabled={!next} onClick={() => next && seek(next.seconds)}>
                            Next contact
                        </button>
                        <label className="ml-auto flex items-center gap-2 text-sm text-slate-300">
                            Speed
                            <select
                                value={speed}
                                onChange={(event) => setSpeed(Number(event.currentTarget.value))}
                                className="rounded-md border border-slate-700 bg-[#101827] px-2 py-2 focus-visible:outline-2 focus-visible:outline-cyan-300"
                            >
                                {SPEEDS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </label>
                    </div>
                </div>

                <aside className="space-y-5 rounded-2xl border border-slate-700/70 bg-[#101827] p-4 sm:p-5">
                    <fieldset>
                        <legend className="mb-2 text-sm font-semibold">Viewpoint</legend>
                        <div className="flex flex-wrap gap-2">
                            {sites.map(({ id, name }, index) => (
                                <button key={id} type="button" className={CONTROL} aria-pressed={siteIndex === index} onClick={() => setSiteIndex(index)}>
                                    {name}
                                </button>
                            ))}
                        </div>
                        <p className="mt-2 text-xs text-slate-400">The sites were 49 meters apart.</p>
                    </fieldset>

                    <fieldset>
                        <legend className="mb-2 text-sm font-semibold">Moon model</legend>
                        <div className="flex flex-wrap gap-2">
                            {MODELS.map(({ id, label }) => (
                                <button key={id} type="button" className={CONTROL} aria-pressed={modelId === id} onClick={() => setModelId(id)}>
                                    {label}
                                </button>
                            ))}
                        </div>
                    </fieldset>

                    <dl className="grid grid-cols-2 gap-2 border-t border-slate-700 pt-4">
                        <div className="rounded-lg bg-slate-900 px-3 py-2">
                            <dt className="text-xs text-slate-300">Observed contacts</dt>
                            <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-amber-100">{site.observedContacts.length}</dd>
                        </div>
                        <div className="rounded-lg bg-slate-900 px-3 py-2">
                            <dt className="text-xs text-slate-300">Model contacts</dt>
                            <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-cyan-100">{model.contacts.length}</dd>
                        </div>
                        <div className="col-span-2 mt-2 grid grid-cols-2 text-sm">
                            <dt className="text-slate-400">Timing RMS</dt>
                            <dd className="text-right font-mono tabular-nums">
                                {model.rmsResidualSeconds === null ? "—" : `${model.rmsResidualSeconds.toFixed(3)} s`}
                            </dd>
                        </div>
                        <div className="col-span-2 grid grid-cols-[1fr_auto] text-sm">
                            <dt className="text-slate-400">Model clearance</dt>
                            <dd className="text-right font-mono tabular-nums">
                                {clearance >= 0 ? "+" : "−"}{Math.abs(clearance).toFixed(1)} m
                            </dd>
                        </div>
                    </dl>
                    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-cyan-200">
                        <a className="underline underline-offset-2" href="https://occultations.org/publications/rasc/2025/20241127Spica.htm">Observer report</a>
                        <a className="underline underline-offset-2" href="https://imbrium.mit.edu/DATA/LOLA_GDR/CYLINDRICAL/IMG/">NASA lunar terrain</a>
                    </div>
                </aside>
            </div>

            <section aria-labelledby="contact-title" className="mt-6 rounded-2xl border border-slate-700/70 bg-[#101827] p-4 sm:p-5">
                <h2 id="contact-title" className="text-lg font-semibold">Contact times at {site.name}</h2>
                <p className="mt-1 text-sm text-slate-400">Select a time to jump to it in the replay.</p>
                <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="border-b border-slate-600 text-left text-xs text-slate-300">
                            <tr>
                                <th scope="col" className="px-1 py-2 sm:px-2">Contact</th>
                                <th scope="col" className="px-1 py-2 sm:px-2">Observed UTC</th>
                                <th scope="col" className="px-1 py-2 sm:px-2">Model UTC</th>
                                <th scope="col" className="px-1 py-2 text-right sm:px-2">Model − observed</th>
                            </tr>
                        </thead>
                        <tbody>
                            {site.observedContacts.map(({ id, kind, seconds: observed }) => {
                                const predicted = model.contacts.find((contact) => contact.observedId === id);
                                const residual = predicted?.residualSeconds;
                                return (
                                    <tr key={id} className="border-b border-slate-800">
                                        <th scope="row" className="px-1 py-2 text-left font-normal sm:px-2">
                                            <span className="font-mono text-slate-400">{id}</span>{" "}
                                            <span className="hidden sm:inline">{kind === "D" ? "Disappears" : "Reappears"}</span>
                                        </th>
                                        <td className="px-1 py-2 sm:px-2">
                                            <button type="button" onClick={() => seek(observed)} className="rounded font-mono text-xs text-amber-100 tabular-nums underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 sm:text-sm">
                                                {utcTime(epochUtc, observed, true)}
                                            </button>
                                        </td>
                                        <td className="px-1 py-2 sm:px-2">
                                            {predicted ? (
                                                <button type="button" onClick={() => seek(predicted.seconds)} className="rounded font-mono text-xs text-cyan-100 tabular-nums underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 sm:text-sm">
                                                    {utcTime(epochUtc, predicted.seconds, true)}
                                                </button>
                                            ) : "—"}
                                        </td>
                                        <td className="px-1 py-2 text-right font-mono text-xs tabular-nums sm:px-2 sm:text-sm">
                                            {residual == null ? "—" : `${residual >= 0 ? "+" : "−"}${Math.abs(residual).toFixed(3)} s`}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>
        </section>
    );
}
