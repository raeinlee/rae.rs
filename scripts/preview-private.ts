// pnpm preview:private <store> [--port <n>]: the owner's private preview (R-PUB-04, ADR-0113).
// Everything it does is in src/lib/preview/cli.ts.

import { run } from '../src/lib/preview/cli.ts';

await run(process.argv.slice(2), process.cwd());
