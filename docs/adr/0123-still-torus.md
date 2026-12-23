# ADR-0123 — Optional home scene

2026-12-23 · R-ASC-01, R-ASC-03, R-ASC-05, R-ASC-06, R-ASC-08, R-CNT-11

## Decision

A site can omit `home.torus` from `site.yml`. In that case the home page leaves
out the whole figure and its spacing. When supplied, the group needs both a
nonblank `caption` for the visible math and a nonblank `description` for readers
who cannot see the drawing. A partial group stops the build and names the
missing field. The existing projection keeps these optional strings as written.

Scenes are pure functions of their own state and a grid. Passing the function to
`renderFrame` lets each page import only its scene. Grid dimensions count cells,
and the cell aspect is width divided by height. The static home frame uses
64 columns, 32 rows and the 0.6 fallback, giving a 6∶5 box. CSS scales the glyphs
and the reserved area together. Runtime measurement belongs to the motion PR.

## Consequences

Existing sites need no copy change. Captioned builds have a complete still
figure even if no script loads. The caption can wrap for larger text or long
copy. The main mock stays uncaptioned until the separate baseline review.
