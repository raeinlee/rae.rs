// pnpm vpw <command>: the owner's publication tool (§4.6). Everything it does is in scripts/publish/.

import { run } from './publish/cli.ts';

await run(process.argv.slice(2), process.cwd());
