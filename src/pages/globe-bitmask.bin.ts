// The globe's coastlines (R-ASC-02): 900 bytes drawn from Natural Earth's polygons when the site
// is built. G-JS counts the file with /about/'s scripts by the word "bitmask" (ADR-0124).
import { landBitmask } from '../../scripts/globe-bitmask.ts';

export const GET = () => new Response(landBitmask() as Uint8Array<ArrayBuffer>);
