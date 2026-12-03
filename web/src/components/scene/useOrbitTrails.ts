"use client";

import { useEffect, useState } from "react";
import { fetchOrbitTrails, orbitTrailsAt, type OrbitTrailBatch } from "@/lib/orbitTrails";

export function useOrbitTrails(anchor: number): OrbitTrailBatch["trails"] | undefined {
    const [batches, setBatches] = useState<OrbitTrailBatch[]>([]);
    const current = orbitTrailsAt(batches, anchor);

    useEffect(() => {
        if (current || !Number.isFinite(anchor)) return;
        const year = new Date(anchor).getUTCFullYear();
        if (year < 1 || year > 9999) return;
        const controller = new AbortController();

        async function loadTrails() {
            try {
                const batch = await fetchOrbitTrails(anchor, controller.signal);
                if (!controller.signal.aborted) {
                    setBatches((known) => [batch, ...known.filter((entry) => entry.anchor !== anchor)].slice(0, 4));
                }
            } catch {
                if (!controller.signal.aborted) timer = setTimeout(loadTrails, 5_000);
            }
        }

        // Briefly defer scrubs and stop fetching when a different month is selected.
        let timer = setTimeout(loadTrails, 120);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [anchor, current]);

    return current?.trails;
}
