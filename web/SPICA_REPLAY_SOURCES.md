# November 27, 2024 Spica graze

The five-minute replay begins at 10:54:00 UTC. Dunham 1 and Dunham 2 observed the lunar graze near Paint Rock, Texas. They were 49 m apart. The observed contacts come from p. 5 of the IOTA timing reduction. D and R denote disappearance and reappearance. The reported 95% intervals describe the light-curve fits. The observing report and pp. 2–4 of the reduction document other uncertainties and difficult visibility conditions. [IOTA site report](https://occultations.org/publications/rasc/2025/20241127Spica.htm) · [IOTA contact table](https://occultations.org/publications/rasc/2025/Reducing_A_Graze_With_Pymovie_and_Pyote.pdf#page=5)

Chart Ephemeris modeled a retarded lunar center from JPL DE440 with an astrometric Spica sightline, a nominal Hipparcos position and proper motion, and IERS C04 Earth orientation. The smooth model uses a 1,737.4 km radius. The terrain model uses Lunar Reconnaissance Orbiter LOLA LDEM_128 V3.0, at 128 pixels per degree. The ray is rotated into the terrain frame using JPL NAIF orientation kernels. The nominal model uses one catalog direction for the two components of Spica. [Chart Ephemeris benchmark and assumptions](https://github.com/Zmaroo/chart-ephemeris/pull/42) · [NASA LOLA PDS archive](https://pds-geosciences.wustl.edu/missions/lro/lola.htm) · [LOLA grid and label](https://imbrium.mit.edu/DATA/LOLA_GDR/CYLINDRICAL/IMG/) · [JPL NAIF lunar frame definitions](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/fk/satellites/moon_de440_250416.tf)

| Site | Recorded contacts | Smooth model | Terrain model | Terrain timing RMS |
| --- | ---: | ---: | ---: | ---: |
| Dunham 1 | 10 | 0 | 10 | 0.156 s |
| Dunham 2 | 8 | 0 | 8 | 0.221 s |

## Replay data

The bundled [replay data](src/lib/spicaReplayData.json) contain exact benchmark contact offsets and nominal signed clearances. Positive clearance means the Spica sightline clears the model. Negative clearance means the sightline intersects it. Terrain clearance is the minimum sampled radial distance above the interpolated LOLA surface along the sightline. Each model has 6,001 samples 0.05 s apart, rounded to centimeters for display. The export verifies that the clearance samples bracket each predicted contact with the correct direction of crossing. The recorded and predicted contacts are retained separately. Model visibility uses the original contact times, preserving even the 0.094 s predicted Dunham 1 reappearance.

| Input or output | SHA-256 |
| --- | --- |
| Original IOTA site report HTML | `bdeef79e9803b7587e7f0fef5125fb687d0c2374c1d5e33a888dcfbe87fa8e5e` |
| Original IOTA contact-table PDF | `424135fe208cbd232907c8eea374f528a56220ca4c8c7bd8bf6c361302b23486` |
| Chart Ephemeris observation fixture | `ef49379bc4b0ef99b5ceaf10cc67af12a2e3b10a1b908eb9ba898c62edb172a5` |
| Chart Ephemeris LDEM_128 report | `343b81031b376731065ec0f1264605a531d1fcd6eccaf90dda0dedad0b6fa3cc` |
| JPL DE440 | `a4ce9bf9b3282becc9f4b2ac3cebe03a2ae7599981aabd7265fd8482fff7c4b5` |
| LOLA LDEM_128 IMG | `0ab81a3e8d20e5528a21bc6c994974726cb486198013085f4c423c86fbd1154b` |
| LOLA LDEM_128 LBL | `85b1901def6901ee8a50415384f17a71e773af2d979beb7245fd6ac4d5e1671b` |
| Astro-3D replay JSON | `5b4df62e8f4605a9ba4440427b4491ce82c6111d78aca3db1ae95790aaf3d301` |

From `web`, regenerate using [Chart Ephemeris at the merge of PR #42](https://github.com/Zmaroo/chart-ephemeris/tree/a19c39ed1f357ae57e3b5e72935aa29e7911fb6d/ephemeris-provenance), the retained kernels and LOLA product. The export used Python 3.13, NumPy 2.5.4, Skyfield 1.54, jplephem 2.24, and SpiceyPy 8.4.0.

```sh
python scripts/build_spica_replay.py \
  --provenance /path/to/chart-ephemeris/ephemeris-provenance \
  --de440 /path/to/de440.bsp \
  --lunar-pck /path/to/moon_pa_de440_200625.bpc \
  --lunar-fk /path/to/moon_de440_250416.tf \
  --terrain /path/to/LDEM_128.IMG \
  --terrain-label /path/to/LDEM_128.LBL \
  --output src/lib/spicaReplayData.json
```
