This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Natal charts

From `web`, use Python 3.12 or newer and sign in to the GitHub CLI with access to the private Chart Ephemeris repository. Download the published v0.29.1 wheel and verify its checksum before installing. The wheel's SHA-256 is `7a1e87b04a98d942fac33d62f0c40b0a4cd08412339c5abd3268ad7e12404621`. [Chart Ephemeris v0.29.1 release](https://github.com/Zmaroo/chart-ephemeris/releases/tag/v0.29.1)

```bash
python3 -m venv .venv
gh release download v0.29.1 --repo Zmaroo/chart-ephemeris --dir .venv/wheels --clobber \
  --pattern 'chart_ephemeris-0.29.1-py3-none-any.whl*' &&
  (cd .venv/wheels && shasum -a 256 -c chart_ephemeris-0.29.1-py3-none-any.whl.sha256) &&
  .venv/bin/python -m pip install .venv/wheels/chart_ephemeris-0.29.1-py3-none-any.whl
```

If you already have a source-built v0.29.1 in this environment, add `--force-reinstall --no-deps` to the install command to switch to the verified wheel.

Supply the project's pinned JPL DE440 kernel as a local file. Python needs access to the IANA time zone database, either from the host or through the `tzdata` package.

```bash
CHART_EPHEMERIS_KERNEL=/path/to/de440.bsp .venv/bin/python -m ephemeris_service.server
```

Start Next.js in a second terminal and open [the local birth chart form](http://localhost:3000/chart). Next.js calls the Python service at `http://127.0.0.1:8765` by default. Set the server-side `CHART_EPHEMERIS_URL` to the service origin if it runs at a different address. The Python service accepts `CHART_EPHEMERIS_HOST` and `CHART_EPHEMERIS_PORT`.

Search for a **Birth city** and choose the intended match to fill its coordinates and IANA time zone. Add a state, province, or country when cities share a name. The search uses a bundled GeoNames catalog on the local Next.js server. Enter coordinates manually for an exact birth site or a place outside the catalog. [Place data and provenance](data/GEONAMES.md)

Enter the local birth time. The service asks for a choice when the local time occurs twice and reports skipped times. Shared links store the resolved UTC instant and use the birthplace zone for display. Legacy links open a prefilled form to resolve the birth instant. For modern UTC, the service uses the engine's pinned Skyfield leap-second table to obtain TT and the engine derives UT1. Before 1972, the app identifies its use of the resolved civil instant as an approximation to UT1. [Python zoneinfo](https://docs.python.org/3.14/library/zoneinfo.html) · [Skyfield time scales](https://rhodesmill.org/skyfield/time.html)

Choose **Tropical**, **Lahiri sidereal**, or **Fagan–Bradley sidereal** in the birth chart form. Shared links preserve the choice in `zodiac`. Links and API requests that omit it use Tropical. The chart API accepts `"tropical"`, `"lahiri"`, and `"fagan-bradley"`. The results include Pluto's placement and show the engine's `moonFraction` as the percentage of the Moon's visible disk illuminated at the birth instant.

Open **Position settings** to choose apparent or geometric positions and a geocentric or topocentric observer. Apparent geocentric positions are the default. Topocentric charts use the birthplace latitude and longitude and an optional elevation in meters above the WGS84 ellipsoid. The settings apply to positions of planets, small bodies, and fixed stars, and can change their signs, house assignments, and aspects. House cusps use the birth time and coordinates. The engine calculates lunar illumination from apparent geocentric positions.

The natal API accepts and returns `positionMode` (`"apparent"` or `"geometric"`), `observer` (`"geocentric"` or `"topocentric"`), and `elevationM` (0 by default). Set a nonzero elevation with a topocentric observer. Shared links retain the options in `position`, `observer`, and `elevation`. The result and house comparison show the settings used.

The natal chart can optionally show mean or true North and South Nodes. A chart request can include `lunarNodes` with the value `"mean"` or `"true"`. The service returns the selected `model` and the `north` and `south` longitudes under `lunarNodes`. Longitudes are in degrees, and the two nodes are 180° apart.

Open **Compare house systems** from the chart result to see all eleven systems for the same birth instant and settings. Use the wheel selectors to compare any two available systems. All eleven systems, including **Alcabitius**, are available in the natal form’s **House system** selector. The comparison keeps unavailable systems in the table and explains why a calculation could not be shown.

## Live position panel

The **Cosmic Waiter** panel reads the local chart service for the simulated instant. It uses apparent geocentric tropical positions for signs and aspects, and Placidus houses at the panel’s existing London reference location. The timestamp belongs to the displayed chart snapshot. During playback the panel requests a fresh chart about once per real-time second. Scrubbing cancels a superseded request. If service data is unavailable, the panel displays the browser calculation and labels it as a browser estimate.

## Historical natal charts

For historical charts back to 2000 BCE, provision the extended DE441 excerpt from the engine’s documented NAIF recipe. Its SHA-256 is `702e7499c381cef04b092b31e97177636f02daf04b474c5aa78356288a085911`. Set the extended kernel path before starting the Python service. [Extended DE441 recipe and coverage](https://github.com/Zmaroo/chart-ephemeris/blob/v0.24.0/ephemeris-provenance/README.md#de441-coverage-through-2000-bce) · [JPL ephemeris reference](https://ssd.jpl.nasa.gov/doc/de440_de441.html)

```bash
CHART_EPHEMERIS_KERNEL=/path/to/de440.bsp \
CHART_EPHEMERIS_EXTENDED_HISTORICAL_KERNEL=/path/to/naif-de441-2000-bce.bsp \
.venv/bin/python -m ephemeris_service.server
```

The extended kernel takes precedence when both historical settings are present. An existing `CHART_EPHEMERIS_HISTORICAL_KERNEL` setting continues to use the shorter pinned excerpt, SHA-256 `54a7dfad900c7d198c6a0fb4d6a93e91f14fec5f55b47e8da1fc042a8c0113be`, starting at JD 1465026.5 TDB (January 2, 702 BCE in the proleptic Gregorian calendar). The extended excerpt starts at JD 990940.5 TDB (January 1, 2000 BCE). Both ranges are evaluated after converting the input time scale to the kernel’s TDB coordinates. [Original DE441 excerpt recipe](https://github.com/Zmaroo/chart-ephemeris/blob/v0.24.0/ephemeris-provenance/README.md#historical-julian-dates-and-de441)

Choose **Historical date** and enter the recorded calendar and time convention. Use astronomical year numbering for BCE dates. For a 2000 BCE example, enter `-1999-01-01T12:00` and choose **Proleptic Gregorian** and **TT**. Year `0000` is 1 BCE. For a source with local hours, choose local mean solar time or local apparent solar time. Both use the entered longitude. Apparent solar time also accounts for the difference between the true and mean Sun. Shared links preserve the entered date, calendar, and time convention. [Historical Earth-rotation estimates](https://ssd.jpl.nasa.gov/horizons/manual.html#long_term) · [U.S. Naval Observatory on solar time](https://aa.usno.navy.mil/faq/eqtime)

Select **Vondrák long-term** under **Ecliptic frame** to use the optional long-term equinox and ecliptic model. The chosen frame is displayed on the result and retained in shared links and house-system alternatives. Standard remains the default for existing links. Vondrák links carry `frame=vondrak`, and the natal API accepts and returns `eclipticFrame` as `"standard"` or `"vondrak"`. [Engine frame and Swiss benchmarks](https://github.com/Zmaroo/chart-ephemeris/blob/8824d0d3967c1109cf2ab4e005a005d507dc2706/ephemeris-provenance/README.md#opt-in-vondrák-ecliptic-frame)

Under **Earth rotation (ΔT)**, the historical form defaults to **DE441-adjusted**. Select **Ancient compatibility (Horizons)** to use the Horizons-based extrapolation for the earliest dates. It blends into DE441-adjusted between January 1, 725 BCE and January 1, 721 BCE TT. The clock affects the Ascendant and houses and can change planetary positions when the recorded input is UT1. Links retain the choice with `deltaT=ancient-compatibility`. [Ancient ΔT model and validation](https://github.com/Zmaroo/chart-ephemeris/blob/v0.24.0/ephemeris-provenance/README.md#ancient-compatibility-clock)

Astro-3D routes epochs before January 1, 1550 at 00:00 TT to the verified DE441 profile and uses DE440 from that boundary forward. The same selected clock converts UT1 for kernel selection and calculates the chart. Both historical clock choices agree at the handoff, approximately December 31, 1549 at 23:56:41.978508 UT1. Resolved pre-1972 civil times continue to use DE441-adjusted and modern UTC inputs use the standard clock. Small bodies outside their kernel coverage appear as unavailable. [1550 benchmark and provenance](https://github.com/Zmaroo/chart-ephemeris/blob/54902b4a6b21bfae5a14f64e7c2ff2d4f34024d0/ephemeris-provenance/README.md#shared-clock-at-the-1550-handoff)

The result shows the applied convention, ΔT model and value. Historical charts compare the two local solar conventions when the source uses a local hour and compare the two ΔT models where they differ. Comparisons show changes in signs, houses, aspects, and point availability for the selected chart points. The result also reports the Ascendant and largest house cusp shifts.

Use **Compare recorded times** to enter another plausible reading and its time convention. The comparison uses the same calendar, site, ΔT model, and chart settings. You can open either reading as its own chart. Shared links preserve the second reading in `compareHistorical` and `compareScale`.

Use **Historical time window** when you know a plausible interval around the primary reading. Set how many minutes earlier and later the event could have occurred, from 0 to 720 on each side. Decimals allow shorter intervals, such as 0.25 minutes for 15 seconds. The window keeps the selected time convention, calendar, observing site, and chart settings. Shared links preserve the bounds in `earlierMinutes` and `laterMinutes`.

The result samples the endpoints, the primary reading, and times in between. It reports the sampling interval, angle shifts, and changes in signs, houses, point availability, and aspects. The sample spacing is one minute or less when that fits within 22 charts. Wider windows use coarser spacing. The chart flags unavailable samples and reports changes seen at the sampled times. A transition between samples can escape detection.

Open **Sampled transition brackets** to see the two sampled times around each observed change. Select any adjacent sample interval and use **Sample this interval more closely** to add up to 20 points between its endpoints. A short interval can reach one-second spacing. You can also refine intervals whose endpoint placements agree, because brief changes can reverse between samples. Extra samples stay in the current view. Shared links carry the original time window. [One-second comparison on five fixtures](HISTORICAL_TIME_WINDOW_BENCHMARK.md)

To demonstrate the window, use Halley’s start of totality at Crane Court, Julian `1715-04-22T09:09:03`, local apparent solar time, latitude 51.5143838° and longitude −0.1092169°. With tropical Placidus and a demonstration window of 1 minute earlier to 4 minutes later, the six sampled charts put Jupiter in houses 10 and 11. The bounds in this example are for exploring the feature. [Historical observation and clock benchmark](https://github.com/Zmaroo/chart-ephemeris/pull/51)

Replay the recorded ending time of Walther’s March 16, 1485 solar eclipse with Julian `1485-03-16T17:28` at 49°27′ N, 11°05′ E. Changing the interpretation from local apparent to local mean solar time shifts the Ascendant by 1.104°. In tropical Placidus, interpolated Black Moon Lilith moves from house 1 to house 2. [Walther's printed report](https://www.e-rara.ch/zut/content/zoom/5969424) · [Engine replay and provenance](https://github.com/Zmaroo/chart-ephemeris/blob/178c3e0/ephemeris-provenance/evidence/2026-12-04/walther-1485-time-conventions.json)

The natal endpoint accepts a `historical` object with `dateTime`, `calendar` (`"gregorian"` or `"julian"`), and `scale` (`"ut1"`, `"tt"`, `"local-mean"`, or `"local-apparent"`) in place of `instant`. With historical input, it accepts `deltaTModel` as `"de441-adjusted"` or `"ancient-compatibility"` and an optional `historicalComparison` object with `dateTime` and `scale`. The response includes the applied model and ΔT, kernel fingerprint, and two-part Julian date in the recorded convention. `timingSensitivity.alternatives` contains the automatic alternatives. `timingSensitivity.recordedTime` contains the user-entered comparison with its exact date and time string. Each alternative returns a chart snapshot and its UT1 offset, or an availability error for that scenario. Set `ASTRO_3D_TEST_REQUIRE_HISTORICAL=1` to require a configured DE441 profile during `npm test`, or `ASTRO_3D_TEST_REQUIRE_EXTENDED_HISTORICAL=1` to require the 2000 BCE profile.

Historical requests may also send `historicalTimeWindow` with numeric `earlierMinutes` and `laterMinutes`. The result in `timingSensitivity.timeWindow` lists the maximum sample spacing in seconds and chart snapshots or availability errors. Each sample’s `offsetSeconds` is relative to the primary reading in the recorded clock convention. Add `historicalTimeWindowRefinement` with `startOffsetSeconds` and `endOffsetSeconds` within those bounds to sample just that interval.

## Animated planetary positions

The scene uses DE440 for the Sun, Moon, and seven planets from Mercury through Neptune when the local service covers the simulation time. `POST /api/natal/scene-positions` accepts a UTC `start`, an integer `stepMinutes` from 1 to 1440, and a `count` from 2 to 256. Each returned position is a simultaneous Earth-centered vector in the standard true ecliptic and equinox of date, in AU. The renderer maps `[x, y, z]` to `[x, z, −y]`. The Sun mesh and directional light share one vector.

The browser caches overlapping five-day windows sampled every 30 minutes. It interpolates in AU before applying the scene's display scale. All nine bodies use the browser calculation together until a complete engine window covers the simulation time. [Interpolation benchmark](https://github.com/Zmaroo/chart-ephemeris/blob/main/ephemeris-provenance/README.md#batched-geometric-states-for-animation)

## Natal fixed stars and retrograde motion

Select any of eight optional bright stars on the natal chart form. Set `CHART_EPHEMERIS_FIXED_STAR_CATALOG` to a local Chart Ephemeris JSON catalog before starting the Python service. Use the catalog path with both modern and historical kernel settings for the full chart date range. The source ledger lists the accepted names, how to reproduce the local research catalog, and the terms for its astrometry. [Fixed-star catalog setup and provenance](NATAL_FIXED_STAR_SOURCES.md)

The natal API reads selections from `fixedStars` and returns `fixedStarLongitudes` in the chart’s chosen zodiac and frame. It lists requested stars missing from the local catalog in `unavailableFixedStars`. Whole charts remain available without a catalog. The natal form requests `includeSpeeds: true` to receive `planetLongitudeSpeeds` in degrees per TT day. A negative rate marks retrograde motion for the chart’s selected zodiac and frame. Asteroid rates continue to be returned with their positions.

## Optional calculated points

Select the **Mean**, **True**, or **Interpolated Black Moon Lilith** options under **Calculated points** on the birth chart form. True uses the Moon's instantaneous orbital ellipse. Interpolated follows a continuous fit to the physical JPL lunar apogee passages. Its annual longitude terms account for Earth's changing orbital eccentricity in ancient charts. Each selected point gets its own sign, degree, house, and aspects. Selections carry over to shared charts and historical timing alternatives. [Engine conventions and benchmarks](https://github.com/Zmaroo/chart-ephemeris/blob/b750f418acca358bf6558ea2fffcf90f069b7f9a/ephemeris-provenance/README.md#ancient-interpolated-lilith)

Vertex and Part of Fortune are also available. Fortune shows whether the engine used the day or night formula. When the geometry leaves the Vertex undefined, the chart shows it as unavailable.

The natal API accepts `derivedPoints` with any of `mean-black-moon-lilith`, `true-black-moon-lilith`, `interpolated-black-moon-lilith`, `vertex`, and `part-of-fortune`. Its response and calculated timing alternatives include `derivedPointLongitudes` for the selected IDs. An undefined point is `null`. `partOfFortuneSect` gives `day` or `night` when Fortune was requested.

## Asteroids

To enable Ceres, Pallas, Juno, and Vesta, install the asteroid extra and point the service to the pinned Horizons files `ceres.bsp`, `pallas.bsp`, `juno.bsp`, and `vesta.bsp`. Copy the retained files identified by the fingerprints in the engine's manifest. The service checks these fingerprints at startup. Omit the directory setting for charts without asteroid data. [Pinned Horizons kernel manifest](https://github.com/Zmaroo/chart-ephemeris/blob/dc9cfa79fcafe07c13d0feffc78cdd08b8930edb/ephemeris-provenance/evidence/2026-12-01/asteroid-v0.3-kernels.json)

```bash
.venv/bin/python -m pip install '.venv/wheels/chart_ephemeris-0.29.1-py3-none-any.whl[asteroids]'
CHART_EPHEMERIS_KERNEL=/path/to/de440.bsp \
CHART_EPHEMERIS_ASTEROID_DIR=/path/to/asteroid-kernels \
.venv/bin/python -m ephemeris_service.server
```

Select the bodies you want to add on the natal form. The natal API accepts those names in `asteroids` and returns their apparent geocentric longitude in degrees and signed speed in degrees per day. It reports requested bodies with missing coverage in `unavailableAsteroids`. The pinned files were benchmarked from 1900 through 2100. [Asteroid data and validation](https://github.com/Zmaroo/chart-ephemeris/blob/dc9cfa79fcafe07c13d0feffc78cdd08b8930edb/ephemeris-provenance/README.md#asteroid-kernels-and-validation)

Enable Chiron as an additional natal point by placing the pinned `chiron.bsp` in the same directory. The file uses Horizons orbit solution JPL#171 for (2060) Chiron, with a padded TDB span from December 15, 1899 through January 15, 2101. Its SHA-256 is `2442d473e24d25b423141174db6d9af9a28a0d48ff7d1a4efc6320bea5efbe13`. Select **Chiron** under **Small bodies**. Shared chart URLs preserve the selection with `asteroid=Chiron`. The animated scene continues to show Ceres, Pallas, Juno, and Vesta. [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

The animation samples `POST /api/natal/asteroid-positions` with a UTC `start`, whole `stepHours` from 1 to 24, and a `count` from 2 to 64. Positions are grouped by body and ordered by time. Each position is a geometric Earth-centered vector in the true ecliptic and equinox of date, in astronomical units. Positive X points to the equinox, positive Y to longitude 90°, and positive Z to the north ecliptic pole. A `null` sample indicates missing coverage.

Use the **Asteroids** control in the animated scene to enable the four moving bodies. Choose a name to inspect its portrait. The [asteroid source ledger](ASTEROID_ASSETS.md) records the model credits, rendering steps, and kernel inputs.

With both services running, `npm test` exercises the natal routes, scene batches and interpolation, DST transitions, chart angles, clockwise polar fixtures, and the configured asteroid data. Set `ASTRO_3D_TEST_URL` if Next.js is running on a nondefault port. Run `.venv/bin/python -m unittest discover -s ephemeris_service` with the same kernel settings to exercise the service directly.

## Explore sky

Use **Explore sky** to find stars, galaxies, nebulae, black holes, a nearby exoplanet system, and moving Solar System bodies. Fixed markers follow the catalog directions and share the Milky Way’s frame. The nearby stars view plots a subset around the Sun in light-years. The [celestial source ledger](CELESTIAL_SOURCES.md) records positions, distances, and image credits.

The existing speed controls advance the simulation clock for the animated planets. Select a planet in **Explore sky** to follow its rendered position, then use **Back to Earth** to restore the Earth-centered view. The scene requests optional Pluto samples from the same service and uses the Pluto system barycenter from DE440. Earlier services and browser-only mode still supply the original scene bodies. [Pluto source ledger](PLUTO_SOURCES.md)

## Halley’s Comet

Open **Sky replays → Halley’s Comet** or choose **Comets** under **Explore sky**. The 1986 visit opens at the Giotto encounter on March 14 UTC. The 2061 return opens at the predicted July 28 perihelion. Both jumps pause the simulation clock and focus the view on Halley as its position arrives. Use Play and the normal speed controls to follow it.

The bundled JPL Horizons kernel supplies geometric positions around both visits and the present epoch. The Python service reads this Type 21 kernel with SpiceyPy, installed by the same `[asteroids]` wheel extra shown above. The app keeps the Giotto observation credit next to the photo. The scene illustrates the coma and anti-solar ion tail and exaggerates the display size. [Orbit source and benchmark](HALLEY_EPHEMERIS_SOURCES.md) · [Giotto photo source](HALLEY_IMAGE_SOURCES.md)

## Galileo’s Jupiter observations

Open **Sky replays → Galileo’s Jupiter** to step or play through the six recorded Padua observations from January 7, 13, 15 and 17, 1610. The computed panel shows north up and east left, using the same angular scale across frames. Galileo’s panel preserves the recorded number and order of marks, with schematic spacing and a link to the corresponding page. The clock label explains the historical time and shows the modeled instant in UT1.

The offline replay loads fixed apparent position samples from the Chart Ephemeris reconstruction with DE440 and JPL JUP365. The data distinguish occultation by Jupiter from eclipse in its shadow. A geometric transit is flagged separately, and close sources remain distinct in the calculation even when they could have blended in Galileo’s telescope. [Cambridge’s first edition](https://cudl.lib.cam.ac.uk/view/PR-ADAMS-00005-00061-00001/5) · [Galileo’s autograph observing diary](https://brunelleschi.imss.fi.it/galileopalazzostrozzi/oggetto/GalileoGalileiDiarioAutografoOsservazioniGiove.html) · [JPL JUP365](https://ssd.jpl.nasa.gov/sats/ephem/files.html)

The bundled dataset records the SHA-256 of the full Chart Ephemeris report, `ephemeris-provenance/evidence/2026-12-04/galileo-jovian-1610-results.json`. Its times, source markers, calculated positions and 30″ close-pair comparison come from that report.

## Orbit trails

Orbit trails are off by default. Select **Orbit trails** (shown as **Orbits** on smaller screens) next to **Explore sky** to draw them. The browser requests the trail data only while the option is on.

`POST /api/natal/orbit-trails` takes an `anchor` at midnight UTC on the first day of the simulation month. It returns one DE440 trail per planet from Mercury through Neptune. Each trail spans one orbital period around the anchor and contains simultaneous Earth-centered positions in AU, expressed in the standard true ecliptic at the anchor. The midpoint is sampled exactly and supplies the trail label position. The engine samples the outer trails at intervals of 30 days or less to show their geocentric retrograde motion.

The browser keeps four monthly batches and uses one only when its anchor matches the selected month. It draws the browser-calculated trail for each planet while its engine trail is pending, the service is unavailable, or part of that planet's trail falls outside kernel coverage.

The drawn lines connect sample points with straight segments and compress distances for display. They illustrate the geometric path relative to Earth's center.

For the January 2024 anchor, five engine vertices per planet agreed with matched Horizons DE441 vectors to within 1.03 m across all 35 samples. The comparison uses the Earth geocenter (399), geometric ICRF vectors at matched TDB times, and targets 199, 299, and planetary system barycenters 4–8. Vertex indices are the rounded products of the anchor index and 0.6, 0.8, 1.0, 1.2, and 1.4. [JPL Horizons vector API](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

For the December 2026 anchor, direct DE440 positions at the midpoints of all 3,970 segments differed from the nearest direction on the drawn segments by up to 0.202°, measured from Earth's center. The browser fallback differed from engine directions by up to 2.46° on the January 2024 trails at matching vertex times. These are sampled checks against the reference, using the same kernel for the December segment comparison.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
