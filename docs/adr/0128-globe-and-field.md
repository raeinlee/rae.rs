# ADR-0128: The globe and the field

- Status: Proposed in the S3.8 and S3.9 PR. Accepted when the owner merges it.
- Date: 2026-12-25
- Slices: S3.8, S3.9 (`m3/s3.9-globe-and-field`)
- Requirements: R-ASC-02, R-ASC-04, R-ASC-06, R-ASC-07, R-CRY-16, R-NFR-02
- Builds on: ADR-0123 (scene copy), ADR-0124 (the coastlines), ADR-0127 (the torus island)

## Decision

1. **The walk ends at the point at infinity.** R-CRY-16 says the page walks k·G "until it reaches 𝒪".
   Each point stays 0.8 seconds, so the walk takes about 43 seconds and then rests there. A visitor's
   step from there goes to G again.
2. **A visitor's step ends the walk for good.** A tap, a click, Space or Enter moves one point on, and
   from then on only the visitor moves it. That is the page's way to stop the motion (WCAG 2.2.2).
   Holding a key down makes one step, not many.
3. **The globe turns eastward,** at the torus's speed. A drag moves the ground at the center exactly
   with the finger; nearer the edge it follows a little less closely. The view stops at 74° north and
   south, so north stays up and a drag near a pole doesn't whirl.
4. **The coastlines are fetched from `/globe-bitmask.bin`.** The page names the file in a `<link>`,
   because the private preview moves addresses in tags, not in scripts (ADR-0113). Until the file
   arrives, or if it never does, the globe stays the still frame the page was built with.
5. **The field is drawn larger than the other scenes,** because single dots are hard to see small.

## Rejected

- **Walking in a loop.** The motion would never end, and infinity would be one more stop.
- **A tap that pauses, and another that goes on.** R-ASC-07 gives the tap to stepping.
