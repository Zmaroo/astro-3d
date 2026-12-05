"use client";

import { useEffect, useRef, useState } from "react";

import { MAX_BIRTHPLACE_QUERY_LENGTH, normalizeBirthplaceQuery, type Birthplace } from "@/lib/birthplace";

type Lookup =
    | { status: "idle" | "loading" | "error" }
    | { status: "complete"; places: Birthplace[] };

export function BirthplaceSearch({ appliedLabel, onSelect }: {
    appliedLabel: string;
    onSelect: (place: Birthplace) => void;
}) {
    const [query, setQuery] = useState("");
    const [lookup, setLookup] = useState<Lookup>({ status: "idle" });
    const input = useRef<HTMLInputElement>(null);
    const request = useRef<AbortController | null>(null);
    const cityName = normalizeBirthplaceQuery(query.split(",")[0]);
    const canSearch = [...cityName].length >= 2 && lookup.status !== "loading";

    useEffect(() => () => request.current?.abort(), []);

    async function search() {
        if (!canSearch) return;
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setLookup({ status: "loading" });
        try {
            const searchParams = new URLSearchParams({ q: query.trim() });
            const response = await fetch(`/api/birthplaces?${searchParams}`, { signal: controller.signal });
            if (!response.ok) throw new Error("City lookup failed");
            const { places }: { places: Birthplace[] } = await response.json();
            if (!controller.signal.aborted) setLookup({ status: "complete", places });
        } catch {
            if (!controller.signal.aborted) setLookup({ status: "error" });
        }
    }

    let feedback = "";
    if (lookup.status === "loading") feedback = "Searching for cities…";
    if (lookup.status === "error") feedback = "City search is unavailable. Enter the coordinates below.";
    if (lookup.status === "complete") {
        feedback = lookup.places.length > 0
            ? "Select the matching city."
            : "No city matches. Try the city and a state or country, or enter coordinates below.";
    }

    return (
        <div>
            <label htmlFor="birth-city" className="mb-2 block text-sm font-bold text-neutral-400">Birth city</label>
            <div className="flex gap-2">
                <input
                    ref={input}
                    id="birth-city"
                    type="search"
                    placeholder="City, state or country"
                    autoComplete="off"
                    maxLength={MAX_BIRTHPLACE_QUERY_LENGTH}
                    value={query}
                    aria-describedby="birth-city-help"
                    onChange={(event) => {
                        request.current?.abort();
                        setQuery(event.target.value);
                        setLookup({ status: "idle" });
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            void search();
                        }
                    }}
                    className="min-w-0 grow rounded border border-neutral-700 bg-black px-3 py-2 text-white focus:border-purple-500 focus:outline-none"
                />
                <button
                    type="button"
                    disabled={!canSearch}
                    onClick={() => void search()}
                    className="shrink-0 rounded border border-purple-500/50 px-3 py-2 text-sm font-semibold text-purple-200 hover:bg-purple-500/10 disabled:opacity-50"
                >
                    Find city
                </button>
            </div>
            <p id="birth-city-help" className="mt-2 text-sm text-neutral-400">
                Choose a city to fill its location and time zone, or enter coordinates below. Place data by{" "}
                <a href="https://www.geonames.org/" className="underline">GeoNames</a>.
            </p>
            <p role="status" className={feedback || appliedLabel ? "mt-2 text-sm text-neutral-300" : "sr-only"}>
                {feedback || (appliedLabel && `Using ${appliedLabel}.`)}
            </p>
            {lookup.status === "complete" && lookup.places.length > 0 && (
                <ul className="mt-2 max-h-56 overflow-y-auto rounded border border-neutral-700 bg-black">
                    {lookup.places.map((place) => (
                        <li key={place.id} className="border-b border-neutral-800 last:border-0">
                            <button
                                type="button"
                                onClick={() => {
                                    onSelect(place);
                                    setLookup({ status: "idle" });
                                    input.current?.focus();
                                }}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-purple-500/10 focus-visible:bg-purple-500/10"
                            >
                                <span className="block text-white">{place.label}</span>
                                <span className="block text-xs text-neutral-400">{place.timeZone}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
