"use client";

import React, { createContext, useCallback, useContext, useState, useEffect, useRef } from "react";

interface TimeContextType {
    simDate: Date;
    setSimDate: (d: Date) => void;
    seekRevision: number;
    speed: number;
    setSpeed: (s: number) => void;
    isPaused: boolean;
    setIsPaused: (p: boolean) => void;
}

const TimeContext = createContext<TimeContextType | null>(null);

export function TimeProvider({ children }: { children: React.ReactNode }) {
    const [simDate, setSimDateState] = useState(() => new Date());
    const [seekRevision, setSeekRevision] = useState(0);
    const [speed, setSpeed] = useState(1); // 1 sec real = 1 sec sim
    const [isPaused, setIsPaused] = useState(false);
    const simTimeRef = useRef(simDate.getTime());

    // Custom setter to keep ref in sync when manually changed
    const setSimDate = useCallback((d: Date) => {
        setSimDateState(d);
        setSeekRevision((revision) => revision + 1);
        simTimeRef.current = d.getTime();
    }, []);

    useEffect(() => {
        let lastTime = Date.now();
        let lastStateUpdate = lastTime;

        const loop = () => {
            const now = Date.now();
            const elapsed = now - lastTime;
            lastTime = now;

            if (!isPaused && speed !== 0) {
                // Keep the simulated time precise between React updates.
                simTimeRef.current += elapsed * speed;
                if (now - lastStateUpdate > 33) {
                    setSimDateState(new Date(simTimeRef.current));
                    lastStateUpdate = now;
                }
            }

            frame = requestAnimationFrame(loop);
        };

        let frame = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(frame);
    }, [isPaused, speed]);

    return (
        <TimeContext.Provider value={{ simDate, setSimDate, seekRevision, speed, setSpeed, isPaused, setIsPaused }}>
            {children}
        </TimeContext.Provider>
    );
}

export function useTime() {
    const ctx = useContext(TimeContext);
    if (!ctx) throw new Error("useTime must be used within TimeProvider");
    return ctx;
}
