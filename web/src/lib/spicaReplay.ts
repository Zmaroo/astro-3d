export interface Contact {
    kind: string;
    seconds: number;
}

export interface ObservedContact extends Contact {
    id: string;
    lower95Seconds: number;
    upper95Seconds: number;
}

export interface PredictedContact extends Contact {
    observedId: string | null;
    residualSeconds: number | null;
}

export interface LimbModel {
    contacts: PredictedContact[];
    clearanceMeters: number[];
    rmsResidualSeconds: number | null;
}

export interface SpicaReplayData {
    epochUtc: string;
    durationSeconds: number;
    sampleStepSeconds: number;
    sites: {
        id: string;
        name: string;
        latitudeDeg: number;
        longitudeDeg: number;
        observedContacts: ObservedContact[];
        models: {
            sphere: LimbModel;
            terrain: LimbModel;
        };
    }[];
}

export function starIsVisible(contacts: readonly Contact[], seconds: number): boolean {
    return contacts.findLast((contact) => contact.seconds <= seconds)?.kind !== "D";
}

export function interpolatedClearance(clearance: readonly number[], step: number, seconds: number): number {
    const sample = Math.max(0, Math.min(seconds / step, clearance.length - 1));
    const before = Math.floor(sample);
    const after = Math.ceil(sample);
    return clearance[before] + (clearance[after] - clearance[before]) * (sample - before);
}

export function utcTime(epoch: string, seconds: number, showMilliseconds = false): string {
    return new Date(Date.parse(epoch) + Math.round(seconds * 1000)).toISOString().slice(11, showMilliseconds ? 23 : 19);
}
