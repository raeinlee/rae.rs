// pnpm preview:private <store> [--port <n>]: the owner's private preview (R-PUB-04, ADR-0113), run by
// the adopted code (ADR-0154). Everything it does is in scripts/publish/preview.ts.

import { previewAdopted } from './publish/preview.ts';

await previewAdopted(process.argv.slice(2), process.cwd());
