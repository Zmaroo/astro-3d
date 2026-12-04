# Celestial object sources

## Sky locations and distances

The [target catalog](src/lib/celestialTargets.ts) places sky markers in fixed ICRS directions. Stellar locations use epoch J2000. The galaxy markers use the Hubble image fields. The black-hole markers use the positions published with the Event Horizon Telescope images. The neighborhood view uses the rounded distances in light-years with the same directions.

| Object | Position | Distance |
| --- | --- | --- |
| Proxima Centauri | [CDS SIMBAD J2000 position](https://simbad.u-strasbg.fr/simbad/sim-basic?Ident=Proxima+centauri) | [Gaia EDR3](https://gea.esac.esa.int/archive/documentation/GEDR3/) source 5853498713190525696, parallax 768.0665 mas |
| Barnard’s Star | [CDS SIMBAD J2000 position](https://simbad.u-strasbg.fr/simbad/sim-id?Ident=Barnard%27s+star) | [Gaia EDR3](https://gea.esac.esa.int/archive/documentation/GEDR3/) source 4472832130942575872, parallax 546.9759 mas |
| Sirius | [CDS SIMBAD J2000 position](https://simbad.cds.unistra.fr/simbad/sim-id?Ident=Sirius) from the 2007 Hipparcos reduction | [Bond et al. (2017)](https://arxiv.org/abs/1703.10625), Table 7, system parallax 378.9 mas |
| Epsilon Eridani | [Hipparcos new reduction](https://vizier.cds.unistra.fr/cgi-bin/VizieR-3?-source=I%2F311), HIP 16537, proper motion advanced from J1991.25 to J2000 | Same solution, parallax 310.94 mas |
| Vega | [Hipparcos new reduction](https://vizier.cds.unistra.fr/cgi-bin/VizieR-3?-source=I%2F311), HIP 91262, proper motion advanced from J1991.25 to J2000 | Same solution, parallax 130.23 mas |
| Polaris | [Wielen et al. (2000)](https://arxiv.org/abs/astro-ph/0002406), published J2000 center of mass | [Evans et al. (2024)](https://arxiv.org/abs/2407.09641), Gaia-based distance of wide companion Polaris B, 136.90 pc |
| Triangulum Galaxy | [ESA/Hubble](https://esahubble.org/images/heic1901a/) field center | Approx. 3 million light-years, same source |
| Whirlpool Galaxy | [ESA/Hubble](https://esahubble.org/images/heic0506a/) field center | Approx. 25 million light-years, same source |
| Sagittarius A* | [ESO and the EHT Collaboration](https://www.eso.org/public/images/eso2208-eht-mwa/) | Approx. 27,000 light-years, [ESO size comparison](https://eso.org/public/images/eso2208-eht-mwe/) |
| M87* | [ESO and the EHT Collaboration](https://www.eso.org/public/images/eso1907a/) | Approx. 55 million light-years, [ESO size comparison](https://eso.org/public/images/eso2208-eht-mwe/) |
| TRAPPIST-1 | [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/overview/TRAPPIST-1) host-star position | Approx. 41 light-years, [NASA discovery overview](https://science.nasa.gov/universe/exoplanets/day-of-discovery-7-earth-size-planets/) |

The parallax distances use `distanceLy = 3261.563777 / parallaxMas`. Vega and Epsilon Eridani use the linear declination motion and the catalog’s right ascension motion divided by the cosine of declination. TRAPPIST-1’s marker denotes the common host-star direction for seven confirmed planets.

## Observation images

The two spiral galaxy images and the two star images are Hubble observations. The black-hole images show radio emission at 1.3 mm reconstructed by the Event Horizon Telescope from observations in 2017. All six source JPEGs were re-encoded as WebP at quality 86 with their original dimensions. The scene shows the published credits next to the images. [ESA/Hubble image terms](https://esahubble.org/public/copyright/) · [ESO image terms](https://www.eso.org/public/outreach/copyright/)

| Source download | Source SHA-256 | Local WebP and SHA-256 |
| --- | --- | --- |
| [Proxima Centauri, potw1343a](https://cdn.esahubble.org/archives/images/large/potw1343a.jpg) | `163774dc420405e6b15e0cbc3fac0b87dc93f405a7e39c4b5d14dcbcfb19a136` | [proxima-centauri.webp](public/textures/celestial/proxima-centauri.webp) `1316f42ed3d92b5b1b8ecdff305469246606390fa7ad8eeb97067ab2afbc7398` |
| [Sirius A and B, heic0516a](https://cdn.esahubble.org/archives/images/large/heic0516a.jpg) | `231e45edae763a43b6062648b1df190663eac7cbb9d12e7ef7f5d73876654c01` | [sirius.webp](public/textures/celestial/sirius.webp) `cfc940598fd93cc6442524e4554348e8f1eb25dcc4ef999b770acb9e0778dd86` |
| [Triangulum, heic1901a](https://cdn.esahubble.org/archives/images/screen/heic1901a.jpg) | `5fc415b38c9e0002505fb977e68aba74f6e185bbb5d20989d02a0ada8fd29123` | [m33.webp](public/textures/celestial/m33.webp) `c5df8a70efc4c48a172c7bd934b08cdb656cb92d5b26ace2a7fdb78aed72b777` |
| [Whirlpool, heic0506a](https://cdn.esahubble.org/archives/images/screen/heic0506a.jpg) | `626f7d6ba30d186a87b834c089b449e3b77c8defce4fe85ab7edf2078e3633e2` | [m51.webp](public/textures/celestial/m51.webp) `3201c54ecb1fd26c41e6daf1a5600ed36a27827dd94221b3f26be0705a58db5c` |
| [Sagittarius A*, eso2208-eht-mwa](https://cdn.eso.org/images/screen/eso2208-eht-mwa.jpg) | `43bef2802a78a06ca7dc41089dff623d59da63640a9898c8807f483f9ea84879` | [sgr-a.webp](public/textures/celestial/sgr-a.webp) `fdfdf334283816355d53066da4ab8a0e9030beb8435165ae40e40025edc7fbc5` |
| [M87*, eso1907a](https://cdn.eso.org/images/screen/eso1907a.jpg) | `c23f0006c68d2c35168c1db870be338dd850f6408e27ae9fcbbec286c08d3dc1` | [m87.webp](public/textures/celestial/m87.webp) `a02916e1f7f953579602d896f01569e14cebb7a6dc984df0b0509586cfcd3b84` |
