"use client";

import { useEffect, useState } from "react";

import { fetchScenePlanetWindow, scenePlanetPositionsAt, scenePlanetWindowStart, type ScenePlanetWindow } from "@/lib/scenePlanetPositions";

export function useScenePlanetPositions(epoch: number) {
    const [windows, setWindows] = useState<ScenePlanetWindow[]>([]);
    const start = scenePlanetWindowStart(epoch);
    const current = windows.find((window) => window.start === start);

    useEffect(() => {
        if (start === null || current) return;
        const requestedStart = start;
        const controller = new AbortController();

        async function loadWindow() {
            try {
                const window = await fetchScenePlanetWindow(requestedStart, controller.signal);
                if (window && !controller.signal.aborted) {
                    setWindows((known) => [window, ...known.filter((entry) => entry.start !== requestedStart)].slice(0, 4));
                }
            } catch {
                if (!controller.signal.aborted) timer = setTimeout(loadWindow, 5_000);
            }
        }

        // Coalesce distant jumps while scrubbing and abort the request when the window changes.
        let timer = setTimeout(loadWindow, 120);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [current, start]);

    return scenePlanetPositionsAt(windows, epoch);
}
