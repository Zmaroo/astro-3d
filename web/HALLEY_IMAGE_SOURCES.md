# Halley’s Comet photograph

`public/textures/halley/giotto-halley.webp` shows Halley’s nucleus and bright dust activity in a single clear-filter exposure from the ESA Giotto spacecraft’s Halley Multicolour Camera. The NASA Planetary Data System (PDS) product is `HMC01838`, instrument image `3460`, sensor `C`, observation `043460`, captured at `1986-03-13T23:59:43.047Z` about 199 seconds before closest approach. The field scale is 0.30475 km per pixel. [PDS image label](https://pds.nasa.gov/data/gio-c-hmc-3-rdr-halley-v1.0/hal_0025/giotto/hmc/mdm/sensor_c/hmc01838.lbl) · [Image header](https://pds.nasa.gov/data/gio-c-hmc-3-rdr-halley-v1.0/hal_0025/giotto/hmc/mdm/sensor_c/hmc01838.hdr)

Credit the ESA/Giotto Halley Multicolour Camera team and NASA Planetary Data System. NASA’s Open Data Portal lists the exact archived release, `GIO-C-HMC-3-RDR-HALLEY-V1.0`, as `us-pd` with the U.S. Public Domain label. The web image uses the archived pixel values directly. The separately published Giotto composites have their own image credits and usage terms. [NASA Open Data license record](https://data.nasa.gov/dataset/giotto-halley-multicolor-camera-images-v1-0-30253) · [PDS dataset and instrument team citation](https://pds.nasa.gov/ds-view/pds/viewDataset.jsp?dsid=GIO-C-HMC-3-RDR-HALLEY-V1.0)

Read the first 76 × 80 values of `hmc01838.img` as signed 16-bit big-endian pixels. Vertically flip the rows as specified in the instrument guide. For display, map `378` to black and `17820` to white, clip the normalized intensity to `[0, 1]`, raise it to the power `0.85`, and round it to 8-bit grayscale. Resize the full frame to 456 × 480 with Pillow 13.0.0’s Lanczos resampler and encode using `cwebp 1.6.0 -q 88 -m 6`. [Original image data](https://pds.nasa.gov/data/gio-c-hmc-3-rdr-halley-v1.0/hal_0025/giotto/hmc/mdm/sensor_c/hmc01838.img) · [Instrument guide](https://pds.nasa.gov/data/gio-c-hmc-3-rdr-halley-v1.0/hal_0025/giotto/hmc/hmcguide.doc)

| File | SHA-256 |
| --- | --- |
| `hmc01838.img` | `b45dfcc1713ad24edd63c6622592525870d30a1b917e921b2bab59958869bc12` |
| `hmc01838.hdr` | `0beab2e4cab769ca0a409d532d7e8e75a8ccb1571407814357e2b7cb8b346a53` |
| `hmc01838.lbl` | `a8ea7092a1152b581a492c5da12d6e59a90dbcd3442087cf131c4b0359add07b` |
| `giotto-halley.webp` | `e1aa994f2f8b540850ba07d8aa5a1387b8fc9fc46776d7c295845ec3230f1a77` |

ESA’s technical archive places Giotto’s closest approach at `1986-03-14 00:03:01.84 UT` in spacecraft event time, 596 km from the comet. The 1986 visit shortcut uses `1986-03-14T00:03:02Z` at whole-second precision. [ESA Giotto archive](https://esdcdoi.esac.esa.int/doi/html/data/planetary/GIOTTO/GIO-C-IMS-3-RDR-HERS-HALLEY.html) · [Max Planck Institute instrument team](https://www2.mps.mpg.de/en/projekte/giotto/hmc/#returned)
