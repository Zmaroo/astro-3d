"""Serve Astro-3D natal charts from the pinned local Chart Ephemeris engine."""

import json
import logging
import os
import re
from datetime import UTC, datetime, timedelta
from functools import cache
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from typing import Literal, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

import chart_ephemeris
from chart_ephemeris import (
    Ephemeris,
    KochUnavailable,
    PlacidusUnavailable,
    QuadrantHousesUnavailable,
)
from chart_ephemeris.engine import HouseSystem
from skyfield.api import load
from skyfield.errors import EphemerisRangeError

ENGINE_VERSION = "0.14.0"
DE440_SHA256 = "a4ce9bf9b3282becc9f4b2ac3cebe03a2ae7599981aabd7265fd8482fff7c4b5"
HOUSE_SYSTEMS = (
    "placidus",
    "equal",
    "whole-sign",
    "porphyry",
    "koch",
    "regiomontanus",
    "campanus",
)
UTC_TIMESCALE = load.timescale(builtin=True)
MODERN_UTC_START = datetime(1972, 1, 1, tzinfo=UTC)
LOCAL_TIME = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:\.[0-9]{1,6})?)?"
)
UTC_TIME = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?Z"
)
MAX_BODY_BYTES = 4096
LOGGER = logging.getLogger(__name__)


class RequestError(Exception):
    """A short client-facing problem with a stable machine-readable code."""

    def __init__(self, status: HTTPStatus, code: str, message: str, **details: object):
        super().__init__(message)
        self.status = status
        self.body = {"code": code, "message": message, **details}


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


def calculate_chart(payload: dict[str, object], engine: Ephemeris) -> dict[str, object]:
    raw_instant = payload.get("instant")
    if not isinstance(raw_instant, str) or not UTC_TIME.fullmatch(raw_instant):
        raise _invalid("invalid_instant", "A resolved UTC birth instant is required.")
    try:
        instant = datetime.fromisoformat(raw_instant)
    except ValueError as exc:
        raise _invalid(
            "invalid_instant", "A valid resolved UTC birth instant is required."
        ) from exc

    latitude = _coordinate(payload.get("latitude"), "Latitude", 90)
    longitude = _coordinate(payload.get("longitude"), "Longitude", 180)
    raw_system = payload.get("houseSystem")
    if raw_system not in HOUSE_SYSTEMS:
        raise _invalid("invalid_house_system", "Select a supported house system.")
    house_system = cast(HouseSystem, raw_system)
    raw_nodes = payload.get("lunarNodes")
    if "lunarNodes" in payload and raw_nodes not in ("mean", "true"):
        raise _invalid("invalid_lunar_nodes", "Choose mean or true lunar nodes.")
    lunar_nodes = cast(Literal["mean", "true"] | None, raw_nodes)

    try:
        if instant >= MODERN_UTC_START:
            epoch = UTC_TIMESCALE.from_datetime(instant)
            chart = engine.calculate_julian_date(
                float(epoch.whole),
                latitude,
                longitude,
                scale="tt",
                fraction=float(epoch.tt_fraction),
                house_system=house_system,
                lunar_nodes=lunar_nodes,
            )
            time_policy = "utc-to-tt"
        else:
            # Before the modern leap-second scale, treat the resolved civil
            # instant as UT1 and let the engine model the TT offset.
            chart = engine.calculate(
                instant,
                latitude,
                longitude,
                house_system=house_system,
                lunar_nodes=lunar_nodes,
            )
            time_policy = "civil-time-as-ut1"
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
        if not isinstance(exc.__cause__, EphemerisRangeError):
            raise
        raise _invalid(
            "date_out_of_range",
            "This birth date is outside the supported JPL DE440 ephemeris range.",
        ) from exc

    result: dict[str, object] = {
        "instant": _utc_string(instant),
        "houseSystem": house_system,
        "longitudes": chart.planet_longitudes,
        "houseCusps": chart.house_cusps,
        "ascendant": chart.ascendant,
        "midheaven": chart.midheaven,
        "engineVersion": chart_ephemeris.__version__,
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
    return result


class NatalServer(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(self, address: tuple[str, int], engine: Ephemeris):
        self.engine = engine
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
                    result = calculate_chart(payload, self.server.engine)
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

    with Ephemeris(kernel) as engine:
        if engine.kernel_sha256 != DE440_SHA256:
            raise SystemExit("The JPL kernel does not match the pinned DE440 SHA-256.")
        with NatalServer((host, port), engine) as server:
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
