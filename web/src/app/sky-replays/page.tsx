import type { Metadata } from "next";

import { ReplayNavigation } from "@/components/replays/ReplayNavigation";
import { SpicaReplay } from "@/components/replays/SpicaReplay";

export const metadata: Metadata = {
    title: "The Moon grazes Spica | Astro-3D",
    description: "Replay the November 2024 lunar graze of Spica from two observing sites in Texas.",
};

export default function SpicaPage() {
    return (
        <>
            <ReplayNavigation active="spica" />
            <SpicaReplay />
        </>
    );
}
