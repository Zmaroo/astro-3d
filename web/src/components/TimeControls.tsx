"use client";

import { useSyncExternalStore, type ChangeEvent } from "react";
import { useTime } from "./timeContext";

const subscribeToBrowser = () => () => {};

export default function TimeControls() {
    const { simDate, setSimDate, speed, setSpeed, isPaused, setIsPaused } = useTime();
    // The local clock and scrubber depend on the browser's time zone.
    const hydrated = useSyncExternalStore(subscribeToBrowser, () => true, () => false);

    const handleNow = () => {
        setSimDate(new Date());
        setSpeed(1);
        setIsPaused(false);
    };

    const formatTime = (d: Date) => {
        return d.toLocaleString("en-US", {
            weekday: "short",
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
    };

    const handleScrub = (e: ChangeEvent<HTMLInputElement>) => {
        // The slider uses hundredths of an hour. Convert its integer ticks
        // before flooring to minutes so exact values like 1.20 land at 1:12.
        const hourTicks = Math.round(Number(e.target.value) * 100);
        const minuteOfDay = Math.floor(hourTicks * 60 / 100);
        const d = new Date(simDate);
        d.setHours(Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0);
        setSimDate(d);
    };

    // Current hour float for scrubber default
    const currentHour = hydrated ? simDate.getHours() + simDate.getMinutes() / 60 : 0;

    return (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-neutral-900/80 backdrop-blur-md text-white px-6 py-3 rounded-2xl flex flex-col md:flex-row items-center gap-4 border border-white/10 shadow-xl z-50">
            <div className="text-sm font-mono min-w-[220px] text-center md:text-left">
                {hydrated ? <time dateTime={simDate.toISOString()}>{formatTime(simDate)}</time> : <span className="opacity-0">Loading...</span>}
            </div>

            <div className="flex items-center gap-2">
                <button
                    onClick={handleNow}
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-500 rounded text-xs font-bold uppercase tracking-wider"
                >
                    Now
                </button>

                <button
                    onClick={() => setIsPaused(!isPaused)}
                    className="px-3 py-1 bg-neutral-700 hover:bg-neutral-600 rounded text-xs font-bold uppercase tracking-wider min-w-[60px]"
                >
                    {isPaused ? "Play" : "Pause"}
                </button>
            </div>

            <div className="flex items-center gap-2">
                <span className="text-xs text-neutral-400 uppercase">Speed</span>
                {[1, 100, 10000, 100000].map((s) => (
                    <button
                        key={s}
                        onClick={() => setSpeed(s)}
                        className={`px-2 py-1 rounded text-xs transition-colors ${speed === s ? "bg-white text-black font-bold" : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
                            }`}
                    >
                        {s < 1000 ? s + "x" : (s / 1000) + "k"}
                    </button>
                ))}
            </div>

            <div className="flex items-center gap-2">
                <span className="text-xs text-neutral-400 uppercase">Scrub</span>
                <input
                    type="range"
                    min="0"
                    max="23.99"
                    step="0.01"
                    value={currentHour}
                    onChange={handleScrub}
                    className="w-32 accent-blue-500 h-1 bg-neutral-700 rounded-lg appearance-none cursor-pointer"
                />
            </div>
        </div>
    );
}
