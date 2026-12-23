# ADR-0124 — Sample Natural Earth at build time

2026-12-23 · R-ASC-02, R-NFR-02, R-NFR-08

## Decision

Keep the unmodified [Natural Earth 1:110m land polygons](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/)
from the [v5.1.2 GeoJSON release](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_land.geojson)
in `scripts/ne_110m_land.geojson`. The data is [public domain](https://www.naturalearthdata.com/about/terms-of-use/).
Its SHA-256 is `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`.

The build helper `landBitmask()` samples each 3° square at its center, starting
at 178.5° W, 88.5° N and moving east, then south. A ray crossing an odd number
of polygon edges marks land. This includes holes in the count and omits islands
too small to contain a sample. Pack 120 columns by 60 rows into 900 bytes,
most significant bit first, with one for land. There are 2,394 land samples.
An independent pass over the coordinates supplied the expected digest in the test.

To reproduce the bytes offline from the repository root with the pinned Node version,
run `node --input-type=module -e "import {landBitmask} from './scripts/globe-bitmask.ts'; process.stdout.write(landBitmask())" > .cache/globe-bitmask.bin`.

## Consequences

The scene receives only the bytes. The About page in PR 6 will call the helper at
build time and serve the result under a filename containing `bitmask` for G-JS.
The polygon source and rasterizer stay on the build machine. No new dependency
or network request is needed to build the site.
