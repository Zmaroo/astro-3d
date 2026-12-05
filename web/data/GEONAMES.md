# Birthplace catalog

The birthplace search bundles an adapted GeoNames extract containing 237,525 populated places with coordinates and IANA time zones. GeoNames provides the data under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The city points are geographic references. Users can enter the coordinates of a specific birth site. [GeoNames](https://www.geonames.org/) · [Gazetteer schema and coverage](https://download.geonames.org/export/dump/readme.txt)

The build selects current populated-place records with a country and time zone, retains the WGS84 point and place names, joins regional and district labels, and normalizes aliases for search without accents. The runtime also recognizes Canada Post's province and territory abbreviations. [Canada Post addressing guidelines](https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/symbols-and-abbreviations.page)

Source files retrieved December 5, 2026, from the [GeoNames download directory](https://download.geonames.org/export/dump/).

| Input | SHA-256 |
| --- | --- |
| `cities500.zip` | `0a17ee5b1871e115ea18b50e20eb7c75f0180947c5a80a8b1dcb1d9f142bd07a` |
| `admin1CodesASCII.txt` | `2e4867f5397acb056ea26377601b57af37cb4c81399770225018e9e439e91ad3` |
| `admin2Codes.txt` | `7777f97cd30112d82330156b68a68fdf5dcc9be5ec4e410577776b7486e4a7da` |
| `countryInfo.txt` | `79f8f59ea01cbb40438bf1856dd6c2ff201f03f8fc72d0530b2646aaf603ef04` |

From `web`, rebuild using the four source files in one directory.

```sh
python3 scripts/build_birthplace_catalog.py /path/to/geonames data/geonames-cities.json.gz
shasum -a 256 data/geonames-cities.json.gz
```

The shipped gzip has SHA-256 `95fe61a5a8ba93a5d2d285bd248fc40d4fede8af559ee45c292a2967a342b5da`, built with Python 3.15.0 and zlib 1.2.12. The catalog is loaded by the Next.js server on the first city search.
