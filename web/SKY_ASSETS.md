# Milky Way and Hubble observation sources

## All-sky map

The background uses NASA Goddard Scientific Visualization Studio’s [Deep Star Maps 2020, visualization 4851](https://science.nasa.gov/svs/deep-star-maps-2020/), by Ernie Wright (USRA), with technical support from Laurence Schuler and Ian Jones. It plots cataloged stars from Hipparcos-2, Tycho-2, and Gaia DR2 (Gaia team/ESA), among other catalogs. [NASA SVS reuse terms](https://science.nasa.gov/svs/svs-help/)

The celestial asset uses plate carrée in ICRF/J2000 right ascension and declination. Right ascension increases to the left from 0h at the center. The renderer mirrors the texture horizontally for Three.js UVs and rotates it and the Hubble markers together. The scene batch supplies the same ICRS-to-ecliptic-of-date rotation used for the geometric planet vectors. Astro-3D interpolates the two endpoints across the five-day batch. Browser-only mode, and an older service that supplies positions without frame data, use the mean J2000 ecliptic orientation. The stellar backdrop represents a fixed catalog sky and does not propagate individual stellar proper motions.

## Hubble products

Coordinates in the [observation catalog](src/lib/skyObservations.ts) use the field centers published on the linked ESA/Hubble image pages. The two Pillars of Creation views share the visible image’s marker. Each image’s full credit appears next to it in the app. [ESA/Hubble CC BY 4.0 terms](https://esahubble.org/public/copyright/)

| Hubble release product | Observations and instrument | Observation archive |
| --- | --- | --- |
| [heic1501a](https://esahubble.org/images/heic1501a/), Pillars visible | September 2014, program 13926, WFC3/UVIS, F502N, F657N, F673N | [MAST M16](https://archive.stsci.edu/prepds/heritage/m16/) |
| [heic1501b](https://esahubble.org/images/heic1501b/), Pillars near-infrared | September 2014, program 13926, WFC3/IR, F110W, F160W | [MAST M16](https://archive.stsci.edu/prepds/heritage/m16/) |
| [heic1310a](https://esahubble.org/images/heic1310a/), Ring Nebula | September 19, 2011, program 12309, WFC3/UVIS, F469N, F487N, F502N, F645N, F656N, F658N, F673N | [NASA observation details](https://science.nasa.gov/asset/hubble/hubble-captures-a-ring/) |
| [heic2501a](https://esahubble.org/images/heic2501a/), Andromeda Galaxy | July 2010 to December 2022, PHAT and PHAST, ACS, F475W, F814W | [NASA PHAT and PHAST mosaic](https://science.nasa.gov/asset/hubble/hubble-m31-phatphast-mosaic/) |

## Files

The 4,096 × 2,048 NASA EXR was converted from linear RGB to 8-bit sRGB and encoded as WebP at quality 90. The Hubble screen JPEGs were resized to 960 pixels wide and encoded as WebP at quality 84. The derivatives retain the full fields with no cropping.

| Original download | Original SHA-256 | Local WebP SHA-256 |
| --- | --- | --- |
| [starmap_2020_4k.exr](https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/starmap_2020_4k.exr) | `69b841cd048c2ef35543eb1c5819b322530e78aa4b0cab97ec1de3ef56a4ddcd` | `96e1a41cca45cc1a365c5ade594b49508820d75349467b9a006140e5f0f2e8da` |
| [heic1501a.jpg](https://cdn.esahubble.org/archives/images/screen/heic1501a.jpg) | `285e1f921b1fc258f48532e83dcfd30a7f9bcc704e1af9b0fa2c6468e31bc39d` | `c78ebf3a99a72f52e506653c581e7f410f27ea014146c4277c123c7e5838998d` |
| [heic1501b.jpg](https://cdn.esahubble.org/archives/images/screen/heic1501b.jpg) | `b11bbef5b4c15f0b970f05a929800a1f3e57420c71c4fef27bf7b5e0fec63c7c` | `9c46e65a62a58c9804720570abe7dfb3965771d9af4d88b2aa1a1528654b856e` |
| [heic1310a.jpg](https://cdn.esahubble.org/archives/images/screen/heic1310a.jpg) | `8a3003ab28b0a3a45e97d63ef879a5c55a2029ded9cb174818f09646aeb3b806` | `6681c2917043c30256b7f3a98e21aca711b5d2466ad9b6972a7b8aa822ac467c` |
| [heic2501a.jpg](https://cdn.esahubble.org/archives/images/screen/heic2501a.jpg) | `8b501c90c67f2441208cb56e65f341aaf1655b693d5b658e6cf682dcf5ee8135` | `94bd945c8e62957766d40764de85f63d6786cb87b1f06816f99ef819a245642b` |
