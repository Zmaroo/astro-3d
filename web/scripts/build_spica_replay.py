#!/usr/bin/env python3
"""Export the chart-ephemeris Spica graze benchmark as a compact Astro-3D replay."""

from __future__ import annotations

import argparse
import json
import sys
from contextlib import closing
from datetime import datetime, timedelta
from importlib.metadata import version
from pathlib import Path

import numpy as np
import spiceypy
from skyfield.api import load_file


STEP_SECONDS = 0.05
BENCHMARK_DATE = "2026-12-03"
SITES = {"dunham1": "Dunham 1", "dunham2": "Dunham 2"}
MODEL_KEYS = {"sphere": "spherical", "terrain": "lola_terrain"}


def seconds_since(utc, start):
    return (datetime.fromisoformat(utc) - start).total_seconds()


def predicted_contacts(model, start):
    pairs = {item["predicted_contact"]: item for item in model["paired_contacts"]}
    return [
        {
            "kind": contact["kind"],
            "seconds": seconds_since(contact["utc"], start),
            "observedId": pairs.get(contact["id"], {}).get("observed_event"),
            "residualSeconds": pairs.get(contact["id"], {}).get("predicted_minus_observed_s"),
        }
        for contact in model["predicted_contacts"]
    ]


def export(args):
    # Run the original benchmark functions from the pinned Chart Ephemeris checkout.
    sys.path.insert(0, str(args.provenance / "tools"))
    from benchmark_spica_graze import (  # noqa: PLC0415
        DE440_SHA256,
        WINDOW_S,
        LunarTerrain,
        Occultation,
        build_clock,
        catalog_star,
        verify,
    )

    evidence = args.provenance / "evidence" / BENCHMARK_DATE

    def read(name):
        return json.loads((evidence / f"spica-graze-2024-{name}.json").read_text())

    report = read("ldem128")
    for source in ("observations", "references", "geoid"):
        item = report["inputs"][source]
        verify(evidence / item["file"], item["sha256"])

    observations = read("observations")
    references = read("reference-inputs")
    geoid = read("geoid")
    lola_reference = references["lola_terrain_products"]["ldem_128.img"]
    lunar_reference = references["lunar_orientation"]
    for filename, expected_hash in (
        (args.de440, DE440_SHA256),
        (args.lunar_pck, lunar_reference["binary_pck"]["sha256"]),
        (args.lunar_fk, lunar_reference["frame_kernel"]["sha256"]),
        (args.terrain, lola_reference["image"]["sha256"]),
        (args.terrain_label, lola_reference["label"]["sha256"]),
    ):
        verify(filename, expected_hash)

    date = observations["date_utc"]
    epoch = datetime.fromisoformat(date + "T00:00:00+00:00")
    start = epoch + timedelta(seconds=WINDOW_S[0])
    duration = WINDOW_S[1] - WINDOW_S[0]
    utc_grid = np.linspace(*WINDOW_S, round(duration / STEP_SECONDS) + 1)
    clock, whole, fraction = build_clock(date, references["earth_orientation"])
    star = catalog_star(references["astrometry"])
    lola = LunarTerrain(args.terrain, args.terrain_label)
    terrain_step = report["settings"]["fine_terrain_step_km"]

    sites = []
    with (
        closing(load_file(str(args.de440))) as kernel,
        spiceypy.KernelPool([str(args.lunar_pck), str(args.lunar_fk)]),
    ):
        for site, prediction in zip(observations["sites"], report["sites"], strict=True):
            site_id = site["id"]
            if site_id != prediction["site_id"]:
                raise ValueError("Site does not match its benchmark report.")
            height = site["reported_elevation_m"] + geoid["undulation_m"][site_id]
            graze = Occultation(kernel, clock, whole, fraction, site, height, star)
            curves = {
                "sphere": graze.clearance(utc_grid),
                "terrain": graze.clearance(utc_grid, terrain=lola, terrain_step_km=terrain_step),
            }
            for model, key in MODEL_KEYS.items():
                curve = curves[model]
                if not np.isfinite(curve).all() or curve[0] <= 0 or curve[-1] <= 0:
                    raise ValueError(f"{site_id} {model} requires finite clearance and visible endpoints.")
                crossings = np.flatnonzero((curve[1:] < 0) != (curve[:-1] < 0))
                contacts = predicted_contacts(prediction[key], start)
                if len(crossings) != len(contacts):
                    raise ValueError(f"{site_id} {model} has a different number of sampled contacts.")
                for index, contact in zip(crossings, contacts, strict=True):
                    before = utc_grid[index] - WINDOW_S[0]
                    after = utc_grid[index + 1] - WINDOW_S[0]
                    tolerance = report["settings"]["zero_crossing_tolerance_s"]
                    kind = "D" if curve[index] >= 0 else "R"
                    if contact["kind"] != kind or not before - tolerance <= contact["seconds"] <= after + tolerance:
                        raise ValueError(f"{site_id} {model} contact falls outside its sampled crossing.")
            sites.append(
                {
                    "id": site_id,
                    "name": SITES[site_id],
                    "latitudeDeg": site["latitude_deg"],
                    "longitudeDeg": site["longitude_east_deg"],
                    "observedContacts": [
                        {
                            "id": event["source_event"],
                            "kind": event["kind"],
                            "seconds": seconds_since(event["utc"], start),
                            "lower95Seconds": event["lower_95_s"],
                            "upper95Seconds": event["upper_95_s"],
                        }
                        for event in site["contacts"]
                    ],
                    "models": {
                        model: {
                            "contacts": predicted_contacts(prediction[key], start),
                            "clearanceMeters": np.round(curves[model] * 1000, 2).tolist(),
                            "rmsResidualSeconds": prediction[key]["matched_residual_s"]["rms"],
                        }
                        for model, key in MODEL_KEYS.items()
                    },
                }
            )

    replay = {
        "epochUtc": start.isoformat().replace("+00:00", "Z"),
        "durationSeconds": duration,
        "sampleStepSeconds": STEP_SECONDS,
        "sites": sites,
    }

    dependencies = ("numpy", "skyfield", "jplephem", "spiceypy")
    print(", ".join(f"{name} {version(name)}" for name in dependencies))
    args.output.write_text(json.dumps(replay, separators=(",", ":"), allow_nan=False) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("provenance", "de440", "lunar-pck", "lunar-fk", "terrain", "terrain-label"):
        parser.add_argument(f"--{name}", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    export(parser.parse_args())


if __name__ == "__main__":
    main()
