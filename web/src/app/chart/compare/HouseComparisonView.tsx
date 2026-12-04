"use client";

import { useState } from "react";

import { HouseComparisonWheel } from "@/components/natal/HouseComparisonWheel";
import type { PlanetData } from "@/lib/astrology";
import type { HouseComparisonEntry } from "@/lib/houseComparison";
import { HOUSE_SYSTEMS, type HouseSystem } from "@/lib/natalChart";

type ReadyHouseSystem = Extract<HouseComparisonEntry, { status: "ready" }>;
type WheelSide = "left" | "right";

const WHEEL_LABELS = { left: "Left wheel", right: "Right wheel" };

function houseSystemLabel(id: HouseSystem) {
    return HOUSE_SYSTEMS.find((system) => system.id === id)?.label ?? id;
}

function WheelPanel({ side, entry, entries, changedPlanets, anchorLongitude, onSelect }: {
    side: WheelSide;
    entry?: ReadyHouseSystem;
    entries: readonly HouseComparisonEntry[];
    changedPlanets: ReadonlySet<string>;
    anchorLongitude: number;
    onSelect: (id: HouseSystem) => void;
}) {
    const id = `comparison-${side}-system`;
    const labelColor = side === "left" ? "text-violet-300" : "text-teal-300";
    return (
        <div className="min-w-0 rounded-2xl border border-white/10 bg-neutral-900/60 px-4 pb-2 pt-4 sm:px-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={id} className={`text-sm font-semibold ${labelColor}`}>{WHEEL_LABELS[side]}</label>
                <select
                    id={id}
                    className="min-w-0 max-w-full rounded-lg border border-white/20 bg-black px-3 py-2 text-sm font-medium text-white [color-scheme:dark] focus-visible:outline-2 focus-visible:outline-violet-300 disabled:text-neutral-400"
                    disabled={!entry}
                    value={entry?.id ?? ""}
                    onChange={(event) => {
                        const next = entries.find((candidate) => candidate.id === event.target.value);
                        if (next?.status === "ready") onSelect(next.id);
                    }}
                >
                    {!entry && <option value="">No second system available</option>}
                    {entries.map((candidate) => (
                        <option key={candidate.id} value={candidate.id} disabled={candidate.status !== "ready"}>
                            {houseSystemLabel(candidate.id)}{candidate.status !== "ready" ? " (unavailable)" : ""}
                        </option>
                    ))}
                </select>
            </div>
            {entry ? (
                <HouseComparisonWheel
                    chart={entry.chart}
                    label={houseSystemLabel(entry.id)}
                    changedPlanets={changedPlanets}
                    anchorLongitude={anchorLongitude}
                />
            ) : (
                <p className="px-2 py-12 text-center text-sm text-neutral-400">
                    The table shows why the other systems are unavailable for this chart.
                </p>
            )}
        </div>
    );
}

function HouseChanges({ changed, rightHouses, leftLabel, rightLabel }: {
    changed: readonly PlanetData[];
    rightHouses: ReadonlyMap<string, number>;
    leftLabel: string;
    rightLabel: string;
}) {
    return (
        <section className="rounded-2xl border border-white/10 bg-neutral-900/60 p-4 sm:p-5" aria-labelledby="house-changes-heading">
            <h2 id="house-changes-heading" className="font-semibold text-white">Planets that change houses</h2>
            <p className="mt-1 text-sm text-neutral-400" aria-live="polite">
                {changed.length > 0
                    ? `${changed.length} ${changed.length === 1 ? "planet changes" : "planets change"} houses from ${leftLabel} to ${rightLabel}. Amber markers identify them on both wheels.`
                    : `No planets change houses between ${leftLabel} and ${rightLabel}.`}
            </p>
            {changed.length > 0 && (
                <ul className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    {changed.map((planet) => (
                        <li key={planet.name} className="rounded-xl border border-amber-300/25 bg-amber-300/5 px-3 py-2 text-sm">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="font-semibold text-white">{planet.name}</span>
                                <span className="font-medium text-amber-200 sm:whitespace-nowrap">
                                    House {planet.house} <span aria-hidden="true">→</span><span className="sr-only"> to </span> {rightHouses.get(planet.name)}
                                </span>
                            </div>
                            <p className="text-xs text-neutral-300">
                                {planet.sign} {(Math.floor(planet.signDegree * 100) / 100).toFixed(2)}°
                            </p>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function HouseSystemsTable({ entries, planets, left, right }: {
    entries: readonly HouseComparisonEntry[];
    planets: readonly PlanetData[];
    left?: ReadyHouseSystem;
    right?: ReadyHouseSystem;
}) {
    return (
        <section aria-labelledby="house-table-heading" className="min-w-0 space-y-2">
            <h2 id="house-table-heading" className="font-semibold text-white">House placements by system</h2>
            {left && (
                <p id="house-table-description" className="text-sm text-neutral-400">
                    Each number is a house. Amber values differ from the left wheel ({houseSystemLabel(left.id)}).
                </p>
            )}
            <div
                aria-labelledby="house-table-heading"
                aria-describedby={left ? "house-table-description" : undefined}
                role="region"
                tabIndex={0}
                className="relative overflow-x-auto rounded-xl border border-white/10 focus-visible:outline-2 focus-visible:outline-violet-300"
            >
                <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-white/10 bg-neutral-900 text-neutral-300">
                        <tr>
                            <th scope="col" className="sticky left-0 z-10 min-w-36 bg-neutral-900 px-4 py-3">House system</th>
                            {planets.map(({ name }) => <th key={name} scope="col" className="px-3 py-3 text-center font-medium">{name}</th>)}
                            {planets.length === 0 && <th scope="col" className="px-3 py-3">Availability</th>}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                        {entries.map((entry) => {
                            const side = left?.id === entry.id ? "left" : right?.id === entry.id ? "right" : undefined;
                            const rowColor = side === "left" ? "bg-[#20182a]" : side === "right" ? "bg-[#122326]" : "bg-neutral-950";
                            const houses = entry.status === "ready"
                                ? new Map(entry.chart.planets.map(({ name, house }) => [name, house]))
                                : undefined;
                            return (
                                <tr key={entry.id} className={rowColor}>
                                    <th scope="row" className={`sticky left-0 z-10 whitespace-nowrap px-4 py-2.5 font-semibold text-white ${rowColor}`}>
                                        {houseSystemLabel(entry.id)}
                                        {side && (
                                            <span className={`block text-xs font-medium ${side === "left" ? "text-violet-300" : "text-teal-300"}`}>
                                                {WHEEL_LABELS[side]}
                                            </span>
                                        )}
                                        {entry.status === "unavailable" && (
                                            <span className="block text-xs font-medium text-amber-200">Unavailable</span>
                                        )}
                                    </th>
                                    {entry.status === "ready" ? planets.map(({ name, house: reference }) => {
                                        const house = houses?.get(name);
                                        const changed = Boolean(house && reference && house !== reference);
                                        return (
                                            <td key={name} className={`px-3 py-2.5 text-center font-mono ${changed ? "bg-amber-300/10 font-semibold text-amber-200" : "text-neutral-200"}`}>
                                                {house || <><span aria-hidden="true">—</span><span className="sr-only">Unavailable</span></>}
                                                {changed && <span className="sr-only">, differs from the left wheel</span>}
                                            </td>
                                        );
                                    }) : (
                                        <td colSpan={Math.max(1, planets.length)} className="px-3 py-2.5 text-neutral-300">
                                            <span className="block max-w-[calc(100vw_-_13rem)] md:max-w-none">{entry.message}</span>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

export function HouseComparisonView({ entries, baseHouse }: {
    entries: readonly HouseComparisonEntry[];
    baseHouse: HouseSystem;
}) {
    const [pair, setPair] = useState<Partial<Record<WheelSide, HouseSystem>>>({});
    const readyEntries = entries.filter((entry) => entry.status === "ready");
    const left = readyEntries.find(({ id }) => id === pair.left)
        ?? readyEntries.find(({ id }) => id === baseHouse)
        ?? readyEntries[0];
    const rightOptions = readyEntries.filter(({ id }) => id !== left?.id);
    const right = rightOptions.find(({ id }) => id === pair.right)
        ?? rightOptions.find(({ id }) => id === "whole-sign")
        ?? rightOptions[0];
    const leftPlanets = left?.chart.planets ?? [];
    const rightHouses = new Map(right?.chart.planets.map(({ name, house }) => [name, house]));
    const changed = leftPlanets.filter(({ name, house }) => {
        const rightHouse = rightHouses.get(name);
        return Boolean(house && rightHouse && house !== rightHouse);
    });
    const changedPlanets = new Set(changed.map(({ name }) => name));

    function select(side: WheelSide, id: HouseSystem) {
        // Selecting the system already on the other wheel swaps their positions.
        setPair(side === "left"
            ? { left: id, right: id === right?.id ? left?.id : right?.id }
            : { left: id === left?.id ? right?.id : left?.id, right: id });
    }

    return (
        <div className="space-y-6">
            {left && (
                <section aria-label="Chart wheels" className="grid gap-4 md:grid-cols-2">
                    <WheelPanel side="left" entry={left} entries={entries} changedPlanets={changedPlanets} anchorLongitude={left.chart.ascendant} onSelect={(id) => select("left", id)} />
                    <WheelPanel side="right" entry={right} entries={entries} changedPlanets={changedPlanets} anchorLongitude={left.chart.ascendant} onSelect={(id) => select("right", id)} />
                </section>
            )}
            {left && right && (
                <HouseChanges changed={changed} rightHouses={rightHouses} leftLabel={houseSystemLabel(left.id)} rightLabel={houseSystemLabel(right.id)} />
            )}
            <HouseSystemsTable entries={entries} planets={leftPlanets} left={left} right={right} />
        </div>
    );
}
