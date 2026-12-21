"""Regression checks for reproducible civil times and the local chart API."""

import json
import os
import time
from contextlib import closing
from datetime import datetime, timedelta
from http import HTTPStatus
from importlib.util import find_spec
from itertools import product
from math import atan2, cos, degrees, dist, isfinite, radians, sin
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from typing import ClassVar
from unittest import TestCase, skipUnless
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from chart_ephemeris import Ephemeris
from chart_ephemeris.fixed_stars import load_fixed_star_catalog
from chart_ephemeris.sidereal import greenwich_apparent_sidereal_degrees
from chart_ephemeris.timescale import time_from_julian_date, time_from_ut1
from ephemeris_service.halley import open_halley_kernel
from ephemeris_service.server import (
    ASTEROID_KERNEL_SHA256,
    DE440_SHA256,
    DE441_EXTENDED_PROFILE,
    DE441_PROFILE,
    UTC_TIMESCALE,
    NatalServer,
    RequestError,
    _asteroid_kernel_paths,
    _historical_kernel_configuration,
    resolve_time,
)
from skyfield.api import load_file
from skyfield.constants import AU_KM, DAY_S
from skyfield.framelib import ecliptic_frame


class ResolveTimeTest(TestCase):
    def test_gap_is_rejected(self):
        with self.assertRaises(RequestError) as caught:
            resolve_time(
                {"localTime": "2024-03-10T02:30", "timeZone": "America/Denver"}
            )
        self.assertEqual(caught.exception.status, HTTPStatus.UNPROCESSABLE_ENTITY)
        self.assertEqual(caught.exception.body["code"], "nonexistent_time")

    def test_fold_prompts_and_resolves_either_occurrence(self):
        payload = {"localTime": "2024-11-03T01:30", "timeZone": "America/Denver"}
        choices = [
            ("earlier", "2024-11-03T07:30:00Z", "-06:00"),
            ("later", "2024-11-03T08:30:00Z", "-07:00"),
        ]
        with self.assertRaises(RequestError) as caught:
            resolve_time(payload)
        self.assertEqual(caught.exception.status, HTTPStatus.CONFLICT)
        self.assertEqual(caught.exception.body["code"], "ambiguous_time")
        self.assertEqual(
            caught.exception.body["choices"],
            [
                {"occurrence": label, "instant": instant, "offset": offset}
                for label, instant, offset in choices
            ],
        )
        for label, instant, _ in choices:
            self.assertEqual(
                resolve_time({**payload, "occurrence": label}), {"instant": instant}
            )

    def test_non_hour_fold(self):
        payload = {"localTime": "2024-04-07T01:45", "timeZone": "Australia/Lord_Howe"}
        with self.assertRaises(RequestError) as caught:
            resolve_time(payload)
        self.assertEqual(
            [choice["offset"] for choice in caught.exception.body["choices"]],
            ["+11:00", "+10:30"],
        )

    @skipUnless(
        hasattr(time, "tzset"), "This platform cannot change the process time zone."
    )
    def test_birthplace_zone_does_not_depend_on_process_timezone(self):
        payload = {"localTime": "2000-01-15T12:00", "timeZone": "America/Denver"}
        self.addCleanup(time.tzset)
        for viewer_zone in ("America/Denver", "Europe/London", "Asia/Tokyo"):
            with patch.dict(os.environ, {"TZ": viewer_zone}):
                time.tzset()
                self.assertEqual(
                    resolve_time(payload), {"instant": "2000-01-15T19:00:00Z"}
                )

    def test_offsets_and_server_local_zone_are_rejected(self):
        for payload, code in (
            (
                {"localTime": "2024-02-01T09:00-07:00", "timeZone": "America/Denver"},
                "invalid_local_time",
            ),
            (
                {"localTime": "2024-02-01T09:00", "timeZone": "localtime"},
                "invalid_time_zone",
            ),
        ):
            with self.assertRaises(RequestError) as caught:
                resolve_time(payload)
            self.assertEqual(caught.exception.body["code"], code)


class HistoricalKernelConfigurationTest(TestCase):
    def test_legacy_install_and_extended_precedence(self):
        short = "CHART_EPHEMERIS_HISTORICAL_KERNEL"
        extended = "CHART_EPHEMERIS_EXTENDED_HISTORICAL_KERNEL"
        with patch.dict(os.environ, {}, clear=True):
            self.assertIsNone(_historical_kernel_configuration())
            os.environ[short] = "short.bsp"
            self.assertEqual(
                _historical_kernel_configuration(), (short, "short.bsp", DE441_PROFILE)
            )
            os.environ[extended] = "extended.bsp"
            self.assertEqual(
                _historical_kernel_configuration(),
                (extended, "extended.bsp", DE441_EXTENDED_PROFILE),
            )


@skipUnless(
    os.environ.get("CHART_EPHEMERIS_KERNEL"),
    "Provide the pinned DE440 kernel to test HTTP charts.",
)
class RunningChartServiceTest(TestCase):
    asteroid_paths: ClassVar[dict[str, Path]] = {}
    historical_kernel: str | None = None
    historical_profile = DE441_PROFILE
    halley_kernel = None
    fixed_star_catalog: Path | None = None

    @classmethod
    def setUpClass(cls):
        cls.engine = cls.enterClassContext(
            Ephemeris(
                os.environ["CHART_EPHEMERIS_KERNEL"],
                asteroid_kernels=cls.asteroid_paths,
                fixed_star_catalog=cls.fixed_star_catalog,
            )
        )
        cls.historical_engine = (
            cls.enterClassContext(
                Ephemeris(
                    cls.historical_kernel,
                    kernel_profile=cls.historical_profile,
                    fixed_star_catalog=cls.fixed_star_catalog,
                )
            )
            if cls.historical_kernel is not None
            else None
        )
        stars, _ = load_fixed_star_catalog(cls.fixed_star_catalog)
        cls.server = cls.enterClassContext(NatalServer(
            ("127.0.0.1", 0), cls.engine, cls.historical_engine, cls.halley_kernel,
            available_fixed_stars=frozenset(stars),
        ))
        thread = Thread(target=cls.server.serve_forever)
        thread.start()
        cls.addClassCleanup(thread.join)
        cls.addClassCleanup(cls.server.shutdown)

    def _post(self, endpoint, payload):
        request = Request(
            f"http://127.0.0.1:{self.server.server_port}/{endpoint}",
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"},
        )
        try:
            response = urlopen(request, timeout=3)
        except HTTPError as exc:
            response = exc
        with response:
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            return response.status, json.load(response)


class ChartServiceTest(RunningChartServiceTest):
    def test_whole_sign_uses_engine_angles(self):
        status, birth = self._post(
            "resolve-time",
            {"localTime": "2000-01-15T12:00", "timeZone": "America/Denver"},
        )
        self.assertEqual(status, HTTPStatus.OK)
        status, chart = self._post(
            "chart",
            {
                **birth,
                "latitude": 40.7,
                "longitude": -105.1,
                "houseSystem": "whole-sign",
            },
        )
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(chart["instant"], "2000-01-15T19:00:00Z")
        self.assertEqual(chart["timePolicy"], "utc-to-tt")
        self.assertEqual(chart["houseSystem"], "whole-sign")
        self.assertEqual(chart["engineVersion"], "0.29.1")
        self.assertEqual(chart["eclipticFrame"], "standard")
        self.assertEqual(chart["positionMode"], "apparent")
        self.assertEqual(chart["observer"], "geocentric")
        self.assertEqual(chart["elevationM"], 0)
        self.assertEqual(chart["kernel"], {"name": "DE440", "sha256": DE440_SHA256})
        self.assertEqual(chart["deltaTModel"], "default")
        self.assertEqual(len(chart["longitudes"]), 10)
        self.assertEqual(len(chart["houseCusps"]), 12)
        self.assertNotIn("lunarNodes", chart)
        self.assertNotIn("asteroids", chart)
        self.assertNotIn("planetLongitudeSpeeds", chart)
        self.assertNotIn("fixedStarLongitudes", chart)
        self.assertNotIn("derivedPointLongitudes", chart)
        self.assertNotIn("partOfFortuneSect", chart)
        self.assertNotEqual(chart["ascendant"], chart["houseCusps"][0])
        self.assertNotEqual(chart["midheaven"], chart["houseCusps"][9])

    def test_derived_points_use_the_engine_zodiac_and_leave_other_positions_unchanged(self):
        instant = "2024-04-12T12:00:00Z"
        payload = {
            "instant": instant,
            "latitude": 40.7,
            "longitude": -105.1,
            "houseSystem": "whole-sign",
            "zodiac": "lahiri",
        }
        names = [
            "mean-black-moon-lilith", "true-black-moon-lilith",
            "interpolated-black-moon-lilith", "vertex", "part-of-fortune",
        ]
        status, chart = self._post("chart", {**payload, "derivedPoints": names})
        self.assertEqual(status, HTTPStatus.OK, chart)
        epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        reference = self.engine.calculate_julian_date(
            float(epoch.whole), 40.7, -105.1, scale="tt", fraction=float(epoch.tt_fraction),
            house_system="whole-sign", zodiac="sidereal", ayanamsa="lahiri", derived_points=names,
        )
        self.assertEqual(chart.pop("derivedPointLongitudes"), reference.derived_point_longitudes)
        self.assertEqual(chart.pop("partOfFortuneSect"), reference.part_of_fortune_sect)
        self.assertEqual(self._post("chart", {**payload, "derivedPoints": []}), (status, chart))

    def test_derived_point_selection_rejects_unknown_and_repeated_values(self):
        payload = {
            "instant": "2024-04-12T12:00:00Z",
            "latitude": 40.7,
            "longitude": -105.1,
            "houseSystem": "whole-sign",
        }
        for value in ("vertex", ["lilith"], ["vertex", "vertex"], [{}], None):
            with self.subTest(value=value):
                status, error = self._post("chart", {**payload, "derivedPoints": value})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], "invalid_derived_points")

    def test_unavailable_vertex_preserves_fortune_and_the_rest_of_the_chart(self):
        instant = "2024-06-20T00:00:00Z"
        utc_epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        epoch = time_from_julian_date(float(utc_epoch.whole), float(utc_epoch.tt_fraction), scale="tt")
        # On the equator with zero local sidereal angle, neither intersection is west.
        longitude = (180 - greenwich_apparent_sidereal_degrees(epoch)) % 360 - 180
        status, chart = self._post("chart", {
            "instant": instant,
            "latitude": 0,
            "longitude": longitude,
            "houseSystem": "whole-sign",
            "derivedPoints": ["vertex", "part-of-fortune"],
        })
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertIsNone(chart["derivedPointLongitudes"]["vertex"])
        self.assertIsInstance(chart["derivedPointLongitudes"]["part-of-fortune"], float)
        self.assertIn(chart["partOfFortuneSect"], ("day", "night"))
        self.assertEqual(len(chart["houseCusps"]), 12)

    def test_longitude_speeds_are_opt_in_and_use_the_selected_zodiac(self):
        instant = "2024-04-12T12:00:00Z"
        payload = {
            "instant": instant,
            "latitude": 40.7,
            "longitude": -105.1,
            "houseSystem": "whole-sign",
            "zodiac": "lahiri",
        }
        status, chart = self._post("chart", {**payload, "includeSpeeds": True})
        self.assertEqual(status, HTTPStatus.OK)
        rates = chart.pop("planetLongitudeSpeeds")
        self.assertLess(rates["Mercury"], 0)
        self.assertGreater(rates["Moon"], 0)
        epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        reference = self.engine.calculate_julian_date(
            float(epoch.whole), 40.7, -105.1,
            scale="tt", fraction=float(epoch.tt_fraction), house_system="whole-sign",
            zodiac="sidereal", ayanamsa="lahiri", include_speeds=True,
        )
        self.assertEqual(rates, reference.planet_longitude_speeds)
        self.assertEqual(self._post("chart", payload), (status, chart))

    def test_observer_and_position_modes_forward_to_the_engine(self):
        instant = "2000-01-15T19:00:00Z"
        latitude, longitude = 39.74, -104.99
        payload = {
            "instant": instant, "latitude": latitude, "longitude": longitude,
            "houseSystem": "alcabitius", "includeSpeeds": True,
            "lunarNodes": "true", "derivedPoints": ["part-of-fortune"],
        }
        epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        baseline_status, baseline = self._post("chart", payload)
        self.assertEqual(baseline_status, HTTPStatus.OK, baseline)
        sites = (
            ("geocentric", None),
            ("topocentric", None),
            ("topocentric", 1609.5),
            ("topocentric", -20.25),
        )
        for position_mode, (observer, elevation) in product(("apparent", "geometric"), sites):
            with self.subTest(position_mode=position_mode, observer=observer, elevation=elevation):
                options: dict[str, object] = {"positionMode": position_mode, "observer": observer}
                if elevation is not None:
                    options["elevationM"] = elevation
                status, chart = self._post("chart", {**payload, **options})
                self.assertEqual(status, HTTPStatus.OK, chart)
                reference = self.engine.calculate_julian_date(
                    float(epoch.whole), latitude, longitude,
                    scale="tt", fraction=float(epoch.tt_fraction),
                    house_system="alcabitius", position_mode=position_mode,
                    observer=observer, elevation_m=elevation or 0, include_speeds=True,
                    lunar_nodes="true", derived_points=["part-of-fortune"],
                )
                self.assertEqual(chart["positionMode"], position_mode)
                self.assertEqual(chart["observer"], observer)
                self.assertEqual(chart["elevationM"], elevation or 0)
                self.assertEqual(chart["longitudes"], reference.planet_longitudes)
                self.assertEqual(chart["planetLongitudeSpeeds"], reference.planet_longitude_speeds)
                self.assertEqual(chart["derivedPointLongitudes"], reference.derived_point_longitudes)
                for key in ("houseCusps", "ascendant", "midheaven", "moonFraction", "lunarNodes"):
                    self.assertEqual(chart[key], baseline[key])

    def test_invalid_observer_position_mode_and_elevation_are_rejected(self):
        payload = {
            "instant": "2000-01-15T19:00:00Z", "latitude": 39.74, "longitude": -104.99,
            "houseSystem": "alcabitius",
        }
        for options, code in (
            ({"observer": "heliocentric"}, "invalid_observer"),
            ({"positionMode": "true"}, "invalid_position_mode"),
            ({"elevationM": 1609}, "invalid_elevation"),
            *(
                ({"observer": "topocentric", "elevationM": value}, "invalid_elevation")
                for value in ("1609", True, None, float("nan"), float("inf"), 10**400)
            ),
        ):
            with self.subTest(options=options):
                status, error = self._post("chart", {**payload, **options})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY, error)
                self.assertEqual(error["code"], code)

    def test_missing_fixed_star_catalog_leaves_the_chart_available(self):
        payload = {
            "instant": "2000-01-15T19:00:00Z",
            "latitude": 40.7,
            "longitude": -105.1,
            "houseSystem": "whole-sign",
        }
        status, chart = self._post("chart", {**payload, "fixedStars": ["Polaris", "Spica"]})
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(chart.pop("fixedStarLongitudes"), {})
        self.assertEqual(chart.pop("unavailableFixedStars"), ["Polaris", "Spica"])
        self.assertEqual(self._post("chart", payload), (status, chart))

        for parameters, code in (
            ({"fixedStars": ["Regulus", "Regulus"]}, "invalid_fixed_stars"),
            ({"fixedStars": ["Betelgeuse"]}, "invalid_fixed_stars"),
            ({"fixedStars": [{}]}, "invalid_fixed_stars"),
            ({"includeSpeeds": 1}, "invalid_include_speeds"),
        ):
            with self.subTest(parameters=parameters):
                status, error = self._post("chart", {**payload, **parameters})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], code)

    def test_zodiac_modes_and_illumination_match_the_engine(self):
        instant = "2000-01-15T19:00:00Z"
        epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        payload = {
            "instant": instant,
            "latitude": 40.7,
            "longitude": -105.1,
            "houseSystem": "whole-sign",
            "lunarNodes": "true",
        }
        default = self._post("chart", payload)
        self.assertEqual(
            default, self._post("chart", {**payload, "zodiac": "tropical"})
        )
        fractions = set()
        pluto = set()
        for mode in ("tropical", "lahiri", "fagan-bradley"):
            with self.subTest(zodiac=mode):
                sidereal = mode != "tropical"
                status, chart = self._post("chart", {**payload, "zodiac": mode})
                reference = self.engine.calculate_julian_date(
                    float(epoch.whole),
                    40.7,
                    -105.1,
                    scale="tt",
                    fraction=float(epoch.tt_fraction),
                    house_system="whole-sign",
                    zodiac="sidereal" if sidereal else "tropical",
                    ayanamsa=mode if sidereal else None,
                    lunar_nodes="true",
                )
                self.assertEqual(status, HTTPStatus.OK)
                self.assertEqual(chart["zodiac"], mode)
                self.assertEqual(chart["longitudes"], reference.planet_longitudes)
                self.assertEqual(chart["houseCusps"], reference.house_cusps)
                self.assertEqual(chart["ascendant"], reference.ascendant)
                self.assertEqual(chart["midheaven"], reference.midheaven)
                self.assertEqual(chart["moonFraction"], reference.moon_fraction)
                self.assertEqual(
                    chart["lunarNodes"],
                    {"model": "true", **reference.lunar_node_longitudes["true"]},
                )
                pluto.add(chart["longitudes"]["Pluto"])
                fractions.add(chart["moonFraction"])
        self.assertEqual(len(pluto), 3)
        self.assertEqual(len(fractions), 1)

    def test_opt_in_node_models_use_the_resolved_birth_instant(self):
        instant = "2000-01-15T19:00:00Z"
        epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        payload = {
            "instant": instant,
            "latitude": 40.7,
            "longitude": -105.1,
            "houseSystem": "whole-sign",
        }
        longitudes = {}
        for model in ("mean", "true"):
            with self.subTest(model=model):
                status, chart = self._post("chart", {**payload, "lunarNodes": model})
                self.assertEqual(status, HTTPStatus.OK)
                reference = self.engine.calculate_julian_date(
                    float(epoch.whole),
                    40.7,
                    -105.1,
                    scale="tt",
                    fraction=float(epoch.tt_fraction),
                    house_system="whole-sign",
                    lunar_nodes=model,
                )
                pair = chart["lunarNodes"]
                self.assertEqual(
                    pair, {"model": model, **reference.lunar_node_longitudes[model]}
                )
                self.assertAlmostEqual((pair["south"] - pair["north"]) % 360, 180)
                self.assertEqual(chart["longitudes"], reference.planet_longitudes)
                longitudes[model] = pair["north"]
        self.assertNotAlmostEqual(longitudes["mean"], longitudes["true"])

    def test_pre_1972_preserves_the_documented_ut1_approximation(self):
        instant = "1900-01-01T00:00:00Z"
        status, chart = self._post(
            "chart",
            {
                "instant": instant,
                "latitude": 40,
                "longitude": 0,
                "houseSystem": "porphyry",
                "zodiac": "fagan-bradley",
                "lunarNodes": "true",
            },
        )
        reference = self.engine.calculate_julian_date(
            2415020,
            40,
            0,
            scale="ut1",
            fraction=0.5,
            delta_t_model="de441-adjusted",
            house_system="porphyry",
            zodiac="sidereal",
            ayanamsa="fagan-bradley",
            lunar_nodes="true",
        )
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(chart["timePolicy"], "civil-time-as-ut1")
        self.assertEqual(chart["deltaTModel"], "de441-adjusted")
        self.assertEqual(chart["deltaTSeconds"], reference.delta_t_seconds)
        self.assertEqual(chart["zodiac"], "fagan-bradley")
        self.assertEqual(chart["moonFraction"], reference.moon_fraction)
        self.assertEqual(chart["longitudes"], reference.planet_longitudes)
        self.assertEqual(chart["houseCusps"], reference.house_cusps)
        self.assertEqual(
            chart["lunarNodes"],
            {"model": "true", **reference.lunar_node_longitudes["true"]},
        )

    def test_clockwise_systems_and_unavailable_polar_system(self):
        polar = {"instant": "2055-05-11T04:00:00Z", "latitude": 80, "longitude": 0}
        for system in ("regiomontanus", "campanus"):
            with self.subTest(system=system):
                status, chart = self._post("chart", {**polar, "houseSystem": system})
                self.assertEqual(status, HTTPStatus.OK)
                cusps = chart["houseCusps"]
                self.assertEqual(cusps[0], chart["ascendant"])
                self.assertEqual(cusps[9], chart["midheaven"])
                widths = [
                    (start - end) % 360
                    for start, end in zip(cusps, cusps[1:] + cusps[:1], strict=True)
                ]
                self.assertAlmostEqual(sum(widths), 360)
        status, error = self._post("chart", {**polar, "houseSystem": "placidus"})
        self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
        self.assertEqual(error["code"], "house_unavailable")

    def test_invalid_instant_coordinate_and_ephemeris_coverage(self):
        payload = {
            "instant": "2000-01-01T00:00:00Z",
            "latitude": 40,
            "longitude": 0,
            "houseSystem": "porphyry",
        }
        for delta, code in (
            ({"instant": "2000-01-01T00:00"}, "invalid_instant"),
            ({"latitude": True}, "invalid_latitude"),
            ({"longitude": 181}, "invalid_longitude"),
            ({"instant": "1530-01-01T00:00:00Z"}, "historical_kernel_unavailable"),
            ({"zodiac": "sidereal"}, "invalid_zodiac"),
            ({"zodiac": None}, "invalid_zodiac"),
            ({"zodiac": ["lahiri"]}, "invalid_zodiac"),
            ({"eclipticFrame": "unknown"}, "invalid_ecliptic_frame"),
            ({"eclipticFrame": None}, "invalid_ecliptic_frame"),
            ({"eclipticFrame": ["vondrak"]}, "invalid_ecliptic_frame"),
            ({"deltaTModel": "de441-adjusted"}, "invalid_delta_t_model"),
            ({"deltaTModel": "ancient-compatibility"}, "invalid_delta_t_model"),
            (
                {"historicalComparison": {"dateTime": "2000-01-01T12:00", "scale": "ut1"}},
                "invalid_historical_comparison",
            ),
            ({"lunarNodes": "both"}, "invalid_lunar_nodes"),
            ({"lunarNodes": None}, "invalid_lunar_nodes"),
            ({"lunarNodes": ["mean"]}, "invalid_lunar_nodes"),
            ({"asteroids": ["Mars"]}, "invalid_asteroids"),
            ({"asteroids": ["Ceres", "Ceres"]}, "invalid_asteroids"),
            ({"asteroids": [{}]}, "invalid_asteroids"),
            ({"asteroids": "Ceres"}, "invalid_asteroids"),
        ):
            with self.subTest(payload=delta, code=code):
                status, error = self._post("chart", {**payload, **delta})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], code)

    def test_unconfigured_service_reports_missing_historical_kernel(self):
        status, error = self._post(
            "chart",
            {
                "historical": {
                    "dateTime": "1500-06-15T12:00",
                    "calendar": "julian",
                    "scale": "ut1",
                },
                "latitude": 40,
                "longitude": 0,
                "houseSystem": "porphyry",
            },
        )
        self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
        self.assertEqual(error["code"], "historical_kernel_unavailable")

    def test_local_apparent_can_start_before_the_available_de440_handoff(self):
        options = {"latitude": 40, "longitude": 5, "houseSystem": "equal"}
        birth = {
            "dateTime": "1550-01-01T00:15",
            "calendar": "gregorian",
            "scale": "local-apparent",
        }
        status, chart = self._post("chart", {**options, "historical": birth})
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(chart["kernel"]["name"], "DE440")
        [alternative] = chart["timingSensitivity"]["alternatives"]
        self.assertEqual(alternative["scale"], "local-mean")
        self.assertEqual(alternative["status"], "unavailable")
        self.assertEqual(alternative["code"], "historical_kernel_unavailable")
        earlier = {**birth, "dateTime": "1550-01-01T00:10"}
        status, error = self._post("chart", {**options, "historical": earlier})
        self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY, error)
        self.assertEqual(error["code"], "historical_kernel_unavailable")

    def test_lacking_asteroid_kernels_does_not_remove_the_natal_chart(self):
        payload = {
            "instant": "2000-01-01T00:00:00Z",
            "latitude": 40,
            "longitude": 0,
            "houseSystem": "porphyry",
        }
        names = ["Ceres", "Vesta", "Chiron"]
        status, chart = self._post("chart", {**payload, "asteroids": names})
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(chart.pop("asteroids"), {})
        self.assertEqual(chart.pop("unavailableAsteroids"), names)
        self.assertEqual(self._post("chart", {**payload, "asteroids": []}), (status, chart))

    def test_batch_requires_bounded_whole_hour_samples(self):
        payload = {"start": "2000-01-01T00:00:00Z", "stepHours": 12, "count": 2}
        self.assertEqual(
            self._post("asteroid-positions", payload),
            (HTTPStatus.OK, {**payload, "positions": {}}),
        )
        for invalid in (
            {"start": "2000-01-01"},
            {"start": "9999-12-31T23:00:00Z"},
            {"stepHours": True},
            {"stepHours": 0},
            {"stepHours": 25},
            {"count": 1},
            {"count": 65},
        ):
            with self.subTest(invalid=invalid):
                status, error = self._post("asteroid-positions", {**payload, **invalid})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], "invalid_asteroid_batch")

    def test_scene_batch_matches_geometric_ecliptic_coordinates(self):
        for start in ("1960-07-01T21:00:00Z", "2026-12-03T12:00:00Z"):
            with self.subTest(start=start):
                payload = {"start": start, "stepMinutes": 30, "count": 3}
                status, batch = self._post("scene-positions", payload)
                self.assertEqual(status, HTTPStatus.OK)
                positions = batch.pop("positions")
                start_rotation, end_rotation = batch.pop("icrsToEcliptic")
                self.assertEqual(batch, payload)
                self.assertEqual(
                    set(positions),
                    {"Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"},
                )
                for samples in positions.values():
                    self.assertEqual(len(samples), 3)

                for index in range(3):
                    instant = datetime.fromisoformat(start) + timedelta(minutes=30 * index)
                    epoch = (
                        time_from_ut1(instant)
                        if instant.year < 1972
                        else UTC_TIMESCALE.from_datetime(instant)
                    )
                    if index in (0, 2):
                        matrix = start_rotation if index == 0 else end_rotation
                        reference = ecliptic_frame.rotation_at(epoch).tolist()
                        for actual_row, reference_row in zip(matrix, reference, strict=True):
                            for actual, expected in zip(actual_row, reference_row, strict=True):
                                self.assertAlmostEqual(actual, expected, places=14)
                    chart = self.engine.calculate_julian_date(
                        float(epoch.whole),
                        0,
                        0,
                        scale="tt",
                        fraction=float(epoch.tt_fraction),
                        position_mode="geometric",
                        include_positions=True,
                    )
                    for name, samples in positions.items():
                        body = chart.planet_positions[name]
                        lon = radians(body.ecliptic_longitude_degrees)
                        lat = radians(body.ecliptic_latitude_degrees)
                        radius = body.distance_au
                        expected = (
                            radius * cos(lat) * cos(lon),
                            radius * cos(lat) * sin(lon),
                            radius * sin(lat),
                        )
                        for actual, reference in zip(samples[index], expected, strict=True):
                            self.assertAlmostEqual(actual, reference, places=12)

    def test_scene_batch_can_include_the_pluto_system_barycenter(self):
        kernel = load_file(os.environ["CHART_EPHEMERIS_KERNEL"])
        self.addCleanup(kernel.close)
        for start in ("1960-07-01T21:00:00Z", "2026-12-03T12:00:00Z"):
            with self.subTest(start=start):
                payload = {"start": start, "stepMinutes": 30, "count": 3}
                default_status, default_batch = self._post("scene-positions", payload)
                status, batch = self._post("scene-positions", {**payload, "includePluto": True})
                self.assertEqual((default_status, status), (HTTPStatus.OK, HTTPStatus.OK))
                pluto = batch["positions"].pop("Pluto")
                self.assertEqual(batch, default_batch)
                self.assertEqual(len(pluto), 3)
                self.assertNotEqual(pluto[0], pluto[-1])

                for index, sample in enumerate(pluto):
                    instant = datetime.fromisoformat(start) + timedelta(minutes=30 * index)
                    epoch = (
                        time_from_ut1(instant)
                        if instant.year < 1972
                        else UTC_TIMESCALE.from_datetime(instant)
                    )
                    relative = kernel["pluto barycenter"].at(epoch) - kernel["earth"].at(epoch)
                    expected = ecliptic_frame.rotation_at(epoch) @ relative.xyz.au
                    for actual, reference in zip(sample, expected, strict=True):
                        self.assertAlmostEqual(actual, reference, places=12)

    def test_scene_batch_without_halley_kernel_keeps_planets(self):
        payload = {"start": "2061-07-28T17:15:49Z", "stepMinutes": 30, "count": 3}
        self.assertEqual(
            self._post("scene-positions", {**payload, "includeHalley": True}),
            self._post("scene-positions", payload),
        )

    def test_scene_batch_limit_and_coverage_errors(self):
        payload = {"start": "2026-12-03T12:00:00Z", "stepMinutes": 30, "count": 241}
        status, batch = self._post("scene-positions", payload)
        self.assertEqual(status, HTTPStatus.OK)
        for samples in batch["positions"].values():
            self.assertEqual(len(samples), payload["count"])

        for invalid, code in (
            ({"start": "2026-12-03T12:00:00"}, "invalid_scene_batch"),
            ({"start": "9999-12-31T23:00:00Z"}, "invalid_scene_batch"),
            ({"stepMinutes": True}, "invalid_scene_batch"),
            ({"stepMinutes": 0}, "invalid_scene_batch"),
            ({"stepMinutes": 1441}, "invalid_scene_batch"),
            ({"includePluto": "true"}, "invalid_scene_batch"),
            ({"includeHalley": "true"}, "invalid_scene_batch"),
            ({"count": 1}, "invalid_scene_batch"),
            ({"count": 257}, "invalid_scene_batch"),
            ({"start": "1000-01-01T00:00:00Z"}, "date_out_of_range"),
        ):
            with self.subTest(payload=invalid):
                status, error = self._post("scene-positions", {**payload, **invalid})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], code)


class ConfiguredFixedStarServiceTest(RunningChartServiceTest):
    @classmethod
    def setUpClass(cls):
        directory = cls.enterClassContext(TemporaryDirectory())
        cls.fixed_star_catalog = Path(directory) / "stars.json"
        # Synthetic astrometry under a supported name so no catalog is required in CI.
        cls.fixed_star_catalog.write_text(json.dumps({
            "Regulus": {
                "ra_degrees": 150, "dec_degrees": 14, "parallax_mas": 44,
                "ra_mas_per_year": -70, "dec_mas_per_year": 3, "epoch_jd": 2451545,
            },
        }), encoding="utf-8")
        super().setUpClass()

    def test_only_selected_configured_stars_are_calculated(self):
        instant = "2000-01-15T19:00:00Z"
        status, chart = self._post("chart", {
            "instant": instant,
            "latitude": 40.7,
            "longitude": -105.1,
            "houseSystem": "whole-sign",
            "zodiac": "lahiri",
            "eclipticFrame": "vondrak",
            "fixedStars": ["Polaris", "Regulus"],
            "includeSpeeds": True,
        })
        self.assertEqual(status, HTTPStatus.OK)
        epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        reference = self.engine.calculate_julian_date(
            float(epoch.whole), 40.7, -105.1,
            scale="tt", fraction=float(epoch.tt_fraction), house_system="whole-sign",
            zodiac="sidereal", ayanamsa="lahiri", ecliptic_frame="vondrak",
            fixed_stars=("Regulus",),
        )
        self.assertEqual(chart["fixedStarLongitudes"], reference.fixed_star_longitudes)
        self.assertEqual(chart["unavailableFixedStars"], ["Polaris"])
        self.assertEqual(chart["fixedStarCatalogSha256"], self.engine.fixed_star_catalog_sha256)
        self.assertEqual(chart["planetLongitudeSpeeds"].keys(), chart["longitudes"].keys())


@skipUnless(find_spec("spiceypy"), "Install the existing asteroid extra to test the Halley SPK.")
class HalleySceneServiceTest(RunningChartServiceTest):
    @classmethod
    def setUpClass(cls):
        cls.halley_kernel = cls.enterClassContext(open_halley_kernel())
        super().setUpClass()

    def test_scene_halley_matches_jpl_horizons_vectors(self):
        # Horizons JPL#75, simultaneous Earth-centered ICRF vectors in AU.
        # See HALLEY_EPHEMERIS_SOURCES.md for the independent vector request.
        references = {
            "1986-03-14T00:03:00Z": (0.4579205737833843, -0.766568812938905, -0.3587142760121249),
            "2026-12-04T18:00:00Z": (-19.62101681696162, 28.26360368535178, 1.523028914573953),
            "2061-07-28T17:15:49Z": (-0.2505859149313017, 0.2727654199761915, 0.3035314091657885),
        }
        for start, vector in references.items():
            with self.subTest(start=start):
                payload = {"start": start, "stepMinutes": 30, "count": 3, "includePluto": True}
                status, batch = self._post("scene-positions", {**payload, "includeHalley": True})
                self.assertEqual(status, HTTPStatus.OK)
                comet = batch["positions"].pop("Halley")
                self.assertEqual((status, batch), self._post("scene-positions", payload))
                self.assertEqual(len(comet), 3)
                self.assertNotEqual(comet[0], comet[-1])
                epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(start))
                expected = ecliptic_frame.rotation_at(epoch) @ vector
                self.assertLess(dist(comet[0], expected) * AU_KM, 0.002)

    def test_comet_outside_its_coverage_keeps_the_original_scene(self):
        for start in ("1950-01-01T00:00:00Z", "2062-12-31T23:50:00Z"):
            with self.subTest(start=start):
                payload = {"start": start, "stepMinutes": 30, "count": 3}
                self.assertEqual(
                    self._post("scene-positions", {**payload, "includeHalley": True}),
                    self._post("scene-positions", payload),
                )


class OrbitTrailServiceTest(RunningChartServiceTest):
    def test_trail_midpoints_match_geometric_positions(self):
        anchor = "2026-12-01T00:00:00Z"
        instant = datetime.fromisoformat(anchor)
        status, batch = self._post("orbit-trails", {"anchor": anchor})
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(batch["anchor"], anchor)
        trails = batch["trails"]
        self.assertEqual(
            set(trails), {"Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"}
        )
        epoch = UTC_TIMESCALE.from_datetime(instant)
        chart = self.engine.calculate_julian_date(
            float(epoch.whole),
            0,
            0,
            scale="tt",
            fraction=float(epoch.tt_fraction),
            position_mode="geometric",
            include_positions=True,
        )
        for name, trail in trails.items():
            with self.subTest(planet=name):
                positions = trail["positions"]
                middle = trail["anchorIndex"]
                self.assertEqual(len(positions), middle * 2 + 1)
                self.assertTrue(
                    all(len(vector) == 3 and all(map(isfinite, vector)) for vector in positions)
                )
                body = chart.planet_positions[name]
                lon = radians(body.ecliptic_longitude_degrees)
                lat = radians(body.ecliptic_latitude_degrees)
                radius = body.distance_au
                expected = (
                    radius * cos(lat) * cos(lon),
                    radius * cos(lat) * sin(lon),
                    radius * sin(lat),
                )
                for actual, reference in zip(positions[middle], expected, strict=True):
                    self.assertAlmostEqual(actual, reference, places=12)

        neptune = trails["Neptune"]["positions"]
        self.assertEqual(len(neptune), 2009)
        # A far endpoint still uses the ecliptic of the anchor, even though
        # its position comes from the planetary state over 82 years later.
        end = UTC_TIMESCALE.from_datetime(instant + timedelta(days=60190 / 2))
        kernel = load_file(os.environ["CHART_EPHEMERIS_KERNEL"])
        self.addCleanup(kernel.close)
        relative = kernel["neptune barycenter"].at(end) - kernel["earth"].at(end)
        expected_end = ecliptic_frame.rotation_at(epoch) @ relative.xyz.au
        for actual, reference in zip(neptune[-1], expected_end, strict=True):
            self.assertAlmostEqual(actual, reference, places=12)
        longitudes = [degrees(atan2(y, x)) for x, y, _ in neptune]
        increments = [(b - a + 180) % 360 - 180 for a, b in zip(longitudes, longitudes[1:])]
        self.assertTrue(any(delta > 0 for delta in increments))
        self.assertTrue(any(delta < 0 for delta in increments))

    def test_trail_coverage_is_checked_per_planet(self):
        status, batch = self._post("orbit-trails", {"anchor": "1555-01-01T00:00:00Z"})
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(len(batch["trails"]["Mercury"]["positions"]), 121)
        self.assertIsNone(batch["trails"]["Neptune"])

        status, batch = self._post("orbit-trails", {"anchor": "0100-01-01T00:00:00Z"})
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(len(batch["trails"]), 7)
        self.assertTrue(all(trail is None for trail in batch["trails"].values()))

    def test_trail_requires_a_monthly_utc_anchor(self):
        for anchor in (
            None, "2026-12-01T00:00:00", "2026-12-01T00:00:01Z", "2026-12-02T00:00:00Z"
        ):
            with self.subTest(anchor=anchor):
                status, error = self._post("orbit-trails", {"anchor": anchor})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], "invalid_orbit_anchor")


@skipUnless(
    os.environ.get("CHART_EPHEMERIS_KERNEL") and _historical_kernel_configuration(),
    "Provide pinned DE440 and historical DE441 kernels to test historical charts.",
)
class HistoricalChartServiceTest(RunningChartServiceTest):
    @classmethod
    def setUpClass(cls):
        configuration = _historical_kernel_configuration()
        assert configuration is not None
        _, cls.historical_kernel, cls.historical_profile = configuration
        super().setUpClass()

    def test_derived_points_are_recomputed_for_each_historical_timing_alternative(self):
        names = [
            "mean-black-moon-lilith", "true-black-moon-lilith",
            "interpolated-black-moon-lilith", "vertex", "part-of-fortune",
        ]
        status, chart = self._post("chart", {
            "historical": {"dateTime": "-0584-05-28T12:00", "calendar": "julian", "scale": "local-mean"},
            "latitude": 38.5,
            "longitude": 34.5,
            "houseSystem": "whole-sign",
            "eclipticFrame": "vondrak",
            "derivedPoints": names,
        })
        self.assertEqual(status, HTTPStatus.OK, chart)
        alternative = chart["timingSensitivity"]["alternatives"][0]
        self.assertEqual(alternative["status"], "calculated", alternative)
        self.assertEqual(alternative["scale"], "local-apparent")
        self.assertEqual(set(alternative["derivedPointLongitudes"]), set(names))
        self.assertNotEqual(
            chart["derivedPointLongitudes"]["vertex"], alternative["derivedPointLongitudes"]["vertex"]
        )
        self.assertIn(alternative["partOfFortuneSect"], ("day", "night"))

    def test_julian_bce_chart_uses_the_adjusted_clock(self):
        birth = {"dateTime": "-0584-05-28T12:00", "calendar": "julian", "scale": "tt"}
        status, chart = self._post(
            "chart",
            {
                "historical": birth,
                "latitude": 38.5,
                "longitude": 34.5,
                "houseSystem": "whole-sign",
                "zodiac": "fagan-bradley",
                "lunarNodes": "true",
                "asteroids": ["Chiron"],
            },
        )
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(
            chart["historical"], {**birth, "julianDate": 1507900, "fraction": 0.0}
        )
        self.assertEqual(
            chart["kernel"],
            {
                "name": "DE441",
                "sha256": self.historical_engine.kernel_sha256,
                "profile": self.historical_profile,
            },
        )
        self.assertEqual(chart["timePolicy"], "historical-tt")
        self.assertEqual(chart["deltaTModel"], "de441-adjusted")
        self.assertNotIn("instant", chart)
        reference = self.historical_engine.calculate_julian_date(
            1507900, 38.5, 34.5, scale="tt", house_system="whole-sign",
            zodiac="sidereal", ayanamsa="fagan-bradley", lunar_nodes="true",
        )
        self.assertEqual(chart["longitudes"], reference.planet_longitudes)
        self.assertEqual(chart["houseCusps"], reference.house_cusps)
        self.assertEqual(chart["ascendant"], reference.ascendant)
        self.assertEqual(chart["midheaven"], reference.midheaven)
        self.assertEqual(chart["deltaTSeconds"], reference.delta_t_seconds)
        self.assertEqual(
            chart["lunarNodes"], {"model": "true", **reference.lunar_node_longitudes["true"]}
        )
        self.assertEqual(chart["asteroids"], {})
        self.assertEqual(chart["unavailableAsteroids"], ["Chiron"])

    def test_opt_in_vondrak_uses_engine_longitudes_and_houses(self):
        birth = {"dateTime": "-0584-05-28T12:00", "calendar": "julian", "scale": "tt"}
        payload = {
            "historical": birth,
            "latitude": 38.5,
            "longitude": 34.5,
            "houseSystem": "placidus",
            "zodiac": "lahiri",
            "lunarNodes": "mean",
        }
        status, standard = self._post("chart", payload)
        self.assertEqual(status, HTTPStatus.OK, standard)
        self.assertEqual(
            (status, standard), self._post("chart", {**payload, "eclipticFrame": "standard"})
        )
        status, chart = self._post("chart", {**payload, "eclipticFrame": "vondrak"})
        self.assertEqual(status, HTTPStatus.OK, chart)
        reference = self.historical_engine.calculate_julian_date(
            1507900,
            38.5,
            34.5,
            scale="tt",
            house_system="placidus",
            zodiac="sidereal",
            ayanamsa="lahiri",
            lunar_nodes="mean",
            ecliptic_frame="vondrak",
        )
        self.assertEqual(chart["eclipticFrame"], "vondrak")
        self.assertEqual(chart["longitudes"], reference.planet_longitudes)
        self.assertEqual(chart["houseCusps"], reference.house_cusps)
        self.assertEqual(chart["ascendant"], reference.ascendant)
        self.assertEqual(chart["midheaven"], reference.midheaven)
        self.assertEqual(
            chart["lunarNodes"], {"model": "mean", **reference.lunar_node_longitudes["mean"]}
        )
        self.assertNotEqual(chart["houseCusps"], standard["houseCusps"])
        for key in ("kernel", "deltaTModel", "deltaTSeconds"):
            self.assertEqual(chart[key], standard[key])

    def test_pre_1550_legacy_instant_uses_the_same_historical_kernel(self):
        status, chart = self._post(
            "chart",
            {
                "instant": "1500-06-15T12:00:00Z",
                "latitude": 40,
                "longitude": 0,
                "houseSystem": "porphyry",
            },
        )
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(chart["instant"], "1500-06-15T12:00:00Z")
        self.assertEqual(chart["kernel"]["name"], "DE441")
        self.assertEqual(chart["timePolicy"], "civil-time-as-ut1")
        self.assertEqual(chart["deltaTModel"], "de441-adjusted")
        self.assertNotIn("timingSensitivity", chart)

    def test_historical_local_mean_handles_east_west_and_julian_midnight(self):
        for longitude, local_reading, greenwich_reading in (
            (30, "1500-02-29T00:15", "1500-02-28T22:15"),
            (-30, "1500-02-29T23:30", "1500-03-01T01:30"),
        ):
            with self.subTest(longitude=longitude):
                options = {
                    "latitude": 40,
                    "longitude": longitude,
                    "houseSystem": "whole-sign",
                }
                birth = {
                    "dateTime": local_reading,
                    "calendar": "julian",
                    "scale": "local-mean",
                }
                status, local = self._post("chart", {**options, "historical": birth})
                self.assertEqual(status, HTTPStatus.OK, local)
                self.assertEqual(local["timePolicy"], "historical-local-mean")
                self.assertEqual(
                    {key: local["historical"][key] for key in birth}, birth
                )
                ut1 = {**birth, "dateTime": greenwich_reading, "scale": "ut1"}
                status, reference = self._post("chart", {**options, "historical": ut1})
                self.assertEqual(status, HTTPStatus.OK, reference)
                self.assertEqual(reference["timingSensitivity"]["alternatives"], [])
                self.assertAlmostEqual(
                    local["ascendant"], reference["ascendant"], places=9
                )
                self.assertAlmostEqual(
                    local["longitudes"]["Moon"],
                    reference["longitudes"]["Moon"],
                    places=9,
                )

    def test_historical_local_apparent_matches_the_kernel_solar_hour_angle(self):
        longitude = 11 + 5 / 60
        options = {
            "latitude": 49 + 27 / 60,
            "longitude": longitude,
            "houseSystem": "whole-sign",
            "lunarNodes": "true",
            "asteroids": ["Chiron"],
        }
        birth = {
            "dateTime": "1491-05-08T12:00",
            "calendar": "julian",
            "scale": "local-mean",
        }
        status, chart = self._post("chart", {**options, "historical": birth})
        self.assertEqual(status, HTTPStatus.OK, chart)
        [alternative] = chart["timingSensitivity"]["alternatives"]
        self.assertEqual(alternative["scale"], "local-apparent")
        self.assertEqual(alternative["deltaTModel"], "de441-adjusted")
        self.assertEqual(alternative["status"], "calculated")
        offset = alternative["ut1OffsetSeconds"]
        self.assertAlmostEqual(offset, -269.987, places=2)

        recorded = chart["historical"]
        epoch = time_from_julian_date(
            recorded["julianDate"],
            recorded["fraction"] - longitude / 360 + offset / DAY_S,
            scale="ut1",
            delta_t_model="de441-adjusted",
        )
        with closing(load_file(self.historical_kernel)) as kernel:
            sun = kernel[399].at(epoch).observe(kernel[10]).apparent()
            apparent_ra = float(sun.radec(epoch="date")[0].hours) * 15
        meridian_residual = (
            float(epoch.gast) * 15 + longitude - apparent_ra + 180
        ) % 360 - 180
        self.assertAlmostEqual(meridian_residual, 0.0, places=7)

        apparent = {**birth, "scale": "local-apparent"}
        status, selected = self._post("chart", {**options, "historical": apparent})
        self.assertEqual(status, HTTPStatus.OK, selected)
        self.assertEqual(selected["timePolicy"], "historical-local-apparent")
        for field in (
            "ascendant",
            "houseCusps",
            "lunarNodes",
            "asteroids",
            "unavailableAsteroids",
        ):
            self.assertEqual(alternative[field], selected[field])

    def test_local_solar_conventions_route_at_the_resolved_1550_handoff(self):
        options = {"latitude": 40, "longitude": 5, "houseSystem": "equal"}
        cases = (
            ("local-mean", "DE441", "local-apparent"),
            ("local-apparent", "DE440", "local-mean"),
        )
        for convention, family, alternative_scale in cases:
            birth = {
                "dateTime": "1550-01-01T00:15",
                "calendar": "gregorian",
                "scale": convention,
            }
            status, chart = self._post("chart", {**options, "historical": birth})
            self.assertEqual(status, HTTPStatus.OK, chart)
            self.assertEqual(chart["kernel"]["name"], family)
            [alternative] = chart["timingSensitivity"]["alternatives"]
            self.assertEqual(alternative["scale"], alternative_scale)
            self.assertEqual(alternative["status"], "calculated")
            self.assertAlmostEqual(
                abs(alternative["ut1OffsetSeconds"]), 254.181, places=2
            )

    def test_recorded_time_comparison_recalculates_the_walther_chart(self):
        # Walther's March 1485 egress, Schöner's 1544 folio O2v (PDF p. 113).
        # https://www.e-rara.ch/zut/download/pdf/5969309#page=113
        lilith = "interpolated-black-moon-lilith"
        birth = {
            "dateTime": "1485-03-16T17:28",
            "calendar": "julian",
            "scale": "local-apparent",
        }
        payload = {
            "historical": birth,
            "latitude": 49 + 27 / 60,
            "longitude": 11 + 5 / 60,
            "houseSystem": "placidus",
            "derivedPoints": [lilith],
        }
        fields = (
            "deltaTModel", "deltaTSeconds", "ascendant", "midheaven", "longitudes",
            "houseCusps", "derivedPointLongitudes",
        )
        status, primary = self._post("chart", payload)
        self.assertEqual(status, HTTPStatus.OK, primary)
        self.assertNotIn("recordedTime", primary["timingSensitivity"])
        for date_time, scale, offset in (
            ("1485-03-16T17:28:00", "local-mean", -365.393959),
            ("1485-03-16T17:34:05.393959", "local-mean", 0.0),
            ("1485-03-16T17:28:30", "local-apparent", 30.0),
        ):
            with self.subTest(date_time=date_time, scale=scale):
                comparison = {"dateTime": date_time, "scale": scale}
                status, chart = self._post(
                    "chart", {**payload, "historicalComparison": comparison}
                )
                self.assertEqual(status, HTTPStatus.OK, chart)
                self.assertEqual(chart["historical"], primary["historical"])
                self.assertEqual(chart["longitudes"], primary["longitudes"])
                sensitivity = chart["timingSensitivity"]
                self.assertEqual(
                    sensitivity["alternatives"], primary["timingSensitivity"]["alternatives"]
                )
                recorded = sensitivity["recordedTime"]
                self.assertEqual(recorded["status"], "calculated")
                self.assertEqual(recorded["dateTime"], date_time)
                self.assertEqual(recorded["scale"], scale)
                self.assertAlmostEqual(
                    recorded["ut1OffsetSeconds"], offset, delta=1e-6 if offset == 0 else 0.01
                )
                status, reference = self._post(
                    "chart", {**payload, "historical": {**birth, **comparison}}
                )
                self.assertEqual(status, HTTPStatus.OK, reference)
                for field in fields:
                    self.assertEqual(recorded[field], reference[field], field)

                if offset < 0:
                    self.assertLess(primary["derivedPointLongitudes"][lilith], primary["houseCusps"][1])
                    self.assertGreater(recorded["derivedPointLongitudes"][lilith], recorded["houseCusps"][1])
                if offset == 0:
                    self.assertAlmostEqual(recorded["ascendant"], primary["ascendant"], places=7)
                    self.assertAlmostEqual(
                        recorded["longitudes"]["Moon"], primary["longitudes"]["Moon"], places=7
                    )

    def test_historical_recorded_time_comparison_validates_without_discarding_valid_chart(self):
        payload = {
            "historical": {"dateTime": "1485-03-16T17:28", "calendar": "julian", "scale": "ut1"},
            "latitude": 49.45,
            "longitude": 11 + 5 / 60,
            "houseSystem": "placidus",
        }
        for comparison in (
            None,
            [],
            {"dateTime": "1485-03-16T17:29"},
            {"dateTime": "1485-03-16T17:29", "scale": "utc"},
            {"dateTime": "1485-02-30T17:29", "scale": "local-apparent"},
            {"dateTime": "1485-03-16T17:29", "scale": "ut1", "calendar": "gregorian"},
        ):
            with self.subTest(comparison=comparison):
                status, error = self._post(
                    "chart", {**payload, "historicalComparison": comparison}
                )
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], "invalid_historical_comparison")

        comparison = {"dateTime": "-3000-01-01T12:00", "scale": "tt"}
        status, chart = self._post("chart", {**payload, "historicalComparison": comparison})
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(chart["historical"]["dateTime"], payload["historical"]["dateTime"])
        self.assertEqual(len(chart["houseCusps"]), 12)
        recorded = chart["timingSensitivity"]["recordedTime"]
        self.assertEqual(recorded["status"], "unavailable")
        self.assertEqual(recorded["code"], "date_out_of_range")
        self.assertEqual({key: recorded[key] for key in comparison}, comparison)

    def test_historical_time_window_samples_the_recorded_clock_across_julian_midnight(self):
        birth = {
            "dateTime": "1700-02-28T23:59:30",
            "calendar": "julian",
            "scale": "local-apparent",
        }
        payload = {
            "historical": birth,
            "latitude": 51.5,
            "longitude": -0.1,
            "houseSystem": "placidus",
            "lunarNodes": "mean",
            "derivedPoints": ["part-of-fortune"],
        }
        status, chart = self._post("chart", {
            **payload, "historicalTimeWindow": {"earlierMinutes": 1.5, "laterMinutes": 1.5},
        })
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(chart["historical"]["dateTime"], birth["dateTime"])
        window = chart["timingSensitivity"]["timeWindow"]
        self.assertEqual(window["maxSampleSpacingSeconds"], 45)
        self.assertEqual([item["offsetSeconds"] for item in window["samples"]], [-90, -45, 0, 45, 90])
        zero = window["samples"][2]
        self.assertEqual(zero["ut1OffsetSeconds"], 0)
        for field in ("houseCusps", "longitudes", "lunarNodes", "derivedPointLongitudes"):
            self.assertEqual(zero[field], chart[field])
        status, after = self._post("chart", {
            **payload, "historical": {**birth, "dateTime": "1700-02-29T00:01:00"},
        })
        self.assertEqual(status, HTTPStatus.OK, after)
        self.assertNotIn("timeWindow", after["timingSensitivity"])
        end_sample = window["samples"][-1]
        self.assertEqual(end_sample["status"], "calculated")
        self.assertEqual(end_sample["scale"], birth["scale"])
        self.assertAlmostEqual(end_sample["ascendant"], after["ascendant"], places=7)
        self.assertAlmostEqual(end_sample["longitudes"]["Moon"], after["longitudes"]["Moon"], places=7)

    def test_historical_time_window_validates_and_caps_the_sample_count(self):
        payload = {
            "historical": {"dateTime": "1715-04-22T09:09:03", "calendar": "julian", "scale": "tt"},
            "latitude": 51.5, "longitude": -0.1, "houseSystem": "equal",
        }
        for window in (
            None, [], {"earlierMinutes": 5}, {"earlierMinutes": 0, "laterMinutes": 0},
            {"earlierMinutes": True, "laterMinutes": 5},
            {"earlierMinutes": 1, "laterMinutes": 720.01},
            {"earlierMinutes": -1, "laterMinutes": 2},
        ):
            with self.subTest(window=window):
                status, error = self._post("chart", {**payload, "historicalTimeWindow": window})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], "invalid_historical_time_window")

        status, chart = self._post("chart", {
            **payload, "historicalTimeWindow": {"earlierMinutes": 720, "laterMinutes": 720},
        })
        self.assertEqual(status, HTTPStatus.OK, chart)
        window = chart["timingSensitivity"]["timeWindow"]
        offsets = [sample["offsetSeconds"] for sample in window["samples"]]
        self.assertEqual((offsets[0], offsets[-1]), (-43200, 43200))
        self.assertEqual(offsets.count(0), 1)
        self.assertEqual(len(offsets), 22)
        self.assertEqual(offsets, sorted(set(offsets)))
        self.assertAlmostEqual(
            max(second - first for first, second in zip(offsets, offsets[1:])),
            window["maxSampleSpacingSeconds"],
            places=6,
        )

    def test_refinement_samples_only_the_requested_interval_in_the_recorded_clock(self):
        birth = {"dateTime": "1715-04-22T09:09:03", "calendar": "julian", "scale": "local-apparent"}
        options = {"latitude": 51.51438383581459, "longitude": -0.1092168657445023, "houseSystem": "placidus"}
        status, result = self._post("chart", {
            **options,
            "historical": birth,
            "historicalTimeWindow": {"earlierMinutes": 0.5, "laterMinutes": 0.5},
            "historicalTimeWindowRefinement": {"startOffsetSeconds": 20, "endOffsetSeconds": 30},
        })
        self.assertEqual(status, HTTPStatus.OK, result)
        self.assertEqual(result["historical"]["dateTime"], birth["dateTime"])
        study = result["timingSensitivity"]["timeWindow"]
        self.assertEqual((study["earlierMinutes"], study["laterMinutes"]), (0.5, 0.5))
        self.assertEqual(study["maxSampleSpacingSeconds"], 1)
        self.assertEqual([sample["offsetSeconds"] for sample in study["samples"]], list(range(20, 31)))
        status, reference = self._post("chart", {
            **options, "historical": {**birth, "dateTime": "1715-04-22T09:09:33"},
        })
        self.assertEqual(status, HTTPStatus.OK, reference)
        end = study["samples"][-1]
        self.assertEqual(end["scale"], birth["scale"])
        self.assertAlmostEqual(end["ascendant"], reference["ascendant"], places=7)
        self.assertAlmostEqual(end["longitudes"]["Moon"], reference["longitudes"]["Moon"], places=7)

    def test_refinement_rejects_requests_outside_the_original_time_window(self):
        options = {
            "historical": {"dateTime": "1715-04-22T09:09:03", "calendar": "julian", "scale": "tt"},
            "latitude": 51.5, "longitude": -0.1, "houseSystem": "equal",
        }
        status, error = self._post("chart", {
            **options,
            "historicalTimeWindowRefinement": {"startOffsetSeconds": 0, "endOffsetSeconds": 1},
        })
        self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
        self.assertEqual(error["code"], "invalid_historical_time_window_refinement")
        for interval in (
            None,
            {"startOffsetSeconds": -61, "endOffsetSeconds": 0},
            {"startOffsetSeconds": 0, "endOffsetSeconds": 61},
            {"startOffsetSeconds": 12, "endOffsetSeconds": 3},
            {"startOffsetSeconds": 0, "endOffsetSeconds": 0},
            {"startOffsetSeconds": False, "endOffsetSeconds": 5},
        ):
            with self.subTest(interval=interval):
                status, error = self._post("chart", {
                    **options,
                    "historicalTimeWindow": {"earlierMinutes": 1, "laterMinutes": 1},
                    "historicalTimeWindowRefinement": interval,
                })
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
                self.assertEqual(error["code"], "invalid_historical_time_window_refinement")

    @skipUnless(
        os.environ.get("CHART_EPHEMERIS_EXTENDED_HISTORICAL_KERNEL"),
        "Provide the extended DE441 kernel to test an incomplete time window.",
    )
    def test_historical_time_window_keeps_primary_if_sample_is_outside_coverage(self):
        status, chart = self._post("chart", {
            "historical": {"dateTime": "-1999-01-01T00:00:30", "calendar": "gregorian", "scale": "tt"},
            "latitude": 40, "longitude": 0, "houseSystem": "equal",
            "historicalTimeWindow": {"earlierMinutes": 1, "laterMinutes": 0},
        })
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(len(chart["houseCusps"]), 12)
        unavailable, primary = chart["timingSensitivity"]["timeWindow"]["samples"]
        self.assertEqual(unavailable["offsetSeconds"], -60)
        self.assertEqual(unavailable["status"], "unavailable")
        self.assertEqual(unavailable["code"], "date_out_of_range")
        self.assertEqual(primary["status"], "calculated")
        self.assertEqual(primary["ascendant"], chart["ascendant"])

    @skipUnless(
        os.environ.get("CHART_EPHEMERIS_EXTENDED_HISTORICAL_KERNEL"),
        "Provide the extended DE441 kernel to test its early local-apparent boundary.",
    )
    def test_local_apparent_uses_an_in_range_seed_at_the_early_de441_boundary(self):
        options = {"latitude": 40, "longitude": 0, "houseSystem": "equal"}
        birth = {
            "dateTime": "-2000-12-31T10:45",
            "calendar": "gregorian",
            "scale": "local-apparent",
        }
        status, chart = self._post("chart", {**options, "historical": birth})
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(chart["kernel"]["profile"], DE441_EXTENDED_PROFILE)
        mean = next(
            row
            for row in chart["timingSensitivity"]["alternatives"]
            if row["scale"] == "local-mean"
        )
        self.assertEqual(
            (mean["status"], mean["code"]), ("unavailable", "date_out_of_range")
        )
        earlier = {**birth, "dateTime": "-2000-12-31T10:30"}
        status, error = self._post("chart", {**options, "historical": earlier})
        self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY)
        self.assertEqual(error["code"], "date_out_of_range")

    @skipUnless(
        os.environ.get("CHART_EPHEMERIS_EXTENDED_HISTORICAL_KERNEL"),
        "Provide the extended DE441 kernel to test combined historical timing alternatives.",
    )
    def test_combined_local_clock_and_delta_t_model_when_both_differ(self):
        birth = {
            "dateTime": "-1999-04-01T12:00",
            "calendar": "gregorian",
            "scale": "local-apparent",
        }
        options = {"latitude": 40, "longitude": 0, "houseSystem": "whole-sign"}
        status, chart = self._post("chart", {**options, "historical": birth})
        self.assertEqual(status, HTTPStatus.OK, chart)
        alternatives = {
            (item["scale"], item["deltaTModel"]): item
            for item in chart["timingSensitivity"]["alternatives"]
        }
        self.assertEqual(
            set(alternatives),
            {
                ("local-mean", "de441-adjusted"),
                ("local-apparent", "ancient-compatibility"),
                ("local-mean", "ancient-compatibility"),
            },
        )
        comparison = alternatives["local-mean", "ancient-compatibility"]
        self.assertEqual(comparison["status"], "calculated")
        self.assertAlmostEqual(comparison["ut1OffsetSeconds"], -94.987, places=2)
        status, selected = self._post(
            "chart",
            {
                **options,
                "historical": {**birth, "scale": "local-mean"},
                "deltaTModel": "ancient-compatibility",
            },
        )
        self.assertEqual(status, HTTPStatus.OK, selected)
        self.assertEqual(comparison["ascendant"], selected["ascendant"])
        self.assertEqual(comparison["houseCusps"], selected["houseCusps"])

    def test_shared_clock_preserves_subsecond_handoff_and_cusp_continuity(self):
        payload = {"latitude": 40, "longitude": 0, "houseSystem": "placidus"}
        boundaries = (
            ("tt", "1549-12-31T23:59:59.999999", "1550-01-01T00:00:00"),
            # The adjusted clock places the TT cutoff between these UT1 microseconds.
            ("ut1", "1549-12-31T23:56:41.978508", "1549-12-31T23:56:41.978509"),
        )
        for frame, model, (scale, before, after) in product(
            ("standard", "vondrak"), ("de441-adjusted", "ancient-compatibility"), boundaries
        ):
            with self.subTest(eclipticFrame=frame, deltaTModel=model, scale=scale):
                options = {**payload, "eclipticFrame": frame}
                charts = []
                for date_time, name in ((before, "DE441"), (after, "DE440")):
                    birth = {"dateTime": date_time, "calendar": "gregorian", "scale": scale}
                    status, chart = self._post(
                        "chart", {**options, "historical": birth, "deltaTModel": model}
                    )
                    self.assertEqual(status, HTTPStatus.OK, chart)
                    self.assertEqual(chart["kernel"]["name"], name)
                    self.assertEqual(chart["deltaTModel"], model)
                    self.assertEqual(chart["eclipticFrame"], frame)
                    self.assertEqual(chart["timingSensitivity"]["alternatives"], [])
                    charts.append(chart)
                    if scale == "ut1":
                        instant = date_time + "Z"
                        status, civil = self._post("chart", {**options, "instant": instant})
                        self.assertEqual(status, HTTPStatus.OK, civil)
                        self.assertEqual(civil["instant"], instant)
                        self.assertEqual(civil["timePolicy"], "civil-time-as-ut1")
                        self.assertEqual(civil["deltaTModel"], "de441-adjusted")
                        for key in (
                            "kernel", "deltaTSeconds", "houseCusps", "eclipticFrame"
                        ):
                            self.assertEqual(civil[key], chart[key], key)
                self.assertAlmostEqual(
                    charts[0]["deltaTSeconds"], charts[1]["deltaTSeconds"], places=7
                )
                for first, second in zip(
                    charts[0]["houseCusps"], charts[1]["houseCusps"], strict=True
                ):
                    self.assertLess(abs((second - first + 180) % 360 - 180) * 3600, 0.001)

    def test_historical_input_validation_and_range(self):
        payload = {"latitude": 40, "longitude": 0, "houseSystem": "porphyry"}
        leap_day = {"dateTime": "1500-02-29T12:00", "calendar": "julian", "scale": "ut1"}
        status, chart = self._post("chart", {**payload, "historical": leap_day})
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(chart["timePolicy"], "historical-ut1")
        for extra, code in (
            ({"historical": {**leap_day, "calendar": "gregorian"}}, "invalid_historical_time"),
            ({"historical": leap_day, "instant": "1500-02-28T12:00:00Z"}, "invalid_historical_time"),
            ({"historical": {**leap_day, "scale": "utc"}}, "invalid_historical_time"),
            ({"historical": {**leap_day, "dateTime": "-2001-01-01T12:00"}}, "date_out_of_range"),
            ({"historical": leap_day, "deltaTModel": "default"}, "invalid_delta_t_model"),
            ({"historical": leap_day, "deltaTModel": None}, "invalid_delta_t_model"),
            ({"historical": leap_day, "deltaTModel": ["de441-adjusted"]}, "invalid_delta_t_model"),
        ):
            with self.subTest(extra=extra):
                status, error = self._post("chart", {**payload, **extra})
                self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY, error)
                self.assertEqual(error["code"], code)

    def test_extended_profile_start_boundary_and_legacy_fallback(self):
        payload = {"latitude": 19.826, "longitude": -155.47, "houseSystem": "placidus"}
        # These TT microseconds bracket the profile's exact JD 990940.5 TDB start.
        for date_time, in_range in (
            ("-2000-12-31T23:59:59.998329", False),
            ("-2000-12-31T23:59:59.998330", True),
            ("-1999-01-01T00:00", True),
        ):
            with self.subTest(date_time=date_time):
                birth = {"dateTime": date_time, "calendar": "gregorian", "scale": "tt"}
                status, chart = self._post("chart", {**payload, "historical": birth})
                if in_range and self.historical_profile == DE441_EXTENDED_PROFILE:
                    self.assertEqual(status, HTTPStatus.OK, chart)
                    self.assertEqual(chart["kernel"]["profile"], DE441_EXTENDED_PROFILE)
                else:
                    self.assertEqual(status, HTTPStatus.UNPROCESSABLE_ENTITY, chart)
                    self.assertEqual(chart["code"], "date_out_of_range")

    @skipUnless(
        os.environ.get("CHART_EPHEMERIS_EXTENDED_HISTORICAL_KERNEL"),
        "Provide the extended DE441 kernel to compare chart options at 2000 BCE.",
    )
    def test_2000_bce_clock_and_frame_are_independent_at_matched_tt(self):
        payload = {"latitude": 19.826, "longitude": -155.47, "houseSystem": "placidus"}
        models = ("de441-adjusted", "ancient-compatibility")
        for scale in ("tt", "ut1"):
            birth = {"dateTime": "-1999-01-01T12:00", "calendar": "gregorian", "scale": scale}
            chart_input = {**payload, "historical": birth}
            charts = {}
            for frame, model in product(("standard", "vondrak"), models):
                status, chart = self._post(
                    "chart", {**chart_input, "eclipticFrame": frame, "deltaTModel": model}
                )
                self.assertEqual(status, HTTPStatus.OK, chart)
                self.assertEqual(chart["eclipticFrame"], frame)
                self.assertEqual(chart["deltaTModel"], model)
                self.assertEqual(chart["kernel"]["profile"], DE441_EXTENDED_PROFILE)
                charts[frame, model] = chart
            standard = charts["standard", models[0]]
            self.assertEqual(self._post("chart", chart_input), (HTTPStatus.OK, standard))
            self.assertNotEqual(
                standard["longitudes"]["Moon"], charts["vondrak", models[0]]["longitudes"]["Moon"]
            )
            for frame in ("standard", "vondrak"):
                adjusted, compatible = (charts[frame, model] for model in models)
                self.assertGreater(adjusted["deltaTSeconds"] - compatible["deltaTSeconds"], 1200)
                if scale == "tt":
                    self.assertEqual(adjusted["longitudes"], compatible["longitudes"])
                    self.assertGreater(abs(adjusted["ascendant"] - compatible["ascendant"]), 1)
                else:
                    self.assertNotEqual(adjusted["longitudes"]["Moon"], compatible["longitudes"]["Moon"])
                [scenario] = adjusted["timingSensitivity"]["alternatives"]
                self.assertEqual(scenario["scale"], scale)
                self.assertEqual(scenario["deltaTModel"], models[1])
                self.assertEqual(scenario["ascendant"], compatible["ascendant"])
                self.assertEqual(scenario["longitudes"], compatible["longitudes"])
                if scale == "ut1":
                    self.assertEqual(scenario["ut1OffsetSeconds"], 0.0)
                else:
                    self.assertGreater(abs(scenario["ut1OffsetSeconds"]), 1200)


@skipUnless(
    os.environ.get("CHART_EPHEMERIS_KERNEL") and os.environ.get("CHART_EPHEMERIS_ASTEROID_DIR"),
    "Provide the pinned DE440 and asteroid BSP files to exercise their HTTP output.",
)
class ConfiguredAsteroidServiceTest(RunningChartServiceTest):
    @classmethod
    def setUpClass(cls):
        cls.asteroid_paths = _asteroid_kernel_paths(os.environ["CHART_EPHEMERIS_ASTEROID_DIR"])
        super().setUpClass()

    def test_historical_solar_time_probe_skips_out_of_range_asteroid_kernels(self):
        status, chart = self._post(
            "chart",
            {
                "historical": {
                    "dateTime": "1600-02-29T12:00",
                    "calendar": "julian",
                    "scale": "local-mean",
                },
                "latitude": 40,
                "longitude": 5,
                "houseSystem": "equal",
                "asteroids": ["Ceres"],
            },
        )
        self.assertEqual(status, HTTPStatus.OK, chart)
        self.assertEqual(chart["kernel"]["name"], "DE440")
        [alternative] = chart["timingSensitivity"]["alternatives"]
        self.assertEqual(alternative["scale"], "local-apparent")
        self.assertEqual(alternative["status"], "calculated")
        self.assertEqual(alternative["unavailableAsteroids"], ["Ceres"])

    def test_natal_asteroids_match_the_engine_and_are_optional(self):
        instant = "2000-01-15T19:00:00Z"
        names = ["Pallas", "Juno"]
        if "Chiron" in self.asteroid_paths:
            self.assertEqual(
                self.engine.asteroid_kernel_sha256["Chiron"],
                "2442d473e24d25b423141174db6d9af9a28a0d48ff7d1a4efc6320bea5efbe13",
            )
            names.append("Chiron")
        payload = {"instant": instant, "latitude": 40, "longitude": 0, "houseSystem": "equal"}
        status, chart = self._post("chart", {**payload, "asteroids": names})
        self.assertEqual(status, HTTPStatus.OK)
        epoch = UTC_TIMESCALE.from_datetime(datetime.fromisoformat(instant))
        reference = self.engine.calculate_julian_date(
            float(epoch.whole),
            40,
            0,
            scale="tt",
            fraction=float(epoch.tt_fraction),
            house_system="equal",
            asteroid_names=names,
            include_speeds=True,
        )
        self.assertEqual(
            chart.pop("asteroids"),
            {
                name: {
                    "longitude": reference.asteroid_longitudes[name],
                    "speed": reference.asteroid_longitude_speeds[name],
                }
                for name in names
            },
        )
        self.assertEqual(chart.pop("unavailableAsteroids"), [])
        self.assertEqual(self._post("chart", payload), (status, chart))

        status, earlier = self._post(
            "chart", {**payload, "instant": "1800-01-01T12:00:00Z", "asteroids": names}
        )
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(earlier["asteroids"], {})
        self.assertEqual(earlier["unavailableAsteroids"], names)
        self.assertEqual(len(earlier["longitudes"]), 10)

    def test_batch_matches_geometric_longitudes_at_each_sample_instant(self):
        start = "2000-01-15T19:00:00Z"
        payload = {"start": start, "stepHours": 6, "count": 3}
        status, batch = self._post("asteroid-positions", payload)
        self.assertEqual(status, HTTPStatus.OK)
        positions = batch.pop("positions")
        self.assertEqual(batch, payload)
        self.assertEqual(set(positions), set(ASTEROID_KERNEL_SHA256))
        for index in range(3):
            instant = datetime.fromisoformat(start) + timedelta(hours=6 * index)
            epoch = UTC_TIMESCALE.from_datetime(instant)
            reference = self.engine.calculate_julian_date(
                float(epoch.whole),
                0,
                0,
                scale="tt",
                fraction=float(epoch.tt_fraction),
                position_mode="geometric",
            )
            for name, samples in positions.items():
                self.assertEqual(len(samples), 3)
                x, y, z = samples[index]
                self.assertTrue(all(map(isfinite, (x, y, z))))
                self.assertAlmostEqual(
                    degrees(atan2(y, x)) % 360, reference.asteroid_longitudes[name], places=10
                )

    def test_batch_handles_individual_historical_coverage_misses(self):
        status, batch = self._post(
            "asteroid-positions",
            {"start": "1899-12-14T12:00:00Z", "stepHours": 24, "count": 2},
        )
        self.assertEqual(status, HTTPStatus.OK)
        self.assertEqual(set(batch["positions"]), set(ASTEROID_KERNEL_SHA256))
        for before, after in batch["positions"].values():
            self.assertIsNone(before)
            self.assertEqual(len(after), 3)
