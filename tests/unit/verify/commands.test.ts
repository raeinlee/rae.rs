// The command-line procedure (R-CRY-12, R-CNT-09). The commands are run by hand against a preview
// when they change: protocol v1 is frozen, so they don't drift with the code.

import { expect, it } from 'vitest';
import { commandLines } from '../../../src/lib/verify/commands.ts';

it('asks only the given site, and starts from a document every site has', () => {
  const { document, proof, chain } = commandLines('https://site.example/');
  expect(document).toMatch(/^site=https:\/\/site\.example\/\ndoc=site\.json\n/);
  expect(`${document}${proof}${chain}`.match(/https?:/g)).toHaveLength(1);
});

it('sets no variable the shells keep for themselves', () => {
  const all = Object.values(commandLines('https://site.example/')).join('\n');
  // In zsh, macOS's default shell, assigning `path` empties the command search path.
  expect(all).not.toMatch(/\b(?:path|status|argv|PATH)=/);
});
