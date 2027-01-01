// pnpm preview:private (R-PUB-04, §2.5, §4.6.1, ADR-0113, ADR-0154): the private preview, built and
// served by the adopted code from its clean extract. The preview itself is in src/lib/preview/.

import { resolve } from 'node:path';
import { defaultIo, type Proc, parse, run, USAGE } from '../../src/lib/preview/cli.ts';
import { enterAdopted } from './enter.ts';

/** What the command does to the world. */
export interface PreviewIo {
  print(line: string): void;
  enter: typeof enterAdopted;
  /** Runs the preview of the code in `home`. */
  run(argv: string[], home: string): Promise<void>;
  proc: Pick<Proc, 'exitCode'>;
}

export const previewIo: PreviewIo = {
  print: defaultIo.print,
  enter: enterAdopted,
  run,
  proc: process,
};

/** Runs the command, or hands over to the adopted code, and sets the exit status. */
export async function previewAdopted(
  argv: string[],
  cwd: string,
  io: PreviewIo = previewIo,
): Promise<void> {
  const args = parse(argv);
  if (!args) {
    io.print(USAGE);
    io.proc.exitCode = 2;
    return;
  }
  const store = resolve(cwd, args.store);
  try {
    const entered = await io.enter(store, 'scripts/preview-private.ts', argv);
    if (typeof entered === 'number') io.proc.exitCode = entered;
    else await io.run([store, '--port', String(args.port)], entered.home);
  } catch (error) {
    io.print((error as Error).message);
    io.proc.exitCode = 1;
  }
}
