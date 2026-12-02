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

From `web`, install the private Chart Ephemeris v0.14 wheel into a Python 3.12+ virtual environment. Supply the project's pinned JPL DE440 kernel as a local file. Python needs access to the IANA time zone database, either from the host or through the `tzdata` package.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install /path/to/chart_ephemeris-0.14.0-py3-none-any.whl
CHART_EPHEMERIS_KERNEL=/path/to/de440.bsp .venv/bin/python -m ephemeris_service.server
```

Start Next.js in a second terminal and open [the birth chart form](http://localhost:3000/chart). Next.js calls the Python service at `http://127.0.0.1:8765` by default. Set the server-side `CHART_EPHEMERIS_URL` to the service origin if it runs at a different address. The Python service accepts `CHART_EPHEMERIS_HOST` and `CHART_EPHEMERIS_PORT`. The two processes can communicate over a private network in a hosted setup.

Enter the local birth time and the birthplace's IANA zone, such as `America/Denver`. The service asks for a choice when the local time occurs twice and reports skipped times. Shared links store the resolved UTC instant and use the birthplace zone for display. Legacy links open a prefilled form to resolve the birth instant. For modern UTC, the service uses the engine's pinned Skyfield leap-second table to obtain TT and the engine derives UT1. Before 1972, the app identifies its use of the resolved civil instant as an approximation to UT1. [Python zoneinfo](https://docs.python.org/3.14/library/zoneinfo.html) · [Skyfield time scales](https://rhodesmill.org/skyfield/time.html)

The natal chart can optionally show mean or true North and South Nodes. A chart request can include `lunarNodes` with the value `"mean"` or `"true"`. The service returns the selected `model` and the `north` and `south` longitudes under `lunarNodes`. Longitudes are in degrees, and the two nodes are 180° apart.

With both services running, `npm test` exercises the natal routes, DST transitions, the engine's Ascendant and Midheaven, and the archived clockwise polar fixtures. Set `ASTRO_3D_TEST_URL` if Next.js is running on a nondefault port.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
