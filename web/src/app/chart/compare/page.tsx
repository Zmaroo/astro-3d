"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { loadHouseComparison, type HouseComparisonEntry } from "@/lib/houseComparison";
import {
    ECLIPTIC_FRAMES, HISTORICAL_DELTA_T_MODELS, HISTORICAL_TIME_SCALES, ZODIAC_MODES, formatNatalPositionSettings,
} from "@/lib/natalChart";
import {
    chartResultLink, formatBirthTime, formatHistoricalBirthTime, readNatalChartLink, type NatalChartInput,
} from "@/lib/natalChartLink";
import { HouseComparisonView } from "./HouseComparisonView";

function LoadingComparison() {
    return <p role="status" className="py-16 text-center text-sm text-neutral-400">Calculating house systems…</p>;
}

function describeBirth(input: NatalChartInput) {
    const { epoch } = input;
    if ("instant" in epoch) return `${formatBirthTime(epoch.instant, epoch.timeZone)} (${epoch.timeZone})`;
    const scale = HISTORICAL_TIME_SCALES.find(({ id }) => id === epoch.historical.scale)?.label;
    return `${formatHistoricalBirthTime(epoch.historical)} · ${scale}`;
}

function HouseComparison({ input }: { input: NatalChartInput }) {
    const [entries, setEntries] = useState<HouseComparisonEntry[] | null>(null);
    useEffect(() => {
        const controller = new AbortController();
        void loadHouseComparison(input, controller.signal).then((data) => {
            if (!controller.signal.aborted) setEntries(data);
        });
        return () => controller.abort();
    }, [input]);

    const zodiacLabel = ZODIAC_MODES.find(({ id }) => id === input.zodiac)?.label;
    const frameLabel = ECLIPTIC_FRAMES.find(({ id }) => id === input.eclipticFrame)?.label;
    const deltaT = "historical" in input.epoch ? input.epoch.deltaTModel : null;
    const deltaTLabel = HISTORICAL_DELTA_T_MODELS.find(({ id }) => id === deltaT)?.label;

    return (
        <>
            <header className="mb-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                <div>
                    <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Compare house systems</h1>
                    <p className="mt-3 text-sm text-neutral-300">{describeBirth(input)}</p>
                    <p className="mt-1 text-sm text-neutral-400">
                        {zodiacLabel} zodiac · {Math.abs(input.latitude).toFixed(4)}° {input.latitude < 0 ? "S" : "N"}
                        {`, ${Math.abs(input.longitude).toFixed(4)}° ${input.longitude < 0 ? "W" : "E"}`}
                        {deltaTLabel && ` · ${frameLabel} ecliptic · ${deltaTLabel} ΔT`}
                    </p>
                    <p className="mt-1 text-sm text-neutral-400">{formatNatalPositionSettings(input)}</p>
                </div>
                <Link href={chartResultLink(input)} className="text-sm font-semibold text-purple-300 underline-offset-4 hover:underline">
                    Back to natal chart
                </Link>
            </header>
            {entries ? <HouseComparisonView entries={entries} baseHouse={input.houseSystem} /> : <LoadingComparison />}
        </>
    );
}

function HouseComparisonContent() {
    const parsed = readNatalChartLink(useSearchParams());
    if ("message" in parsed) {
        return (
            <section className="space-y-4">
                <h1 className="text-3xl font-semibold tracking-tight">Compare house systems</h1>
                <p role="alert" className="text-neutral-300">{parsed.message}</p>
                <Link href={parsed.editHref} className="text-purple-300 underline underline-offset-4">Enter birth details</Link>
            </section>
        );
    }
    return <HouseComparison key={JSON.stringify(parsed.input)} input={parsed.input} />;
}

export default function HouseComparisonPage() {
    return (
        <main className="min-h-screen bg-black px-4 py-8 text-neutral-100 sm:px-8 lg:px-12">
            <div className="mx-auto max-w-7xl">
                <Suspense fallback={<LoadingComparison />}>
                    <HouseComparisonContent />
                </Suspense>
            </div>
        </main>
    );
}
