# Historical time-window refinement benchmark

The reference replay computes 61 charts per case, one for each integer second of a one-minute recorded-clock window. Each reference chart is requested separately with its full recorded time, using the natal API and Astro-3D’s sign, house, and aspect rules. The benchmark compares an observed state change by name and direction and checks whether its sample bracket overlaps the one-second reference bracket. Counts include changes to individual placements, cusps, aspects, and Fortune sect. Several changes can occur in the same time bracket. The one-second reference is itself sampled. [Benchmark script](scripts/benchmark-historical-time-windows.mjs)

The Halley example uses the start of totality at Crane Court, and the Walther examples use the first and last contact readings from Nuremberg. All three use illustrative bounds of ±30 seconds. The two constructed high-latitude cases deliberately stress the sampling near rapidly changing chart geometry. The second has an approximately nine-second interval with geometric solar center above the horizon, which changes the chart’s Part of Fortune formula. Its endpoint and midpoint chart classifications agree. [Halley observation and clock audit](https://github.com/Zmaroo/chart-ephemeris/pull/51) · [Walther folio O2v](https://www.e-rara.ch/zut/content/zoom/5969424)

| Case | Changes in one-second replay | Matched with initial samples | Matched after one selected refinement |
| --- | ---: | ---: | ---: |
| Halley, start of totality | 3 | 3 | 3 |
| Walther, first contact | 1 | 1 | 1 |
| Walther, last contact | 0 | 0 | 0 |
| Rapid near-Arctic-circle Ascendant | 179 | 5 | 179 |
| Polar Fortune change with matching endpoints | 14 | 0 | 14 |

For Halley, Jupiter’s move from house 11 to 10 was initially bracketed by +0 and +30 seconds. One refinement narrowed the bracket to +24.286 through +25.714 seconds. A second narrowed it to +25.000 through +25.714 seconds. Positive times are after the primary reading in the selected local apparent solar convention. The one-second reference bracket was +25 through +26 seconds.

For Walther’s first contact, the one-second replay placed the end of the Ascendant–Uranus trine between 21 and 20 seconds before the primary reading. At the last contact all the calculated signs, houses, and aspects agreed across the illustrative window.

In the polar Fortune case, the original endpoints gave the same results for sign, house, Fortune formula, and aspects. Refining the 60-second interval added 20 samples and found the temporary day formula, Aquarius and house 7 placements, and four aspect changes. The second pass narrowed the first formula change to +18.095 through +19.048 seconds. These brackets describe the calculated samples at the selected site and convention. They carry no estimate of observational error.

Run the replay from `web` with Next.js and the Python service running. Configure the extended DE441 profile for Walther and use Chart Ephemeris v0.29.1.

```sh
ASTRO_3D_TEST_URL=http://127.0.0.1:3000 \
  node scripts/benchmark-historical-time-windows.mjs > /tmp/historical-time-windows.json
```
