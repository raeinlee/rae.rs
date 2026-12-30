// Preparing the candidate, as offline.ts runs it: a process of its own, without the network
// (ADR-0145). It is asked on standard input, as {store, code, tip}. It answers with the candidate,
// or null for the no-op, on standard output, or with the reason alone on standard error.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prepareCandidate } from './candidate.ts';

/** What the process does: its exit status, and what it says. */
export function step(asked: string): { status: number; out: string } {
  const { store, code, tip } = JSON.parse(asked);
  try {
    return { status: 0, out: JSON.stringify(prepareCandidate(store, code, tip) ?? null) };
  } catch (error) {
    return { status: 1, out: (error as Error).message };
  }
}

/** Answers on `proc`'s streams, and sets its exit status. */
export function answer(asked: string, proc: Answering = process): void {
  const { status, out } = step(asked);
  (status === 0 ? proc.stdout : proc.stderr).write(out);
  proc.exitCode = status;
}

/** The part of `process` that answer uses. */
interface Answering {
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
  exitCode?: number | string | null | undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) answer(readFileSync(0, 'utf8'));
