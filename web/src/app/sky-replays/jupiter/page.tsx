import type { Metadata } from "next";

import { JupiterReplay } from "@/components/replays/JupiterReplay";
import { ReplayNavigation } from "@/components/replays/ReplayNavigation";

export const metadata: Metadata = {
    title: "Jupiter through time | Astro-3D",
    description: "Explore dated Hubble observations of Jupiter’s Great Red Spot and cloud bands.",
};

export default function JupiterPage() {
    return (
        <>
            <ReplayNavigation active="jupiter" />
            <JupiterReplay />
        </>
    );
}
