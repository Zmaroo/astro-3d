import type { Metadata } from "next";
import Link from "next/link";

import { StarNeighborhood } from "@/components/scene/StarNeighborhood";

export const metadata: Metadata = {
    title: "Nearby stars | Astro-3D",
    description: "Explore measured distances to nearby stars in three dimensions.",
};

export default function StarNeighborhoodPage() {
    return (
        <main className="min-h-dvh bg-[#080c13] px-4 pb-10 text-slate-100 sm:px-8">
            <div className="mx-auto max-w-7xl">
                <header className="border-b border-slate-800 py-4">
                    <Link href="/" className="rounded text-sm font-semibold text-slate-200 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300">
                        <span aria-hidden="true">← </span> Astro-3D
                    </Link>
                </header>
                <div className="py-6">
                    <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Nearby stars</h1>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                        Explore measured positions of selected stars within 50 light-years of the Sun.
                    </p>
                </div>
                <StarNeighborhood />
            </div>
        </main>
    );
}
