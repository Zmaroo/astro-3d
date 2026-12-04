# Jupiter replay image provenance

The replay uses nine published Hubble Outer Planet Atmospheres Legacy (OPAL) images from the [ESA/Hubble montage heic2416b](https://esahubble.org/images/heic2416b/), released December 9, 2024. The image credit appears in the app verbatim.

> NASA, ESA, A. Simon (GSFC), M. Wong (UC Berkeley), J. DePasquale (STScI)

ESA/Hubble publishes the montage under [CC BY 4.0 with credit and link requirements](https://esahubble.org/public/copyright/). Each frame retains the year shown on the montage. The published montage skips from 2022 to 2024. NASA identifies the instrument as WFC3/UVIS and the display channels as F395N (blue), F502N (green), and F631N (red). [NASA data description](https://science.nasa.gov/asset/hubble/opal-jupiter-observations/) · [OPAL archive and observation programs](https://archive.stsci.edu/hlsp/opal) · [OPAL data DOI](https://doi.org/10.17909/T9G593)

## Local image derivatives

The source is the [full-size ESA/Hubble TIFF](https://esahubble.org/media/archives/images/original/heic2416b.tif), 4,553 × 4,320 pixels, SHA-256 `8f3aeafafb45cf14d8c958f6bb999f684f109e1e246bc8682cbe862ebe8126be`. Each frame is a 1,336 × 1,180 crop at the top-left origin listed below, resized by half and exported as 668 × 590 WebP at quality 86 using cwebp. This removes the printed year labels and montage dividers. The crops retain the source colors and relative scale. Each frame preserves the published viewing angle. The replay advances through the original snapshots with no synthetic intermediate frames.

| Observation year | Original crop origin (px) | Local frame | SHA-256 |
| --- | --- | --- | --- |
| 2015 | (91, 124) | [heic2416b-2015.webp](public/textures/replays/jupiter/heic2416b-2015.webp) | `d2fd80f5674833783232def211aa9c48b247ca4cc398991eb279acedf88a2020` |
| 2016 | (1608, 124) | [heic2416b-2016.webp](public/textures/replays/jupiter/heic2416b-2016.webp) | `c3ea7e8be8c8c21ea253bd703df086cffdf8dbb59d355c90b6752e5a43769043` |
| 2017 | (3126, 124) | [heic2416b-2017.webp](public/textures/replays/jupiter/heic2416b-2017.webp) | `4826442aeabd6e43125855ed00cd1cf6c4a036e012dcd28f8323bb2c2105bd61` |
| 2018 | (91, 1569) | [heic2416b-2018.webp](public/textures/replays/jupiter/heic2416b-2018.webp) | `eb5dba8f099b2728d28ebca6b54ff46375ea4948feec71a169e7099755956d60` |
| 2019 | (1608, 1569) | [heic2416b-2019.webp](public/textures/replays/jupiter/heic2416b-2019.webp) | `a5fb6fca478bb70cbc56565721df366130309a9d0554cb44f650b13672ddf3d2` |
| 2020 | (3126, 1569) | [heic2416b-2020.webp](public/textures/replays/jupiter/heic2416b-2020.webp) | `5db1bcf5af865e5bbbc21770b2e5ee80294b9431048d57a14416d2d5bc31e8cf` |
| 2021 | (91, 3013) | [heic2416b-2021.webp](public/textures/replays/jupiter/heic2416b-2021.webp) | `b195d0f280c01bc1e784904cc269c2a74bfc7d950f7b1f49702f7f15e930208a` |
| 2022 | (1608, 3013) | [heic2416b-2022.webp](public/textures/replays/jupiter/heic2416b-2022.webp) | `e6a53cf2f9ced990752321258b921b103aa30201cbb8e3f6a37130683a4ffd6c` |
| 2024 | (3126, 3013) | [heic2416b-2024.webp](public/textures/replays/jupiter/heic2416b-2024.webp) | `3f482fc93f75e858263c282059f52d0d7c54de317a52215d6b11514df99263bd` |
