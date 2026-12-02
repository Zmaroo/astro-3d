# Asteroid art and ephemeris sources

## Models and portraits

| Body | Model source | Surface and portrait |
| --- | --- | --- |
| Ceres | [NASA Science Ceres model](https://science.nasa.gov/resource/ceres-3d-model/), NASA Visualization Technology Applications and Development (VTAD) | The supplied NASA texture and normal map were retained at web resolution. The portrait is rendered from the app mesh. |
| Pallas | [Vernazza et al. (2021), Table 1 and Fig. B.2](https://www.eso.org/public/archives/releases/sciencepapers/eso2114/eso2114a.pdf) and [ESO SPHERE imaging](https://www.eso.org/public/images/potw2008a/) | An original illustration uses the published approximate polar-to-equatorial ratio of 0.79 and the observed cratered character. The individual crater locations, relief details, and color are illustrated. |
| Juno | [Vernazza et al. (2021), Table 1 and Fig. B.3](https://www.eso.org/public/archives/releases/sciencepapers/eso2114/eso2114a.pdf) and [ALMA observations](https://www.almaobservatory.org/en/press-releases/asteroid-juno-seen-traveling-through-space-in-new-alma-images-and-animation/) | An original illustration uses the published approximate polar-to-equatorial ratio of 0.78 and the observed irregular shape as references. The individual crater locations, relief details, and color are illustrated. |
| Vesta | [NASA Science Vesta model](https://science.nasa.gov/resource/vesta-3d-model/), NASA VTAD | The supplied NASA texture and normal map were retained at web resolution. The portrait is rendered from the app mesh. |

The NASA models were centered and normalized to a unit radius for Three.js. The script bounds texture dimensions at 1,024 pixels, encodes base color as JPEG, preserves normal-map data in PNG, and sets rock materials to zero metallic reflectance. The scene uses display radii so the asteroids remain visible. The two illustrated meshes use seeded procedural geometry and textures. Michael Marler requested the assets. Codex implemented the procedural model generator, prepared the NASA derivatives, and rendered all four portraits from the corresponding app meshes. [NASA media usage and attribution](https://www.nasa.gov/nasa-brand-center/images-and-media/)

| Original NASA download | SHA-256 |
| --- | --- |
| [Ceres_1_1000.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/c/Ceres_1_1000.glb) | `c43ec43aa8fb90aa8cf30660c2f2853cfac408d38149d1dc470490f4f4aa9899` |
| [Vesta_1_100.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/v/Vesta_1_100.glb) | `6f00df4977c211a75fce65dd2badc9f39b12b58d3386e130c89f491dbc8f530b` |

From `web`, reproduce the meshes with NumPy and Pillow.

```sh
python scripts/build_asteroid_models.py \
  --ceres /path/to/Ceres_1_1000.glb --vesta /path/to/Vesta_1_100.glb \
  --output public/asteroids
```

Serve `web` over local HTTP with the project's Node dependencies installed. Open `scripts/render_asteroid_portraits.html?body=ceres` and change the body name for each portrait. Capture the 768 × 768 canvas with a transparent background and encode as WebP at quality 88. The renderer fixes the camera, lighting and per-body view. SHA-256 values for the shipped files are in [the asset manifest](public/asteroids/SHA256SUMS).

## Positions

Astro-3D uses Chart Ephemeris v0.15, pinned DE440, and the four original Horizons Type 21 kernels. The [engine kernel manifest](https://github.com/Zmaroo/chart-ephemeris/blob/dc9cfa79fcafe07c13d0feffc78cdd08b8930edb/ephemeris-provenance/evidence/2026-12-01/asteroid-v0.3-kernels.json) records the queried orbit solutions, intervals, source URLs, and SHA-256 fingerprints. The 3D scene interpolates geometric geocentric ecliptic-of-date positions sampled every six hours. Natal charts use apparent geocentric longitudes and classify the bodies using the chart's zodiac and house cusps. [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html)
