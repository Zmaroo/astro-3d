export type Birthplace = {
    id: number;
    label: string;
    latitude: number;
    longitude: number;
    timeZone: string;
};

export const MAX_BIRTHPLACE_QUERY_LENGTH = 120;

export function normalizeBirthplaceQuery(value: string): string {
    return value.toLowerCase().normalize("NFKD")
        .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
