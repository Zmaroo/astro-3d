"use client";

import { useEffect, useState } from "react";
import { fetchOrbitTrails, orbitTrailsAt, type OrbitTrailBatch } from "@/lib/orbitTrails";

export function useOrbitTrails(anchor: number | null): OrbitTrailBatch["trails"] | undefined {
    const [batches, setBatches] = useState<OrbitTrailBatch[]>([]);
    const current = anchor === null ? undefined : orbitTrailsAt(batches, anchor);

    useEffect(() => {
        if (anchor === null || current || !Number.isFinite(anchor)) return;
        const requestedAnchor = anchor;
        const year = new Date(requestedAnchor).getUTCFullYear();
        if (year < 1 || year > 9999) return;
        const controller = new AbortController();

        async function loadTrails() {
            try {
                const batch = await fetchOrbitTrails(requestedAnchor, controller.signal);
                if (!controller.signal.aborted) {
                    setBatches((known) => [batch, ...known.filter((entry) => entry.anchor !== requestedAnchor)].slice(0, 4));
                }
            } catch {
                if (!controller.signal.aborted) timer = setTimeout(loadTrails, 5_000);
            }
        }

        // Defer scrubs and stop fetching when the month changes or trails are hidden.
        let timer = setTimeout(loadTrails, 120);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [anchor, current]);

    return current?.trails;
}
