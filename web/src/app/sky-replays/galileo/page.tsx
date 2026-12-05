import type { Metadata } from "next";

import { GalileoReplay } from "@/components/replays/GalileoReplay";
import { ReplayNavigation } from "@/components/replays/ReplayNavigation";

export const metadata: Metadata = {
    title: "Galileo’s Jupiter observations | Astro-3D",
    description: "Replay Galileo’s January 1610 observations from Padua alongside calculated views of Jupiter and its four largest moons.",
};

export default function GalileoPage() {
    return (
        <>
            <ReplayNavigation active="galileo" />
            <GalileoReplay />
        </>
    );
}
