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

From `web`, install the private Chart Ephemeris v0.16 wheel into a Python 3.12+ virtual environment. Supply the project's pinned JPL DE440 kernel as a local file. Python needs access to the IANA time zone database, either from the host or through the `tzdata` package.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install /path/to/chart_ephemeris-0.16.0-py3-none-any.whl
CHART_EPHEMERIS_KERNEL=/path/to/de440.bsp .venv/bin/python -m ephemeris_service.server
```

Start Next.js in a second terminal and open [the local birth chart form](http://localhost:3000/chart). Next.js calls the Python service at `http://127.0.0.1:8765` by default. Set the server-side `CHART_EPHEMERIS_URL` to the service origin if it runs at a different address. The Python service accepts `CHART_EPHEMERIS_HOST` and `CHART_EPHEMERIS_PORT`.

Enter the local birth time and the birthplace's IANA zone, such as `America/Denver`. The service asks for a choice when the local time occurs twice and reports skipped times. Shared links store the resolved UTC instant and use the birthplace zone for display. Legacy links open a prefilled form to resolve the birth instant. For modern UTC, the service uses the engine's pinned Skyfield leap-second table to obtain TT and the engine derives UT1. Before 1972, the app identifies its use of the resolved civil instant as an approximation to UT1. [Python zoneinfo](https://docs.python.org/3.14/library/zoneinfo.html) · [Skyfield time scales](https://rhodesmill.org/skyfield/time.html)

Choose **Tropical**, **Lahiri sidereal**, or **Fagan–Bradley sidereal** in the birth chart form. Shared links preserve the choice in `zodiac`. Links and API requests that omit it use Tropical. The chart API accepts `"tropical"`, `"lahiri"`, and `"fagan-bradley"`. The results include Pluto's placement and show the engine's `moonFraction` as the percentage of the Moon's visible disk illuminated at the birth instant.

The natal chart can optionally show mean or true North and South Nodes. A chart request can include `lunarNodes` with the value `"mean"` or `"true"`. The service returns the selected `model` and the `north` and `south` longitudes under `lunarNodes`. Longitudes are in degrees, and the two nodes are 180° apart.

## Asteroids

To enable Ceres, Pallas, Juno, and Vesta, install the asteroid extra and point the service to the pinned Horizons files `ceres.bsp`, `pallas.bsp`, `juno.bsp`, and `vesta.bsp`. Copy the retained files identified by the fingerprints in the engine's manifest. The service checks these fingerprints at startup. Omit the directory setting for charts without asteroid data. [Pinned Horizons kernel manifest](https://github.com/Zmaroo/chart-ephemeris/blob/dc9cfa79fcafe07c13d0feffc78cdd08b8930edb/ephemeris-provenance/evidence/2026-12-01/asteroid-v0.3-kernels.json)

```bash
.venv/bin/python -m pip install "/path/to/chart_ephemeris-0.16.0-py3-none-any.whl[asteroids]"
CHART_EPHEMERIS_KERNEL=/path/to/de440.bsp \
CHART_EPHEMERIS_ASTEROID_DIR=/path/to/asteroid-kernels \
.venv/bin/python -m ephemeris_service.server
```

Select the bodies you want to add on the natal form. The natal API accepts those names in `asteroids` and returns their apparent geocentric longitude in degrees and signed speed in degrees per day. It reports requested bodies with missing coverage in `unavailableAsteroids`. The pinned files were benchmarked from 1900 through 2100. [Asteroid data and validation](https://github.com/Zmaroo/chart-ephemeris/blob/dc9cfa79fcafe07c13d0feffc78cdd08b8930edb/ephemeris-provenance/README.md#asteroid-kernels-and-validation)

Enable Chiron as an additional natal point by placing the pinned `chiron.bsp` in the same directory. The file uses Horizons orbit solution JPL#171 for (2060) Chiron, with a padded TDB span from December 15, 1899 through January 15, 2101. Its SHA-256 is `2442d473e24d25b423141174db6d9af9a28a0d48ff7d1a4efc6320bea5efbe13`. Select **Chiron** under **Small bodies**. Shared chart URLs preserve the selection with `asteroid=Chiron`. The animated scene continues to show Ceres, Pallas, Juno, and Vesta. [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

The animation samples `POST /api/natal/asteroid-positions` with a UTC `start`, whole `stepHours` from 1 to 24, and a `count` from 2 to 64. Positions are grouped by body and ordered by time. Each position is a geometric Earth-centered vector in the true ecliptic and equinox of date, in astronomical units. Positive X points to the equinox, positive Y to longitude 90°, and positive Z to the north ecliptic pole. A `null` sample indicates missing coverage.

Use the **Asteroids** control in the animated scene to enable the four moving bodies. Choose a name to inspect its portrait. The [asteroid source ledger](ASTEROID_ASSETS.md) records the model credits, rendering steps, and kernel inputs.

With both services running, `npm test` exercises the natal routes, DST transitions, chart angles, clockwise polar fixtures, and the configured asteroid data. Set `ASTRO_3D_TEST_URL` if Next.js is running on a nondefault port. Run `.venv/bin/python -m unittest discover -s ephemeris_service` with the same kernel settings to exercise the service directly.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
