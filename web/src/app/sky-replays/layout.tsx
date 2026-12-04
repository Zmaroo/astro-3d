import Link from "next/link";
import type { ReactNode } from "react";

export default function SkyReplayLayout({ children }: { children: ReactNode }) {
    return (
        <main className="min-h-dvh bg-[#080c13] px-4 pb-12 text-slate-100 sm:px-8">
            <div className="mx-auto max-w-7xl">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 py-4">
                    <Link href="/" className="rounded text-sm font-semibold text-slate-200 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300">
                        <span aria-hidden="true">← </span> Astro-3D
                    </Link>
                    <span className="text-sm font-medium text-slate-400">Sky replays</span>
                </header>
                {children}
            </div>
        </main>
    );
}
