# Pluto in Astro-3D

The solar-system scene uses the Chart Ephemeris geometric-state batch and its pinned JPL DE440 kernel. When the browser requests `includePluto`, the service evaluates NAIF target 9 relative to Earth's center, rotates it into the scene's true ecliptic and equinox of date, and returns it with the planet samples in AU. Target 9 is the Pluto system barycenter. The display exaggerates Pluto's size and uses an illustrative texture orientation, consistent with the other planets' visualization scale. Pluto is available when the local engine has coverage. [Chart Ephemeris v0.25.1](https://github.com/Zmaroo/chart-ephemeris/releases/tag/v0.25.1) · [JPL DE440](https://ssd.jpl.nasa.gov/planets/eph_export.html)

- `public/textures/pluto/pluto-albedo.webp` is a 1024 × 512 WebP derived from the USGS public-domain Pluto New Horizons Global Mosaic. The equirectangular source preserves the grayscale surface and the dark unmapped region in the south. The map credits NASA, Johns Hopkins University Applied Physics Laboratory, Southwest Research Institute, and Lunar and Planetary Institute. [USGS mosaic and reuse terms](https://www.usgs.gov/media/images/pluto-global-mosaic-new-horizons-july-2017)
- `public/textures/pluto/pluto-portrait.webp` is a 640 × 360 WebP derived from NASA's New Horizons true-color Pluto portrait, product PIA19857. Image credit is NASA/Johns Hopkins University Applied Physics Laboratory/Southwest Research Institute. [NASA image record](https://science.nasa.gov/resource/pluto-in-true-color/) · [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)

| Asset | Original JPEG SHA-256 | Local WebP SHA-256 |
| --- | --- | --- |
| USGS Pluto mosaic | `0553f3a4543d39e604104eb09195ed887d20bae85d83c4afa06f09d46454fb9e` | `c69d36bb854949bb452dacc64cd8271ae1cf36e06cb23678e6bdcbdd01267515` |
| NASA Pluto portrait | `b07f17f412b3fc4c7663c245e611fb83657eec271f4176c9b80a52e8fa0588e5` | `f160a340c2179be3cdbe134fb045569bc6fa600ac7dfb6dd0a8945d7c0d62678` |
