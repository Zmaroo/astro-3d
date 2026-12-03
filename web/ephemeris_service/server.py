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
from threading import Lock
from typing import TYPE_CHECKING, Literal, TypedDict, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

import chart_ephemeris
from chart_ephemeris import (
    Ephemeris,
    KernelCoverageError,
    KochUnavailable,
    PlacidusUnavailable,
    QuadrantHousesUnavailable,
)
from chart_ephemeris.ayanamsa import Ayanamsa, Zodiac
from chart_ephemeris.engine import HouseSystem
from chart_ephemeris.timescale import (
    DeltaTModel,
    JulianDateScale,
    time_from_julian_date,
    time_from_ut1,
)
from numpy import array
from skyfield.api import load
from skyfield.constants import DAY_S
from skyfield.errors import EphemerisRangeError
from skyfield.framelib import ecliptic_frame
from skyfield.functions import mxv
from skyfield.timelib import julian_day

if TYPE_CHECKING:
    from chart_ephemeris import EclipticFrame

ENGINE_VERSION = "0.25.1"
DE440_SHA256 = "a4ce9bf9b3282becc9f4b2ac3cebe03a2ae7599981aabd7265fd8482fff7c4b5"
DE440_HANDOFF_TT = julian_day(1550, 1, 1) - 0.5
DE441_PROFILE = "de441-historical"
DE441_EXTENDED_PROFILE = "de441-2000-bce"
HISTORICAL_DELTA_T_MODEL: DeltaTModel = "de441-adjusted"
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
HOUSE_SYSTEMS = (
    "placidus",
    "equal",
    "whole-sign",
    "porphyry",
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


class HistoricalEpoch(TypedDict):
    dateTime: str
    calendar: Literal["gregorian", "julian"]
    scale: JulianDateScale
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
    if calendar not in ("gregorian", "julian") or scale not in ("tt", "ut1"):
        raise _invalid(
            "invalid_historical_time", "Choose Gregorian or Julian and a TT or UT1 clock."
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
        scale=scale,
        julianDate=whole,
        fraction=fraction,
    )


def calculate_chart(
    payload: dict[str, object],
    engine: Ephemeris,
    historical_engine: Ephemeris | None = None,
) -> dict[str, object]:
    delta_t_model: DeltaTModel = HISTORICAL_DELTA_T_MODEL
    scale: JulianDateScale
    birth: dict[str, object]
    if "historical" in payload:
        if "instant" in payload:
            raise _invalid(
                "invalid_historical_time", "Choose either a historical date or a resolved birth time."
            )
        historical = _historical_epoch(payload["historical"])
        raw_model = payload.get("deltaTModel", HISTORICAL_DELTA_T_MODEL)
        if raw_model not in (HISTORICAL_DELTA_T_MODEL, "ancient-compatibility"):
            raise _invalid(
                "invalid_delta_t_model",
                "Choose the DE441-adjusted or ancient compatibility ΔT model.",
            )
        delta_t_model = cast(DeltaTModel, raw_model)
        jd, fraction = historical["julianDate"], historical["fraction"]
        scale = historical["scale"]
        time_policy = f"historical-{scale}"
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
    epoch = time_from_julian_date(jd, fraction, scale=scale, delta_t_model=delta_t_model)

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
    # Route and calculate with the same clock. Compare TT in two parts to
    # preserve the handoff instant for both TT and UT1 inputs.
    if (epoch.whole - DE440_HANDOFF_TT) + epoch.tt_fraction < 0:
        if historical_engine is None:
            raise _invalid(
                "historical_kernel_unavailable",
                "This chart requires the historical JPL DE441 kernel.",
            )
        engine = historical_engine

    kernel_profile = engine.kernel_profile
    kernel_name = "DE441" if kernel_profile is not None else "DE440"
    kernel = {"name": kernel_name, "sha256": engine.kernel_sha256}
    if kernel_profile is not None:
        kernel["profile"] = kernel_profile.name

    configured_asteroids = engine.asteroid_kernel_paths
    asteroid_names = tuple(
        name for name in requested_asteroids if name in configured_asteroids
    )
    options = {
        "house_system": house_system,
        "zodiac": zodiac,
        "ayanamsa": ayanamsa,
        "lunar_nodes": lunar_nodes,
        "asteroid_names": asteroid_names,
        "include_speeds": bool(asteroid_names),
        "skip_unavailable_asteroids": True,
    }

    try:
        chart = engine.calculate_julian_date(
            jd,
            latitude,
            longitude,
            scale=scale,
            fraction=fraction,
            delta_t_model=delta_t_model,
            ecliptic_frame=ecliptic_frame,
            **options,
        )
    except (
        KochUnavailable,
        PlacidusUnavailable,
        QuadrantHousesUnavailable,
        ValueError,
    ) as exc:
        # The input, options, and calendar fields were validated above.
        # Remaining value errors here can occur where house geometry is singular.
        raise _invalid(
            "house_unavailable",
            "The selected house system is unavailable for this birth time and location. Choose another house system.",
        ) from exc
    except RuntimeError as exc:
        if not isinstance(exc, KernelCoverageError) and not isinstance(
            exc.__cause__, EphemerisRangeError
        ):
            raise
        raise _invalid(
            "date_out_of_range",
            f"This birth date is outside the supported JPL {kernel_name} ephemeris range.",
        ) from exc

    result: dict[str, object] = {
        **birth,
        "houseSystem": house_system,
        "zodiac": zodiac_mode,
        "eclipticFrame": chart.ecliptic_frame,
        "longitudes": chart.planet_longitudes,
        "houseCusps": chart.house_cusps,
        "ascendant": chart.ascendant,
        "midheaven": chart.midheaven,
        "moonFraction": chart.moon_fraction,
        "engineVersion": chart_ephemeris.__version__,
        "kernel": kernel,
        "deltaTModel": chart.delta_t_model,
        "deltaTSeconds": chart.delta_t_seconds,
        "timePolicy": time_policy,
    }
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
            name for name in requested_asteroids if name not in chart.asteroid_longitudes
        ]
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
    payload: dict[str, object], engine: Ephemeris
) -> dict[str, object]:
    raw_start = payload.get("start")
    error_code = "invalid_scene_batch"
    if not isinstance(raw_start, str) or not UTC_TIME.fullmatch(raw_start):
        raise _invalid(error_code, "A UTC start instant is required.")
    step_minutes = _batch_integer(payload, "stepMinutes", 1, 1440, error_code=error_code)
    count = _batch_integer(payload, "count", 2, 256, error_code=error_code)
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
        states = engine.geometric_states_tt(tt, bodies=SCENE_BODIES)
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
    rotation = ecliptic_frame.rotation_at(UTC_TIMESCALE.tt_jd(whole, fraction))
    positions = {
        name: mxv(
            rotation, array([sample.icrs_xyz_au for sample in samples]).T
        ).T.tolist()
        for name, samples in states.items()
    }
    return {
        "start": _utc_string(start),
        "stepMinutes": step_minutes,
        "count": count,
        "positions": positions,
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
    ):
        self.engine = engine
        self.historical_engine = historical_engine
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
                        payload, self.server.engine, self.server.historical_engine
                    )
            elif self.path == "/asteroid-positions":
                payload = self._read_json()
                with self.server.chart_lock:
                    result = calculate_asteroid_positions(payload, self.server.engine)
            elif self.path == "/scene-positions":
                payload = self._read_json()
                with self.server.chart_lock:
                    result = calculate_scene_positions(payload, self.server.engine)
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
    with ExitStack() as resources:
        engine = resources.enter_context(
            Ephemeris(kernel, asteroid_kernels=asteroid_paths)
        )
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
                    Ephemeris(path, kernel_profile=profile)
                )
            except (OSError, RuntimeError, ValueError) as exc:
                raise SystemExit(
                    f"Set {setting} to the pinned {profile} DE441 BSP file."
                ) from exc
        with NatalServer((host, port), engine, historical_engine) as server:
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
