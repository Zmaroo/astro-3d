"""Serve Astro-3D natal charts from the pinned local Chart Ephemeris engine."""

import json
import logging
import os
import re
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from functools import cache
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from math import ceil
from pathlib import Path
from sys import float_info
from threading import Lock
from typing import TYPE_CHECKING, Literal, TypedDict, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

import chart_ephemeris
from chart_ephemeris import (
    ChartResult,
    Ephemeris,
    KernelCoverageError,
    KochUnavailable,
    PlacidusUnavailable,
    QuadrantHousesUnavailable,
)
from chart_ephemeris.ayanamsa import Ayanamsa, Zodiac
from chart_ephemeris.engine import HouseSystem, Observer, PositionMode
from chart_ephemeris.fixed_stars import load_fixed_star_catalog
from chart_ephemeris.timescale import (
    DeltaTModel,
    JulianDateScale,
    time_from_julian_date,
    time_from_ut1,
)
from ephemeris_service.halley import HalleyKernel, open_halley_kernel
from numpy import array
from skyfield.api import load
from skyfield.constants import DAY_S
from skyfield.errors import EphemerisRangeError
from skyfield.framelib import ecliptic_frame
from skyfield.functions import mxv
from skyfield.timelib import Time, julian_day

if TYPE_CHECKING:
    from chart_ephemeris import DerivedPoint, EclipticFrame

ENGINE_VERSION = "0.29.1"
DE440_SHA256 = "a4ce9bf9b3282becc9f4b2ac3cebe03a2ae7599981aabd7265fd8482fff7c4b5"
DE440_HANDOFF_TT = julian_day(1550, 1, 1) - 0.5
DE441_PROFILE = "de441-historical"
DE441_EXTENDED_PROFILE = "de441-2000-bce"
HISTORICAL_DELTA_T_MODEL: DeltaTModel = "de441-adjusted"
HISTORICAL_SCALES = ("tt", "ut1", "local-mean", "local-apparent")
LOCAL_SOLAR_SCALES = ("local-mean", "local-apparent")
HISTORICAL_TIME_WINDOW_MAX_MINUTES = 720
HISTORICAL_TIME_WINDOW_MAX_INTERVALS = 21
ASTEROID_KERNEL_SHA256 = {
    "Ceres": "8edbc547ae09013a3a40768bd4006a4113ceae120255186a236160fff91bf404",
    "Pallas": "0d7341631f89401992c7baa0f3e531f073cd0a823a2d50cc5865b98f8de8b993",
    "Juno": "c12fbc3b1b52bfc9a915f03d0c6f437b9507d79d91eb2d5e55083bff264ba589",
    "Vesta": "8d8b09d12f11a4b3d12a934cae9803f10c98a44bef16a9c5bbb02e7398d7b926",
}
NATAL_SMALL_BODY_KERNEL_SHA256 = {
    **ASTEROID_KERNEL_SHA256,
    "Chiron": "2442d473e24d25b423141174db6d9af9a28a0d48ff7d1a4efc6320bea5efbe13",
}
NATAL_FIXED_STARS = (
    "Regulus", "Aldebaran", "Antares", "Spica", "Sirius", "Fomalhaut", "Polaris", "Arcturus",
)
HOUSE_SYSTEMS = (
    "placidus",
    "equal",
    "equal-mc",
    "vehlow",
    "whole-sign",
    "porphyry",
    "sripati",
    "alcabitius",
    "koch",
    "regiomontanus",
    "campanus",
)
ZODIAC_MODES = ("tropical", "lahiri", "fagan-bradley")
SCENE_BODIES = (
    "Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune",
)
UTC_TIMESCALE = load.timescale(builtin=True)
MODERN_UTC_START = datetime(1972, 1, 1, tzinfo=UTC)
LOCAL_TIME = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:\.[0-9]{1,6})?)?"
)
UTC_TIME = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?Z"
)
HISTORICAL_TIME = re.compile(
    r"([+-]?[0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})"
    r"(?::([0-9]{2})(?:\.([0-9]{1,6}))?)?"
)
MAX_BODY_BYTES = 4096
LOGGER = logging.getLogger(__name__)


class RequestError(Exception):
    """A short client-facing problem with a stable machine-readable code."""

    def __init__(self, status: HTTPStatus, code: str, message: str, **details: object):
        super().__init__(message)
        self.status = status
        self.body = {"code": code, "message": message, **details}


HistoricalScale = Literal["tt", "ut1", "local-mean", "local-apparent"]


class HistoricalEpoch(TypedDict):
    dateTime: str
    calendar: Literal["gregorian", "julian"]
    scale: HistoricalScale
    julianDate: int
    fraction: float


def _invalid(code: str, message: str) -> RequestError:
    return RequestError(HTTPStatus.UNPROCESSABLE_ENTITY, code, message)


@cache
def _zone_names() -> frozenset[str]:
    # Excludes machine-local and special-purpose leap-second zones.
    return frozenset(available_timezones())


def _utc_string(instant: datetime) -> str:
    return instant.isoformat().replace("+00:00", "Z")


def _utc_offset(offset: timedelta) -> str:
    total_seconds = int(offset.total_seconds())
    hours, rest = divmod(abs(total_seconds), 3600)
    minutes, seconds = divmod(rest, 60)
    sign = "-" if total_seconds < 0 else "+"
    return f"{sign}{hours:02d}:{minutes:02d}" + (f":{seconds:02d}" if seconds else "")


def resolve_time(payload: dict[str, object]) -> dict[str, str]:
    raw_time = payload.get("localTime")
    zone_name = payload.get("timeZone")
    occurrence = payload.get("occurrence")

    if not isinstance(raw_time, str) or not LOCAL_TIME.fullmatch(raw_time):
        raise _invalid("invalid_local_time", "Enter a birth date and local time.")
    try:
        local = datetime.fromisoformat(raw_time)
    except ValueError as exc:
        raise _invalid(
            "invalid_local_time", "Enter a valid birth date and local time."
        ) from exc
    if not isinstance(zone_name, str) or zone_name not in _zone_names():
        raise _invalid(
            "invalid_time_zone", "Choose an IANA time zone for the birthplace."
        )
    try:
        zone = ZoneInfo(zone_name)
    except ZoneInfoNotFoundError as exc:
        raise _invalid(
            "invalid_time_zone", "Choose an IANA time zone for the birthplace."
        ) from exc
    if occurrence is not None and occurrence not in ("earlier", "later"):
        raise _invalid("invalid_occurrence", "Choose the earlier or later occurrence.")

    local_as_utc = local.replace(tzinfo=UTC)
    instants = {}
    for fold in (0, 1):
        candidate = local.replace(tzinfo=zone, fold=fold)
        try:
            instant = candidate.astimezone(UTC)
            round_trip = instant.astimezone(zone)
        except OverflowError as exc:
            raise _invalid(
                "invalid_local_time", "This birth time is outside the calendar range."
            ) from exc
        if round_trip.replace(tzinfo=None) == local:
            instants[instant] = local_as_utc - instant

    if not instants:
        raise _invalid(
            "nonexistent_time",
            "This local time was skipped at the birthplace. Choose an existing local time.",
        )

    ordered = sorted(instants)
    if len(ordered) == 1:
        return {"instant": _utc_string(ordered[0])}
    if occurrence is not None:
        return {
            "instant": _utc_string(
                ordered[0] if occurrence == "earlier" else ordered[1]
            )
        }

    raise RequestError(
        HTTPStatus.CONFLICT,
        "ambiguous_time",
        "This local time occurred twice at the birthplace. Choose which occurrence to use.",
        choices=[
            {
                "occurrence": label,
                "instant": _utc_string(instant),
                "offset": _utc_offset(instants[instant]),
            }
            for label, instant in zip(("earlier", "later"), ordered, strict=True)
        ],
    )


def _coordinate(value: object, name: str, limit: int) -> float:
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not -limit <= value <= limit
    ):
        raise _invalid(
            f"invalid_{name.lower()}",
            f"{name} must be between {-limit} and {limit} degrees.",
        )
    return float(value)


def _elevation(value: object, observer: Observer) -> float:
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not -float_info.max <= value <= float_info.max
    ):
        raise _invalid("invalid_elevation", "Enter a finite elevation in meters.")
    if value != 0 and observer == "geocentric":
        raise _invalid("invalid_elevation", "A nonzero elevation requires a topocentric observer.")
    return float(value)


def _requested_asteroids(payload: dict[str, object]) -> tuple[str, ...]:
    if "asteroids" not in payload:
        return ()
    names = payload["asteroids"]
    if (
        not isinstance(names, list)
        or len(names) > len(NATAL_SMALL_BODY_KERNEL_SHA256)
        or any(
            not isinstance(name, str) or name not in NATAL_SMALL_BODY_KERNEL_SHA256
            for name in names
        )
        or len(set(names)) != len(names)
    ):
        raise _invalid(
            "invalid_asteroids",
            "Choose any of Ceres, Pallas, Juno, Vesta, and Chiron once each.",
        )
    return tuple(names)


def _requested_fixed_stars(payload: dict[str, object]) -> tuple[str, ...]:
    names = payload.get("fixedStars", [])
    if (
        not isinstance(names, list)
        or len(names) > len(NATAL_FIXED_STARS)
        or any(not isinstance(name, str) or name not in NATAL_FIXED_STARS for name in names)
        or len(set(names)) != len(names)
    ):
        raise _invalid("invalid_fixed_stars", "Choose supported fixed stars once each.")
    return tuple(names)


def _requested_derived_points(payload: dict[str, object]) -> tuple["DerivedPoint", ...]:
    # Let main() report the required upgrade before importing the v0.26 API.
    from chart_ephemeris.derived_points import DERIVED_POINTS

    names = payload.get("derivedPoints", [])
    if (
        not isinstance(names, list)
        or len(names) > len(DERIVED_POINTS)
        or any(not isinstance(name, str) or name not in DERIVED_POINTS for name in names)
        or len(set(names)) != len(names)
    ):
        raise _invalid(
            "invalid_derived_points",
            "Choose available calculated points once each.",
        )
    return tuple(cast("DerivedPoint", name) for name in names)


def _resolved_instant(raw_instant: object) -> datetime:
    if not isinstance(raw_instant, str) or not UTC_TIME.fullmatch(raw_instant):
        raise _invalid("invalid_instant", "A resolved UTC birth instant is required.")
    try:
        return datetime.fromisoformat(raw_instant)
    except ValueError as exc:
        raise _invalid(
            "invalid_instant", "A valid resolved UTC birth instant is required."
        ) from exc


def _historical_epoch(value: object) -> HistoricalEpoch:
    if not isinstance(value, dict):
        raise _invalid("invalid_historical_time", "Enter a historical date and time.")
    date_time = value.get("dateTime")
    calendar = value.get("calendar")
    scale = value.get("scale")
    match = HISTORICAL_TIME.fullmatch(date_time) if isinstance(date_time, str) else None
    if match is None:
        raise _invalid(
            "invalid_historical_time", "Enter a date and time such as 1500-06-15T12:00."
        )
    if calendar not in ("gregorian", "julian") or scale not in HISTORICAL_SCALES:
        raise _invalid(
            "invalid_historical_time",
            "Choose Gregorian or Julian and TT, UT1, local mean, or local apparent solar time.",
        )
    year, month, day, hour, minute = map(int, match.groups()[:5])
    second = int(match[6] or "0")
    microsecond = int((match[7] or "").ljust(6, "0"))
    if not (1 <= month <= 12 and hour < 24 and minute < 60 and second < 60):
        raise _invalid(
            "invalid_historical_time", "Enter a valid historical date and time."
        )

    # An infinite cutover makes Skyfield use Julian rules for the entire calendar.
    cutover = float("inf") if calendar == "julian" else None
    start = julian_day(year, month, 1, julian_before=cutover)
    following = julian_day(year, month + 1, 1, julian_before=cutover)
    if not 1 <= day <= following - start:
        raise _invalid(
            "invalid_historical_time", "Enter a valid date in the selected calendar."
        )

    whole = int(start) + day - 2
    seconds = hour * 3600 + minute * 60 + second + microsecond / 1_000_000
    fraction = 0.5 + seconds / DAY_S
    if fraction >= 1:
        whole += 1
        fraction -= 1
    return HistoricalEpoch(
        dateTime=date_time,
        calendar=calendar,
        scale=cast(HistoricalScale, scale),
        julianDate=whole,
        fraction=fraction,
    )


def _historical_comparison(
    value: object, primary: HistoricalEpoch | None
) -> HistoricalEpoch:
    if primary is None:
        raise _invalid(
            "invalid_historical_comparison",
            "Choose Historical date to compare another recorded time.",
        )
    message = "Enter a valid comparison date and time in the same calendar and choose its time convention."
    if not isinstance(value, dict) or set(value) != {"dateTime", "scale"}:
        raise _invalid("invalid_historical_comparison", message)
    try:
        return _historical_epoch({**value, "calendar": primary["calendar"]})
    except RequestError as exc:
        raise _invalid("invalid_historical_comparison", message) from exc


def _historical_time_window(
    value: object, primary: HistoricalEpoch | None
) -> tuple[float, float]:
    code = "invalid_historical_time_window"
    if primary is None:
        raise _invalid(code, "Choose Historical date to compare a time window.")
    message = "Enter 0 to 720 minutes for each side of the time window, with at least one side greater than zero."
    if not isinstance(value, dict) or set(value) != {"earlierMinutes", "laterMinutes"}:
        raise _invalid(code, message)
    earlier = value["earlierMinutes"]
    later = value["laterMinutes"]
    for minutes in (earlier, later):
        if (
            isinstance(minutes, bool)
            or not isinstance(minutes, (int, float))
            or not 0 <= minutes <= HISTORICAL_TIME_WINDOW_MAX_MINUTES
        ):
            raise _invalid(code, message)
    if earlier == later == 0:
        raise _invalid(code, message)
    return float(earlier), float(later)


def _historical_time_window_refinement(
    value: object, time_window: tuple[float, float] | None
) -> tuple[float, float]:
    code = "invalid_historical_time_window_refinement"
    if time_window is None:
        raise _invalid(code, "Choose a historical time window to refine part of it.")
    message = "Choose a start and end offset in seconds within the historical time window, with the start before the end."
    if not isinstance(value, dict) or set(value) != {"startOffsetSeconds", "endOffsetSeconds"}:
        raise _invalid(code, message)
    start = value["startOffsetSeconds"]
    end = value["endOffsetSeconds"]
    earlier, later = time_window
    if any(isinstance(offset, bool) or not isinstance(offset, (int, float)) for offset in (start, end)):
        raise _invalid(code, message)
    if not -earlier * 60 <= start < end <= later * 60:
        raise _invalid(code, message)
    return float(start), float(end)


def _historical_time_window_offsets(
    earlier_minutes: float, later_minutes: float,
    refinement: tuple[float, float] | None = None,
) -> tuple[list[float], float]:
    limit = HISTORICAL_TIME_WINDOW_MAX_INTERVALS
    if refinement is not None:
        start, end = refinement
        # Subdivide only the selected interval. Keep its exact endpoints.
        intervals = min(limit, ceil(end - start))
        spacing = (end - start) / intervals
        return [start, *(start + i * spacing for i in range(1, intervals)), end], spacing

    earlier_count = ceil(earlier_minutes)
    later_count = ceil(later_minutes)
    # Reserve zero as a sample. For long windows, share the remaining sample
    # slots in proportion to each side's duration, reserving its endpoint.
    if earlier_count + later_count > limit:
        if earlier_count and later_count:
            proportional = round(limit * earlier_minutes / (earlier_minutes + later_minutes))
            earlier_count = min(limit - 1, max(1, proportional))
        else:
            earlier_count = limit if earlier_count else 0
        later_count = limit - earlier_count

    earlier_seconds = earlier_minutes * 60
    later_seconds = later_minutes * 60
    offsets = [
        *(-earlier_seconds * (i / earlier_count) for i in range(earlier_count, 0, -1)),
        0.0,
        *(later_seconds * (i / later_count) for i in range(1, later_count + 1)),
    ]
    spacing = max(
        earlier_seconds / earlier_count if earlier_count else 0.0,
        later_seconds / later_count if later_count else 0.0,
    )
    return offsets, spacing


def _uses_historical_kernel(epoch: Time) -> bool:
    # Compare TT in two parts to preserve the exact handoff.
    return (epoch.whole - DE440_HANDOFF_TT) + epoch.tt_fraction < 0


def _engine_at_epoch(
    engine: Ephemeris, historical_engine: Ephemeris | None, epoch: Time
) -> Ephemeris:
    if not _uses_historical_kernel(epoch):
        return engine
    if historical_engine is None:
        raise _invalid(
            "historical_kernel_unavailable",
            "This chart requires the historical JPL DE441 kernel.",
        )
    return historical_engine


def _date_out_of_range(exc: RuntimeError, engine: Ephemeris) -> RequestError:
    if not isinstance(exc, KernelCoverageError) and not isinstance(
        exc.__cause__, EphemerisRangeError
    ):
        raise exc
    kernel_name = "DE441" if engine.kernel_profile is not None else "DE440"
    return _invalid(
        "date_out_of_range",
        f"This birth date is outside the supported JPL {kernel_name} ephemeris range.",
    )


def _equation_of_time_days(
    epoch: Time, engine: Ephemeris, delta_t_model: DeltaTModel
) -> float:
    """Apparent solar time minus mean solar time, using the geocentric Sun."""
    try:
        chart = engine.calculate_julian_date(
            float(epoch.whole),
            0.0,
            0.0,
            scale="tt",
            fraction=float(epoch.tt_fraction),
            delta_t_model=delta_t_model,
            house_system="equal",
            include_positions=True,
            asteroid_names=(),
        )
    except RuntimeError as exc:
        raise _date_out_of_range(exc, engine) from exc
    sun_ra = chart.planet_positions["Sun"].right_ascension_degrees
    apparent_hour_angle = float(epoch.gast) * 15 - sun_ra
    mean_hour_angle = (float(epoch.whole) % 1 + float(epoch.ut1_fraction)) * 360
    return ((apparent_hour_angle - mean_hour_angle + 180) % 360 - 180) / 360


def _solar_sample(
    epoch: Time,
    engine: Ephemeris,
    historical_engine: Ephemeris | None,
    delta_t_model: DeltaTModel,
) -> tuple[Time, Ephemeris]:
    # A trial mean time can fall outside coverage before its apparent-time
    # correction. Sample inside the nearest lower bound only for the solver.
    # Routing and chart coverage still use the converged, unclamped epoch.
    if historical_engine is None and _uses_historical_kernel(epoch):
        start = DE440_HANDOFF_TT
        solar_engine = engine
    else:
        solar_engine = _engine_at_epoch(engine, historical_engine, epoch)
        profile = solar_engine.kernel_profile
        if profile is None:
            return epoch, solar_engine
        start = profile.supported_coverage_jd_tdb[0]
        if float(epoch.tdb_fraction) >= start - float(epoch.whole):
            return epoch, solar_engine
    inside = time_from_julian_date(
        start, 60 / DAY_S, scale="tt", delta_t_model=delta_t_model
    )
    return inside, solar_engine


def _historical_chart_time(
    historical: HistoricalEpoch,
    convention: HistoricalScale,
    delta_t_model: DeltaTModel,
    longitude: float,
    engine: Ephemeris,
    historical_engine: Ephemeris | None,
) -> tuple[Time, JulianDateScale]:
    jd, fraction = historical["julianDate"], historical["fraction"]
    if convention in ("tt", "ut1"):
        scale = cast(JulianDateScale, convention)
        return time_from_julian_date(
            jd, fraction, scale=scale, delta_t_model=delta_t_model
        ), scale

    # An easterly local clock is ahead of Greenwich. Keep the offset
    # in the fractional part so crossing midnight preserves precision.
    mean_fraction = fraction - longitude / 360
    fraction = mean_fraction
    for _ in range(8):
        epoch = time_from_julian_date(
            jd, fraction, scale="ut1", delta_t_model=delta_t_model
        )
        if convention == "local-mean":
            return epoch, "ut1"
        sample, solar_engine = _solar_sample(
            epoch, engine, historical_engine, delta_t_model
        )
        updated = mean_fraction - _equation_of_time_days(
            sample, solar_engine, delta_t_model
        )
        if abs(updated - fraction) * DAY_S <= 1e-6:
            return epoch, "ut1"
        fraction = updated
    raise _invalid(
        "invalid_historical_time",
        "The local apparent solar time could not be resolved.",
    )


def _chart_snapshot(
    chart: ChartResult,
    lunar_nodes: Literal["mean", "true"] | None,
    requested_asteroids: tuple[str, ...],
    requested_stars: tuple[str, ...],
    include_speeds: bool,
) -> dict[str, object]:
    result: dict[str, object] = {
        "longitudes": chart.planet_longitudes,
        "houseCusps": chart.house_cusps,
        "ascendant": chart.ascendant,
        "midheaven": chart.midheaven,
    }
    if include_speeds:
        result["planetLongitudeSpeeds"] = chart.planet_longitude_speeds
    if lunar_nodes is not None:
        pair = chart.lunar_node_longitudes[lunar_nodes]
        result["lunarNodes"] = {
            "model": lunar_nodes,
            "north": pair["north"],
            "south": pair["south"],
        }
    if requested_asteroids:
        result["asteroids"] = {
            name: {
                "longitude": longitude,
                "speed": chart.asteroid_longitude_speeds[name],
            }
            for name, longitude in chart.asteroid_longitudes.items()
        }
        result["unavailableAsteroids"] = [
            name
            for name in requested_asteroids
            if name not in chart.asteroid_longitudes
        ]
    if requested_stars:
        result["fixedStarLongitudes"] = chart.fixed_star_longitudes
        result["unavailableFixedStars"] = [
            name for name in requested_stars if name not in chart.fixed_star_longitudes
        ]
    if chart.derived_point_longitudes:
        result["derivedPointLongitudes"] = chart.derived_point_longitudes
    if chart.part_of_fortune_sect is not None:
        result["partOfFortuneSect"] = chart.part_of_fortune_sect
    return result


def calculate_chart(
    payload: dict[str, object],
    engine: Ephemeris,
    historical_engine: Ephemeris | None = None,
    *,
    available_fixed_stars: frozenset[str] = frozenset(),
) -> dict[str, object]:
    delta_t_model: DeltaTModel = HISTORICAL_DELTA_T_MODEL
    scale: JulianDateScale
    birth: dict[str, object]
    historical: HistoricalEpoch | None = None
    if "historical" in payload:
        if "instant" in payload:
            raise _invalid(
                "invalid_historical_time",
                "Choose either a historical date or a resolved birth time.",
            )
        historical = _historical_epoch(payload["historical"])
        raw_model = payload.get("deltaTModel", HISTORICAL_DELTA_T_MODEL)
        if raw_model not in (HISTORICAL_DELTA_T_MODEL, "ancient-compatibility"):
            raise _invalid(
                "invalid_delta_t_model",
                "Choose the DE441-adjusted or ancient compatibility ΔT model.",
            )
        delta_t_model = cast(DeltaTModel, raw_model)
        time_policy = f"historical-{historical['scale']}"
        birth = {"historical": historical}
    else:
        if "deltaTModel" in payload:
            raise _invalid(
                "invalid_delta_t_model",
                "Choose a historical date to select a ΔT model.",
            )
        instant = _resolved_instant(payload.get("instant"))
        birth = {"instant": _utc_string(instant)}
        if instant >= MODERN_UTC_START:
            utc_epoch = UTC_TIMESCALE.from_datetime(instant)
            jd, fraction = float(utc_epoch.whole), float(utc_epoch.tt_fraction)
            scale = "tt"
            delta_t_model = "default"
            time_policy = "utc-to-tt"
        else:
            # Before the leap-second scale, preserve the civil-time approximation to UT1.
            midnight = instant.replace(hour=0, minute=0, second=0, microsecond=0)
            jd = julian_day(instant.year, instant.month, instant.day) - 1
            fraction = 0.5 + (instant - midnight).total_seconds() / DAY_S
            scale = "ut1"
            time_policy = "civil-time-as-ut1"
    recorded_comparison = (
        _historical_comparison(payload["historicalComparison"], historical)
        if "historicalComparison" in payload
        else None
    )
    time_window = (
        _historical_time_window(payload["historicalTimeWindow"], historical)
        if "historicalTimeWindow" in payload
        else None
    )
    time_window_refinement = (
        _historical_time_window_refinement(payload["historicalTimeWindowRefinement"], time_window)
        if "historicalTimeWindowRefinement" in payload
        else None
    )
    latitude = _coordinate(payload.get("latitude"), "Latitude", 90)
    longitude = _coordinate(payload.get("longitude"), "Longitude", 180)
    raw_system = payload.get("houseSystem")
    if raw_system not in HOUSE_SYSTEMS:
        raise _invalid("invalid_house_system", "Select a supported house system.")
    house_system = cast(HouseSystem, raw_system)
    zodiac_mode = payload.get("zodiac", "tropical")
    if zodiac_mode not in ZODIAC_MODES:
        raise _invalid("invalid_zodiac", "Choose Tropical, Lahiri, or Fagan–Bradley.")
    zodiac: Zodiac = "tropical" if zodiac_mode == "tropical" else "sidereal"
    ayanamsa = None if zodiac == "tropical" else cast(Ayanamsa, zodiac_mode)

    raw_position_mode = payload.get("positionMode", "apparent")
    if raw_position_mode not in ("apparent", "geometric"):
        raise _invalid("invalid_position_mode", "Choose Apparent or Geometric positions.")
    position_mode = cast(PositionMode, raw_position_mode)
    raw_observer = payload.get("observer", "geocentric")
    if raw_observer not in ("geocentric", "topocentric"):
        raise _invalid("invalid_observer", "Choose a Geocentric or Topocentric observer.")
    observer = cast(Observer, raw_observer)
    elevation_m = _elevation(payload.get("elevationM", 0.0), observer)

    raw_frame = payload.get("eclipticFrame", "standard")
    if raw_frame not in ("standard", "vondrak"):
        raise _invalid(
            "invalid_ecliptic_frame", "Choose the Standard or Vondrák ecliptic frame."
        )
    ecliptic_frame = cast("EclipticFrame", raw_frame)
    raw_nodes = payload.get("lunarNodes")
    if "lunarNodes" in payload and raw_nodes not in ("mean", "true"):
        raise _invalid("invalid_lunar_nodes", "Choose mean or true lunar nodes.")
    lunar_nodes = cast(Literal["mean", "true"] | None, raw_nodes)
    requested_asteroids = _requested_asteroids(payload)
    requested_stars = _requested_fixed_stars(payload)
    derived_points = _requested_derived_points(payload)
    fixed_stars = tuple(name for name in requested_stars if name in available_fixed_stars)
    include_speeds = payload.get("includeSpeeds", False)
    if not isinstance(include_speeds, bool):
        raise _invalid("invalid_include_speeds", "Include speeds must be a boolean.")
    if historical is None:
        epoch = time_from_julian_date(
            jd, fraction, scale=scale, delta_t_model=delta_t_model
        )
    else:
        epoch, scale = _historical_chart_time(
            historical,
            historical["scale"],
            delta_t_model,
            longitude,
            engine,
            historical_engine,
        )
    selected_engine = _engine_at_epoch(engine, historical_engine, epoch)
    kernel_profile = selected_engine.kernel_profile
    kernel_name = "DE441" if kernel_profile is not None else "DE440"
    kernel = {"name": kernel_name, "sha256": selected_engine.kernel_sha256}
    if kernel_profile is not None:
        kernel["profile"] = kernel_profile.name

    def chart_at(
        active_engine: Ephemeris,
        time: Time,
        fixed_scale: JulianDateScale,
        model: DeltaTModel,
    ) -> ChartResult:
        configured_asteroids = active_engine.asteroid_kernel_paths
        asteroid_names = tuple(
            name for name in requested_asteroids if name in configured_asteroids
        )
        try:
            return active_engine.calculate_julian_date(
                float(time.whole),
                latitude,
                longitude,
                scale=fixed_scale,
                fraction=float(
                    time.tt_fraction if fixed_scale == "tt" else time.ut1_fraction
                ),
                delta_t_model=model,
                position_mode=position_mode,
                observer=observer,
                elevation_m=elevation_m,
                ecliptic_frame=ecliptic_frame,
                house_system=house_system,
                zodiac=zodiac,
                ayanamsa=ayanamsa,
                lunar_nodes=lunar_nodes,
                asteroid_names=asteroid_names,
                fixed_stars=fixed_stars,
                derived_points=derived_points,
                include_speeds=include_speeds or bool(asteroid_names),
                skip_unavailable_asteroids=True,
            )
        except (
            KochUnavailable,
            PlacidusUnavailable,
            QuadrantHousesUnavailable,
            ValueError,
        ) as exc:
            # Validated input can still reach singular house geometry.
            raise _invalid(
                "house_unavailable",
                "The selected house system is unavailable for this birth time and location. Choose another house system.",
            ) from exc
        except RuntimeError as exc:
            raise _date_out_of_range(exc, active_engine) from exc

    chart = chart_at(selected_engine, epoch, scale, delta_t_model)
    primary_snapshot = _chart_snapshot(
        chart, lunar_nodes, requested_asteroids, requested_stars, include_speeds
    )

    result: dict[str, object] = {
        **birth,
        "houseSystem": house_system,
        "zodiac": zodiac_mode,
        "positionMode": position_mode,
        "observer": observer,
        "elevationM": elevation_m,
        "eclipticFrame": chart.ecliptic_frame,
        **primary_snapshot,
        "moonFraction": chart.moon_fraction,
        "engineVersion": chart_ephemeris.__version__,
        "kernel": kernel,
        "deltaTModel": chart.delta_t_model,
        "deltaTSeconds": chart.delta_t_seconds,
        "timePolicy": time_policy,
    }
    if chart.fixed_star_longitudes:
        result["fixedStarCatalogSha256"] = selected_engine.fixed_star_catalog_sha256
    if historical is not None:

        def alternative(
            recorded: HistoricalEpoch,
            convention: HistoricalScale,
            model: DeltaTModel,
            *,
            include_equivalent: bool = False,
        ) -> dict[str, object] | None:
            scenario = {"scale": convention, "deltaTModel": model}
            try:
                candidate, fixed = _historical_chart_time(
                    recorded, convention, model, longitude, engine, historical_engine
                )
                whole_offset = float(candidate.whole - epoch.whole)
                ut1_offset = (
                    whole_offset + float(candidate.ut1_fraction - epoch.ut1_fraction)
                ) * DAY_S
                tt_offset = (
                    whole_offset + float(candidate.tt_fraction - epoch.tt_fraction)
                ) * DAY_S
                if not include_equivalent and max(abs(ut1_offset), abs(tt_offset)) <= 1e-6:
                    return None
                selected = _engine_at_epoch(engine, historical_engine, candidate)
                comparison = chart_at(selected, candidate, fixed, model)
            except RequestError as error:
                return {**scenario, "status": "unavailable", **error.body}
            return {
                **scenario,
                "status": "calculated",
                "deltaTSeconds": comparison.delta_t_seconds,
                "ut1OffsetSeconds": ut1_offset,
                **_chart_snapshot(
                    comparison, lunar_nodes, requested_asteroids, requested_stars, include_speeds
                ),
            }

        convention = historical["scale"]
        other_model: DeltaTModel = (
            "ancient-compatibility"
            if delta_t_model == HISTORICAL_DELTA_T_MODEL
            else HISTORICAL_DELTA_T_MODEL
        )
        other_clock = time_from_julian_date(
            float(epoch.whole),
            float(epoch.tt_fraction),
            scale="tt",
            delta_t_model=other_model,
        )
        model_variant = (
            alternative(historical, convention, other_model)
            if abs(float(other_clock.delta_t) - chart.delta_t_seconds) > 1e-6
            else None
        )
        other_convention: HistoricalScale = (
            "local-apparent" if convention == "local-mean" else "local-mean"
        )
        convention_variant = (
            alternative(historical, other_convention, delta_t_model)
            if convention in LOCAL_SOLAR_SCALES
            else None
        )
        combined_variant = (
            alternative(historical, other_convention, other_model)
            if model_variant and convention_variant
            else None
        )
        sensitivity: dict[str, object] = {
            "alternatives": [
                scenario
                for scenario in (convention_variant, model_variant, combined_variant)
                if scenario is not None
            ]
        }
        if recorded_comparison is not None:
            recorded_variant = alternative(
                recorded_comparison,
                recorded_comparison["scale"],
                delta_t_model,
                include_equivalent=True,
            )
            if recorded_variant is not None:
                sensitivity["recordedTime"] = {
                    **recorded_variant, "dateTime": recorded_comparison["dateTime"],
                }
        if time_window is not None:
            earlier, later = time_window
            offsets, spacing = _historical_time_window_offsets(
                earlier, later, refinement=time_window_refinement
            )
            samples = []
            for offset in offsets:
                if offset == 0:
                    sample = {
                        "scale": convention,
                        "deltaTModel": delta_t_model,
                        "status": "calculated",
                        "deltaTSeconds": chart.delta_t_seconds,
                        "ut1OffsetSeconds": 0.0,
                        **primary_snapshot,
                    }
                else:
                    # Shift the recorded clock before converting it to TT or
                    # UT1, so each apparent solar sample has its own equation of time.
                    days, fraction = divmod(historical["fraction"] + offset / DAY_S, 1.0)
                    shifted: HistoricalEpoch = {
                        **historical,
                        "julianDate": historical["julianDate"] + int(days),
                        "fraction": fraction,
                    }
                    comparison = alternative(
                        shifted, convention, delta_t_model, include_equivalent=True
                    )
                    assert comparison is not None  # Time windows keep equivalent instants.
                    sample = comparison
                samples.append({"offsetSeconds": offset, **sample})
            sensitivity["timeWindow"] = {
                "earlierMinutes": earlier,
                "laterMinutes": later,
                "maxSampleSpacingSeconds": spacing,
                "samples": samples,
            }
        result["timingSensitivity"] = sensitivity
    return result


def _batch_integer(
    payload: dict[str, object],
    key: str,
    minimum: int,
    maximum: int,
    *,
    error_code: str = "invalid_asteroid_batch",
) -> int:
    value = payload.get(key)
    if (
        isinstance(value, bool)
        or not isinstance(value, int)
        or not minimum <= value <= maximum
    ):
        raise _invalid(
            error_code, f"{key} must be an integer from {minimum} to {maximum}."
        )
    return value


def _scene_tt_parts(instant: datetime) -> tuple[float, float]:
    epoch = (
        UTC_TIMESCALE.from_datetime(instant)
        if instant >= MODERN_UTC_START
        else time_from_ut1(instant)
    )
    return float(epoch.whole), float(epoch.tt_fraction)


def calculate_asteroid_positions(
    payload: dict[str, object], engine: Ephemeris
) -> dict[str, object]:
    raw_start = payload.get("start")
    if not isinstance(raw_start, str) or not UTC_TIME.fullmatch(raw_start):
        raise _invalid("invalid_asteroid_batch", "A UTC start instant is required.")
    step_hours = _batch_integer(payload, "stepHours", 1, 24)
    count = _batch_integer(payload, "count", 2, 64)
    try:
        start = datetime.fromisoformat(raw_start)
        instants = [
            start + timedelta(hours=index * step_hours) for index in range(count)
        ]
    except (ValueError, OverflowError) as exc:
        raise _invalid(
            "invalid_asteroid_batch", "The requested instants must be valid UTC dates."
        ) from exc

    configured_asteroids = engine.asteroid_kernel_paths
    scene_names = tuple(
        name for name in ASTEROID_KERNEL_SHA256 if name in configured_asteroids
    )
    try:
        positions = engine.asteroid_positions_tt(
            [_scene_tt_parts(instant) for instant in instants], asteroid_names=scene_names
        )
    except RuntimeError as exc:
        if not isinstance(exc.__cause__, EphemerisRangeError):
            raise
        raise _invalid(
            "date_out_of_range",
            "An animation sample is outside the supported JPL DE440 ephemeris range.",
        ) from exc

    return {
        "start": _utc_string(start),
        "stepHours": step_hours,
        "count": count,
        "positions": positions,
    }


def calculate_scene_positions(
    payload: dict[str, object], engine: Ephemeris, halley_kernel: HalleyKernel | None = None
) -> dict[str, object]:
    raw_start = payload.get("start")
    error_code = "invalid_scene_batch"
    if not isinstance(raw_start, str) or not UTC_TIME.fullmatch(raw_start):
        raise _invalid(error_code, "A UTC start instant is required.")
    step_minutes = _batch_integer(payload, "stepMinutes", 1, 1440, error_code=error_code)
    count = _batch_integer(payload, "count", 2, 256, error_code=error_code)
    include_pluto = payload.get("includePluto", False)
    if not isinstance(include_pluto, bool):
        raise _invalid(error_code, "includePluto must be a boolean.")
    include_halley = payload.get("includeHalley", False)
    if not isinstance(include_halley, bool):
        raise _invalid(error_code, "includeHalley must be a boolean.")
    bodies = (*SCENE_BODIES, "Pluto") if include_pluto else SCENE_BODIES
    try:
        start = datetime.fromisoformat(raw_start)
        instants = [
            start + timedelta(minutes=index * step_minutes) for index in range(count)
        ]
    except (ValueError, OverflowError) as exc:
        raise _invalid(
            error_code, "The requested instants must be valid UTC dates."
        ) from exc

    tt = [_scene_tt_parts(instant) for instant in instants]
    try:
        states = engine.geometric_states_tt(tt, bodies=bodies)
    except RuntimeError as exc:
        if not isinstance(exc, KernelCoverageError) and not isinstance(
            exc.__cause__, EphemerisRangeError
        ):
            raise
        raise _invalid(
            "date_out_of_range",
            "An animation sample is outside the supported JPL DE440 ephemeris range.",
        ) from exc

    # Rotate the ICRS vectors as a batch into the same ecliptic axes as the
    # asteroid overlay. Time is already on TT and the scene uses Standard.
    whole, fraction = zip(*tt, strict=True)
    time = UTC_TIMESCALE.tt_jd(whole, fraction)
    rotation = ecliptic_frame.rotation_at(time)
    positions = {
        name: mxv(
            rotation, array([sample.icrs_xyz_au for sample in samples]).T
        ).T.tolist()
        for name, samples in states.items()
    }
    if include_halley and halley_kernel is not None:
        heliocentric = halley_kernel.heliocentric_positions_au(time)
        if heliocentric is not None:
            sun = array([sample.icrs_xyz_au for sample in states["Sun"]])
            positions["Halley"] = mxv(rotation, (heliocentric + sun).T).T.tolist()
    return {
        "start": _utc_string(start),
        "stepMinutes": step_minutes,
        "count": count,
        "positions": positions,
        # Use the same frame for distant sky directions as for the bodies.
        "icrsToEcliptic": (rotation[:, :, 0].tolist(), rotation[:, :, -1].tolist()),
    }


ORBIT_TRAIL_PERIOD_DAYS = {
    "Mercury": 88,
    "Venus": 225,
    "Mars": 687,
    "Jupiter": 4333,
    "Saturn": 10759,
    "Uranus": 30687,
    "Neptune": 60190,
}


def calculate_orbit_trails(
    payload: dict[str, object], engine: Ephemeris
) -> dict[str, object]:
    raw_anchor = payload.get("anchor")
    error_code = "invalid_orbit_anchor"
    if not isinstance(raw_anchor, str) or not UTC_TIME.fullmatch(raw_anchor):
        raise _invalid(error_code, "An orbit trail requires a monthly UTC anchor.")
    try:
        anchor = datetime.fromisoformat(raw_anchor)
    except ValueError as exc:
        raise _invalid(error_code, "An orbit trail requires a valid UTC date.") from exc
    if anchor != datetime(anchor.year, anchor.month, 1, tzinfo=UTC):
        raise _invalid(error_code, "Use the first day of the month at 00:00 UTC.")

    anchor_tt = _scene_tt_parts(anchor)
    # Project the whole trail onto one plane. Each state is Earth-relative
    # at its own epoch, while the orientation is fixed at the monthly anchor.
    rotation = ecliptic_frame.rotation_at(UTC_TIMESCALE.tt_jd(*anchor_tt))
    trails: dict[str, object] = {}
    for name, period in ORBIT_TRAIL_PERIOD_DAYS.items():
        steps = min(360, max(120, round(period / 20)))
        # Keep the long geocentric paths dense enough to show retrograde arcs.
        steps = max(steps, ceil(period / 30))
        steps += steps % 2  # Place an exact sample at the anchor.
        middle = steps // 2
        try:
            dates = [
                _scene_tt_parts(anchor + timedelta(days=(index - middle) * period / steps))
                for index in range(steps + 1)
            ]
        except OverflowError:
            trails[name] = None
            continue

        try:
            state = engine.geometric_states_tt(dates, bodies=(name,))[name]
        except RuntimeError as exc:
            if not isinstance(exc, KernelCoverageError) and not isinstance(
                exc.__cause__, EphemerisRangeError
            ):
                raise
            trails[name] = None
            continue

        trails[name] = {
            "anchorIndex": middle,
            "positions": mxv(rotation, array([sample.icrs_xyz_au for sample in state]).T).T.tolist(),
        }
    return {"anchor": _utc_string(anchor), "trails": trails}


class NatalServer(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(
        self,
        address: tuple[str, int],
        engine: Ephemeris,
        historical_engine: Ephemeris | None = None,
        halley_kernel: HalleyKernel | None = None,
        *,
        available_fixed_stars: frozenset[str] = frozenset(),
    ):
        self.engine = engine
        self.historical_engine = historical_engine
        self.halley_kernel = halley_kernel
        self.available_fixed_stars = available_fixed_stars
        self.chart_lock = Lock()
        super().__init__(address, NatalHandler)

    def handle_error(self, request, client_address) -> None:
        LOGGER.error("A natal chart connection failed.")


class NatalHandler(BaseHTTPRequestHandler):
    server: NatalServer

    def setup(self) -> None:
        self.request.settimeout(10)
        super().setup()

    def log_message(self, *_args: object) -> None:
        # Avoid access logs containing dates or other personal input.
        pass

    def _read_json(self) -> dict[str, object]:
        if self.headers.get_content_type() != "application/json":
            raise RequestError(
                HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
                "expected_json",
                "Send a JSON request.",
            )
        length_text = self.headers.get("Content-Length", "")
        if not length_text.isascii() or not length_text.isdecimal():
            raise RequestError(
                HTTPStatus.LENGTH_REQUIRED,
                "length_required",
                "Send a request body with its length.",
            )
        length = int(length_text) if len(length_text) <= 10 else MAX_BODY_BYTES + 1
        if length > MAX_BODY_BYTES:
            raise RequestError(
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                "request_too_large",
                "The request is too large.",
            )
        try:
            payload = json.loads(self.rfile.read(length))
        except TimeoutError as exc:
            raise RequestError(
                HTTPStatus.REQUEST_TIMEOUT, "request_timeout", "The request timed out."
            ) from exc
        except (ValueError, RecursionError) as exc:
            raise RequestError(
                HTTPStatus.BAD_REQUEST, "invalid_json", "Send a valid JSON object."
            ) from exc
        if not isinstance(payload, dict):
            raise RequestError(
                HTTPStatus.BAD_REQUEST, "invalid_json", "Send a valid JSON object."
            )
        return payload

    def _send_json(self, status: HTTPStatus, payload: dict[str, object]) -> None:
        data = json.dumps(payload, allow_nan=False).encode()
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self) -> None:
        try:
            if self.path == "/resolve-time":
                result = resolve_time(self._read_json())
            elif self.path == "/chart":
                payload = self._read_json()
                with self.server.chart_lock:
                    result = calculate_chart(
                        payload,
                        self.server.engine,
                        self.server.historical_engine,
                        available_fixed_stars=self.server.available_fixed_stars,
                    )
            elif self.path == "/asteroid-positions":
                payload = self._read_json()
                with self.server.chart_lock:
                    result = calculate_asteroid_positions(payload, self.server.engine)
            elif self.path == "/scene-positions":
                payload = self._read_json()
                with self.server.chart_lock:
                    result = calculate_scene_positions(
                        payload, self.server.engine, self.server.halley_kernel
                    )
            elif self.path == "/orbit-trails":
                payload = self._read_json()
                with self.server.chart_lock:
                    result = calculate_orbit_trails(payload, self.server.engine)
            else:
                raise RequestError(
                    HTTPStatus.NOT_FOUND,
                    "unknown_endpoint",
                    "Unknown natal chart endpoint.",
                )
            self._send_json(HTTPStatus.OK, result)
        except RequestError as exc:
            self._send_json(exc.status, exc.body)
        except (OSError, RuntimeError, TypeError, ValueError) as exc:
            LOGGER.error("Natal chart request failed (%s).", type(exc).__name__)
            self._send_json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {
                    "code": "calculation_failed",
                    "message": "The natal chart service could not complete the request.",
                },
            )


def _asteroid_kernel_paths(directory: str | None) -> dict[str, Path]:
    if directory is None:
        return {}
    root = Path(directory).expanduser()
    if not root.is_dir():
        raise SystemExit(
            "Set CHART_EPHEMERIS_ASTEROID_DIR to a directory of pinned BSP files."
        )
    return {
        name: path
        for name in NATAL_SMALL_BODY_KERNEL_SHA256
        if (path := root / f"{name.lower()}.bsp").is_file()
    }


def _historical_kernel_configuration() -> tuple[str, str, str] | None:
    for setting, profile in (
        ("CHART_EPHEMERIS_EXTENDED_HISTORICAL_KERNEL", DE441_EXTENDED_PROFILE),
        ("CHART_EPHEMERIS_HISTORICAL_KERNEL", DE441_PROFILE),
    ):
        if path := os.environ.get(setting):
            return setting, path, profile
    return None


def main() -> None:
    if chart_ephemeris.__version__ != ENGINE_VERSION:
        raise SystemExit(
            f"Install Chart Ephemeris {ENGINE_VERSION} to run the natal chart service."
        )
    kernel = os.environ.get("CHART_EPHEMERIS_KERNEL")
    if not kernel:
        raise SystemExit("Set CHART_EPHEMERIS_KERNEL to the pinned JPL DE440 BSP file.")
    if "UTC" not in _zone_names():
        raise SystemExit(
            "Install the IANA time-zone database or the Python tzdata package."
        )
    host = os.environ.get("CHART_EPHEMERIS_HOST", "127.0.0.1")
    port = int(os.environ.get("CHART_EPHEMERIS_PORT", "8765"))

    asteroid_paths = _asteroid_kernel_paths(
        os.environ.get("CHART_EPHEMERIS_ASTEROID_DIR")
    )
    star_catalog_path = os.environ.get("CHART_EPHEMERIS_FIXED_STAR_CATALOG") or None
    try:
        stars, star_catalog_sha256 = load_fixed_star_catalog(star_catalog_path)
    except ValueError as exc:
        raise SystemExit(f"Invalid CHART_EPHEMERIS_FIXED_STAR_CATALOG: {exc}") from exc
    with ExitStack() as resources:
        engine = resources.enter_context(
            Ephemeris(kernel, asteroid_kernels=asteroid_paths, fixed_star_catalog=star_catalog_path)
        )
        if engine.fixed_star_catalog_sha256 != star_catalog_sha256:
            raise SystemExit("The fixed-star catalog changed while the service was starting.")
        if engine.kernel_sha256 != DE440_SHA256:
            raise SystemExit("The JPL kernel does not match the pinned DE440 SHA-256.")
        for name, digest in engine.asteroid_kernel_sha256.items():
            if digest != NATAL_SMALL_BODY_KERNEL_SHA256[name]:
                raise SystemExit(
                    f"The {name} kernel does not match the pinned JPL Horizons SHA-256."
                )
        historical_engine = None
        if configuration := _historical_kernel_configuration():
            setting, path, profile = configuration
            try:
                historical_engine = resources.enter_context(
                    Ephemeris(path, kernel_profile=profile, fixed_star_catalog=star_catalog_path)
                )
            except (OSError, RuntimeError, ValueError) as exc:
                raise SystemExit(
                    f"Set {setting} to the pinned {profile} DE441 BSP file."
                ) from exc
            if historical_engine.fixed_star_catalog_sha256 != star_catalog_sha256:
                raise SystemExit("The fixed-star catalog changed while the service was starting.")
        halley_kernel = resources.enter_context(open_halley_kernel())
        with NatalServer(
            (host, port), engine, historical_engine, halley_kernel,
            available_fixed_stars=frozenset(stars),
        ) as server:
            print(
                f"Natal chart service listening on {host}:{server.server_port}",
                flush=True,
            )
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
