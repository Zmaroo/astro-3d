import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { ReplayNavigation } from "@/components/replays/ReplayNavigation";
import { HALLEY_IMAGE } from "@/lib/halleyImage";
import { HALLEY_VISITS } from "@/lib/halleyVisits";

export const metadata: Metadata = {
    title: "Halley’s Comet | Astro-3D",
    description: "Jump to Halley’s 1986 Giotto encounter or its predicted 2061 return.",
};

export default function HalleyPage() {
    return (
        <>
            <ReplayNavigation active="halley" />
            <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Halley’s Comet</h1>
            <p className="mt-2 text-sm text-slate-300">Follow 1P/Halley in the Solar System scene using its JPL Horizons orbit.</p>
            <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <figure className="overflow-hidden rounded-2xl border border-slate-700 bg-black">
                    <Image
                        src={HALLEY_IMAGE.src}
                        alt="Halley’s nucleus photographed by the Giotto spacecraft in 1986"
                        width={HALLEY_IMAGE.width}
                        height={HALLEY_IMAGE.height}
                        className="mx-auto h-auto max-h-[64dvh] w-full object-contain"
                        unoptimized
                    />
                    <figcaption className="space-y-2 border-t border-slate-800 p-4 text-xs leading-relaxed text-slate-300">
                        <p>{HALLEY_IMAGE.description}</p>
                        <a href={HALLEY_IMAGE.source} className="text-cyan-200 underline underline-offset-2">{HALLEY_IMAGE.credit}</a>
                    </figcaption>
                </figure>
                <div className="space-y-3">
                    {HALLEY_VISITS.map((visit) => (
                        <section key={visit.id} className="space-y-2 rounded-2xl border border-slate-700 bg-[#101827] p-4">
                            <h2 className="font-semibold">{visit.title}</h2>
                            <p className="font-mono text-xs text-cyan-100">{visit.dateLabel}</p>
                            <p className="text-sm leading-relaxed text-slate-300">{visit.description}</p>
                            <Link
                                href={`/?halley=${visit.id}`}
                                className="inline-block rounded-lg border border-cyan-300/50 bg-cyan-950/75 px-3 py-2 text-sm font-semibold text-cyan-50 hover:bg-cyan-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                            >
                                Jump to {visit.label}
                            </Link>
                        </section>
                    ))}
                    <p className="px-1 text-xs leading-relaxed text-slate-400">Each jump pauses the clock at the selected event. Use Play and the speed controls to follow the comet.</p>
                </div>
            </div>
        </>
    );
}
