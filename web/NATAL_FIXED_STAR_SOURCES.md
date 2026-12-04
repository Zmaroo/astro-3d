# Natal fixed-star catalog

Astro-3D asks Chart Ephemeris v0.25.1 for apparent geocentric stellar positions. It accepts eight star names. The service uses the configured catalog for the same zodiac, ecliptic frame, and birth time as the rest of the chart. The local research fixture comes from the Hipparcos Main Catalogue at epoch J1991.25. It uses the source parallaxes and proper motions, with radial velocities set to zero as a baseline. For ancient dates, those inputs extrapolate the catalog astrometry, including for binary systems such as Sirius and Polaris. [Chart Ephemeris fixed-star methods and benchmarks](https://github.com/Zmaroo/chart-ephemeris/blob/v0.25.1/ephemeris-provenance/README.md#bright-star-catalog)

| Name | Hipparcos ID |
| --- | ---: |
| Regulus | 49669 |
| Aldebaran | 21421 |
| Antares | 80763 |
| Spica | 65474 |
| Sirius | 32349 |
| Fomalhaut | 113368 |
| Polaris | 11767 |
| Arcturus | 69673 |

The service accepts a separately supplied catalog with astrometry you have permission to use. The research catalog is external to the app. CDS lists the Hipparcos I/239 data as CC BY-NC 3.0 IGO. The ESA archive directs users to request a license before commercial use. [CDS catalog record](https://cdsarc.cds.unistra.fr/viz-bin/Cat?cat=I%2F239) · [ESA archive terms](https://www.cosmos.esa.int/web/esdc/terms-and-conditions)

To reproduce the local research input, run the importer from the Chart Ephemeris checkout against its retained VizieR TSV. Start Astro-3D’s Python service from the `web` directory with the generated path.

```sh
python ephemeris-provenance/tools/prepare_fixed_star_catalog.py \
  --input ephemeris-provenance/evidence/2026-12-03/fixed-stars-hipparcos.tsv \
  --output /path/to/fixed-stars-bright.json
```

```sh
CHART_EPHEMERIS_KERNEL=/path/to/de440.bsp \
CHART_EPHEMERIS_FIXED_STAR_CATALOG=/path/to/fixed-stars-bright.json \
.venv/bin/python -m ephemeris_service.server
```

| Research file | SHA-256 |
| --- | --- |
| [VizieR source TSV](https://github.com/Zmaroo/chart-ephemeris/blob/0b6d3e4eed172f827497887a0d8a96da0db3fcd8/ephemeris-provenance/evidence/2026-12-03/fixed-stars-hipparcos.tsv) | `50c59de74dad698879b829eb1d1c93a0f2555abf6679e5fe99cf2ffc8fd4fb95` |
| `fixed-stars-bright.json` | `1f52434da376343c0344a05f641288969c441b510ec30657a0cab00f39b771d5` |

The API returns the catalog fingerprint as `fixedStarCatalogSha256` when it calculates at least one selected star. At April 12, 2024, 12:00 UTC, DE440 returned all eight stars and an apparent longitude rate below zero for Mercury. At April 12, 2000 BCE, 12:00 UT1 in the proleptic Gregorian calendar, DE441 returned all eight under both historical clocks. An additional 76 chart requests in the tropical and Fagan–Bradley zodiacs from 2000 BCE through 2100 returned all eight stars and ten planetary longitude rates.
