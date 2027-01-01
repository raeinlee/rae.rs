#!/usr/bin/env node
// vpw-sign: the signer (whitepaper §4.4.9). It runs in the Signer account, and everything it does
// is in src/.

import { run } from './src/terminal.ts';

await run(process);
