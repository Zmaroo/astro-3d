import { selectedAsteroidNames } from "./asteroids";
import { selectedDerivedPoints } from "./derivedPoints";
import { selectedFixedStarNames } from "./fixedStars";
import {
    DEFAULT_NATAL_POSITION_SETTINGS, appendNatalPoints, appendNatalPositionSettings,
    isEclipticFrame, isHistoricalCalendar, isHistoricalDateTime,
    isHistoricalDeltaTModel, isHistoricalScale, isHouseSystem, isLunarNodeModel, isObserver, isPositionMode, isZodiacMode,
    parseHistoricalTimeWindow,
    type EclipticFrame, type HistoricalDeltaTModel, type HistoricalRecordedTime, type HistoricalTime, type HistoricalTimeWindow, type HouseSystem,
    type LunarNodeModel, type NatalPointSelection, type NatalPositionSettings, type ZodiacMode,
} from "./natalChart";

type ChartTime = { instant: string; timeZone: string } | {
    historical: HistoricalTime;
    deltaTModel: HistoricalDeltaTModel;
    historicalComparison?: HistoricalRecordedTime;
    historicalTimeWindow?: HistoricalTimeWindow;
};

export interface NatalChartInput extends NatalPointSelection, NatalPositionSettings {
    epoch: ChartTime;
    latitude: number;
    longitude: number;
    houseSystem: HouseSystem;
    zodiac: ZodiacMode;
    eclipticFrame: EclipticFrame;
    lunarNodes?: LunarNodeModel;
}

type NatalChartLink = { input: NatalChartInput; editHref: string } | { message: string; editHref: string };

const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

function isTimeZone(timeZone: string) {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        return !timeZone.startsWith("+") && !timeZone.startsWith("-");
    } catch {
        return false;
    }
}

function coordinate(value: string | null, limit: number) {
    if (!value?.trim()) return null;
    const number = Number(value);
    return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function localDateTime(instant: string, timeZone: string) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(instant));
    const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${value.year.padStart(4, "0")}-${value.month}-${value.day}T${value.hour}:${value.minute}:${value.second}`;
}

export function readNatalChartLink(params: URLSearchParams): NatalChartLink {
    const instant = params.get("instant");
    const timeZone = params.get("tz");
    const historical = params.get("historical");
    const calendar = params.get("calendar");
    const scale = params.get("scale");
    const compareHistorical = params.get("compareHistorical");
    const compareScale = params.get("compareScale");
    const earlierMinutes = params.get("earlierMinutes");
    const laterMinutes = params.get("laterMinutes");
    const deltaT = params.get("deltaT");
    const deltaTModel = deltaT ?? "de441-adjusted";
    const lat = params.get("lat");
    const lon = params.get("lon");
    const houseSystem = params.get("house");
    const zodiac = params.get("zodiac") ?? "tropical";
    const frame = params.get("frame");
    const eclipticFrame = frame ?? "standard";
    const position = params.get("position");
    const positionMode = position ?? DEFAULT_NATAL_POSITION_SETTINGS.positionMode;
    const observerParam = params.get("observer");
    const observer = observerParam ?? DEFAULT_NATAL_POSITION_SETTINGS.observer;
    const elevation = params.get("elevation");
    const elevationM = elevation === null ? DEFAULT_NATAL_POSITION_SETTINGS.elevationM : Number(elevation);
    const nodes = params.get("nodes");
    const selection = {
        asteroids: selectedAsteroidNames(params),
        fixedStars: selectedFixedStarNames(params),
        derivedPoints: selectedDerivedPoints(params),
    };
    const legacyDate = params.get("date");
    const editValues = {
        date: legacyDate, tz: timeZone, historical, calendar, scale, compareHistorical, compareScale, deltaT, lat, lon,
        earlierMinutes, laterMinutes, house: houseSystem, zodiac, frame, position, observer: observerParam, elevation, nodes,
    };

    function editHref(overrides: Record<string, null> = {}) {
        const query = new URLSearchParams();
        for (const [name, value] of Object.entries({ ...editValues, ...overrides })) {
            if (value !== null) query.set(name, value);
        }
        const values = appendNatalPoints(query, selection).toString();
        return values ? `/chart?${values}` : "/chart";
    }

    function invalid(message: string, overrides?: Record<string, null>) {
        return { message, editHref: editHref(overrides) };
    }

    let epoch: ChartTime;
    if (!isHistoricalDeltaTModel(deltaTModel) || (deltaT !== null && historical === null)) {
        return invalid("This link has an invalid ΔT setting. Choose an Earth rotation model under Historical date.", { deltaT: null });
    }
    if (historical !== null) {
        if (instant !== null || !isHistoricalDateTime(historical) || !isHistoricalCalendar(calendar) || !isHistoricalScale(scale)) {
            return invalid("This link needs one historical date and time, calendar, and time scale.");
        }
        let historicalComparison: HistoricalRecordedTime | undefined;
        if (compareHistorical !== null || compareScale !== null) {
            if (!isHistoricalDateTime(compareHistorical) || !isHistoricalScale(compareScale)) {
                return invalid("An alternate reading needs a historical date and time and a time convention.");
            }
            historicalComparison = { dateTime: compareHistorical, scale: compareScale };
        }
        const historicalTimeWindow = parseHistoricalTimeWindow(earlierMinutes, laterMinutes);
        if ((earlierMinutes !== null || laterMinutes !== null) && !historicalTimeWindow) {
            return invalid("The time window needs at least one positive limit. Each side can be up to 720 minutes.");
        }
        epoch = {
            historical: { dateTime: historical, calendar, scale },
            deltaTModel,
            ...(historicalComparison ? { historicalComparison } : {}),
            ...(historicalTimeWindow ? { historicalTimeWindow } : {}),
        };
    } else {
        if (!instant && legacyDate) {
            return invalid("This link needs a birthplace time zone. Open the birth details and choose the zone to calculate the chart.");
        }
        if (!instant || !UTC_INSTANT.test(instant) || !Number.isFinite(Date.parse(instant)) || !timeZone || !isTimeZone(timeZone)) {
            return invalid("This link needs a valid birth time and birthplace time zone.");
        }
        epoch = { instant, timeZone };
        editValues.date = localDateTime(instant, timeZone);
        if (compareHistorical !== null || compareScale !== null) {
            return invalid("Choose a historical date to compare recorded times.", { compareHistorical: null, compareScale: null });
        }
        if (earlierMinutes !== null || laterMinutes !== null) {
            return invalid("Choose a historical date to calculate a time window.", { earlierMinutes: null, laterMinutes: null });
        }
    }

    const latitude = coordinate(lat, 90);
    const longitude = coordinate(lon, 180);
    if (latitude === null || longitude === null || !isHouseSystem(houseSystem)) {
        return invalid("This link needs valid coordinates and a house system.");
    }
    if (!isZodiacMode(zodiac)) {
        return invalid("This link has an invalid zodiac. Choose Tropical, Lahiri, or Fagan–Bradley in the birth details.", { zodiac: null });
    }
    if (!isEclipticFrame(eclipticFrame) || (eclipticFrame === "vondrak" && !("historical" in epoch))) {
        return invalid("This link has an invalid ecliptic frame. Choose a frame under Historical date in the birth details.", { frame: null });
    }
    if (!isPositionMode(positionMode)) {
        return invalid("This link has an invalid position mode. Choose Apparent or Geometric.", { position: null });
    }
    if (!isObserver(observer)) {
        return invalid("This link has an invalid observer. Choose Geocentric or Topocentric.", { observer: null, elevation: null });
    }
    if (elevation?.trim() === "" || !Number.isFinite(elevationM) || (observer === "geocentric" && elevationM !== 0)) {
        return invalid("This link has an invalid elevation. Enter a height in meters for a topocentric observer.", { elevation: null });
    }
    if (nodes !== null && !isLunarNodeModel(nodes)) {
        return invalid("This link has an invalid lunar node setting. Choose Off, Mean, or True in the birth details.", { nodes: null });
    }
    return {
        input: {
            epoch, latitude, longitude, houseSystem, zodiac, eclipticFrame,
            positionMode, observer, elevationM, lunarNodes: nodes ?? undefined, ...selection,
        },
        editHref: editHref(),
    };
}

function chartQuery(input: NatalChartInput, epoch: ChartTime, houseSystem: HouseSystem) {
    const params = new URLSearchParams({
        lat: String(input.latitude), lon: String(input.longitude), house: houseSystem, zodiac: input.zodiac,
    });
    if ("historical" in epoch) {
        params.set("historical", epoch.historical.dateTime);
        params.set("calendar", epoch.historical.calendar);
        params.set("scale", epoch.historical.scale);
        if (epoch.historicalComparison) {
            params.set("compareHistorical", epoch.historicalComparison.dateTime);
            params.set("compareScale", epoch.historicalComparison.scale);
        }
        if (epoch.historicalTimeWindow) {
            params.set("earlierMinutes", String(epoch.historicalTimeWindow.earlierMinutes));
            params.set("laterMinutes", String(epoch.historicalTimeWindow.laterMinutes));
        }
        if (epoch.deltaTModel !== "de441-adjusted") params.set("deltaT", epoch.deltaTModel);
    } else {
        params.set("instant", epoch.instant);
        params.set("tz", epoch.timeZone);
    }
    if (input.lunarNodes) params.set("nodes", input.lunarNodes);
    if (input.eclipticFrame !== "standard") params.set("frame", input.eclipticFrame);
    appendNatalPositionSettings(params, input);
    return appendNatalPoints(params, input);
}

export function chartResultLink(input: NatalChartInput, epoch = input.epoch, houseSystem = input.houseSystem) {
    return `/chart/result?${chartQuery(input, epoch, houseSystem)}`;
}

export function houseComparisonLink(input: NatalChartInput) {
    return `/chart/compare?${chartQuery(input, input.epoch, input.houseSystem)}`;
}

export function natalChartRequest(input: NatalChartInput, houseSystem = input.houseSystem, {
    includeHistoricalTimeWindow = true,
} = {}) {
    const { epoch, latitude, longitude, zodiac, eclipticFrame, positionMode, observer, elevationM } = input;
    return {
        ...("historical" in epoch ? {
            historical: epoch.historical,
            deltaTModel: epoch.deltaTModel,
            ...(epoch.historicalComparison ? { historicalComparison: epoch.historicalComparison } : {}),
            ...(includeHistoricalTimeWindow && epoch.historicalTimeWindow ? { historicalTimeWindow: epoch.historicalTimeWindow } : {}),
        } : { instant: epoch.instant }),
        latitude, longitude, houseSystem, zodiac, positionMode, observer, elevationM,
        ...(eclipticFrame !== "standard" ? { eclipticFrame } : {}),
    };
}

export function formatBirthTime(instant: string, timeZone: string) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone, year: "numeric", month: "long", day: "numeric",
        hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "longOffset",
    }).format(new Date(instant));
}

export function formatHistoricalBirthTime({ dateTime, calendar }: HistoricalTime) {
    const [date, time] = dateTime.split("T");
    const year = Number(date.slice(0, -6));
    const monthIndex = Number(date.slice(-5, -3)) - 1;
    const day = Number(date.slice(-2));
    const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" })
        .format(Date.UTC(2000, monthIndex));
    const eraYear = year <= 0 ? `${1 - year} BCE` : `${year} CE`;
    const calendarLabel = calendar === "gregorian" ? "proleptic Gregorian" : "Julian";
    return `${month} ${day}, ${eraYear} at ${time} (${calendarLabel})`;
}
