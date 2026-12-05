"""Build the bundled city catalog from the GeoNames cities500 snapshot."""

import argparse
import gzip
import json
import unicodedata
from pathlib import Path
from zipfile import ZipFile


def search_key(name: str) -> str:
    letters = (
        char if char.isalnum() else " "
        for char in unicodedata.normalize("NFKD", name.lower())
        if not unicodedata.category(char).startswith("M")
    )
    return " ".join("".join(letters).split())


def lookup(path: Path) -> dict:
    rows = (line.split("\t") for line in path.read_text(encoding="utf-8").splitlines())
    return {row[0]: row[1:3] for row in rows if len(row) == 4}


def build(source: Path) -> dict:
    countries = {}
    for line in (source / "countryInfo.txt").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            row = line.split("\t")
            countries[row[0]] = row[4]
    regions = lookup(source / "admin1CodesASCII.txt")
    districts = lookup(source / "admin2Codes.txt")
    cities = []
    with ZipFile(source / "cities500.zip") as archive, archive.open("cities500.txt") as rows:
        for line in rows:
            row = line.decode("utf-8").rstrip("\n").split("\t")
            country = row[8]
            if row[6] != "P" or row[7] in {"PPLH", "PPLQ", "PPLW"} or not row[17] or country not in countries:
                continue
            names = dict.fromkeys(search_key(name) for name in (row[1], row[2], *row[3].split(",")))
            names.pop("", None)
            if not names:
                continue
            region = f"{country}.{row[10]}"
            district = f"{region}.{row[11]}"
            cities.append([
                int(row[0]), row[1], float(row[4]), float(row[5]), row[17],
                int(row[14]), region, district if district in districts else "",
                "\t" + "\t".join(names) + "\t",
            ])
    return {
        "countries": countries,
        "regions": regions,
        "districts": {key: districts[key] for key in sorted({city[7] for city in cities} - {""})},
        "cities": cities,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("geonames_directory", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    catalog = build(args.geonames_directory)
    data = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode()
    args.output.write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    print(f"{len(catalog['cities']):,} places")


if __name__ == "__main__":
    main()
