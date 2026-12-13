// G-BOUNDARY: the editorial boundary. Owner-controlled (whitepaper §2.3, §6.1; ADR-0074, ADR-0103).
//
//   node gates/scripts/boundary.ts   run from the repo root; writes $GATE_RESULT
//
// The repository holds no real content, whoever committed it. Over the tree being merged (the
// files git tracks, so CI's merge commit and G-SELF's committed patch), the gate fails when:
// - any file is under src/content/ outside src/content/_mock/;
// - a content file under src/content/_mock/ (Markdown or YAML) is not marked `mock: true`;
// - a file under src/content/ is not a regular file: a link is never followed.
// Replaces G-HUMAN, which read commit trailers (ADR-0074).

import { lstatSync, realpathSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addToResult, type GateIo, git } from './labels.ts';
import { isRecord, readData } from './mock.ts';

export const CONTENT_DIR = 'src/content';
export const MOCK_DIR = 'src/content/_mock';
const CONTENT_EXT = new Set(['.md', '.mdx', '.yml', '.yaml']);

const isRegular = (root: string, file: string) => {
  try {
    return lstatSync(join(root, file)).isFile();
  } catch {
    return false;
  }
};

/** What is wrong with one tracked file under src/content/, or null; and whether it was read. */
function fileProblem(root: string, file: string): { problem: string | null; read: boolean } {
  if (!file.startsWith(`${MOCK_DIR}/`)) {
    const problem = `${file} is under ${CONTENT_DIR}/ but outside ${MOCK_DIR}/: the repository holds no real content (§2.3, ADR-0074).`;
    return { problem, read: false };
  }
  if (!isRegular(root, file)) {
    const problem = `${file} is not a regular file. Content files must be regular files (ADR-0103).`;
    return { problem, read: false };
  }
  if (!CONTENT_EXT.has(extname(file).toLowerCase())) return { problem: null, read: false };
  try {
    const data = readData(root, file);
    const marked = isRecord(data) && data.mock === true;
    return {
      problem: marked ? null : `${file} is not marked "mock: true" (§2.3, ADR-0074).`,
      read: true,
    };
  } catch (err) {
    return { problem: (err as Error).message, read: true };
  }
}

/** The tracked files under src/content/, how many were read, and what is wrong with them. */
function checkFiles(root: string, files: string[]): { read: number; problems: string[] } {
  const problems: string[] = [];
  let read = 0;
  for (const file of files) {
    const found = fileProblem(root, file);
    if (found.read) read += 1;
    if (found.problem !== null) problems.push(found.problem);
  }
  return { read, problems };
}

/** Runs G-BOUNDARY. Returns the exit code: 0 pass, 1 fail. */
export function boundaryGate(io: GateIo): number {
  const listed = git(io.root, ['ls-files', '-z', '--', `${CONTENT_DIR}/`]);
  const files = listed === null ? null : listed.split('\0').filter((f) => f !== '');
  const { read, problems } =
    files === null
      ? { read: 0, problems: [`cannot list the files git tracks under ${CONTENT_DIR}/.`] }
      : checkFiles(io.root, files);
  const value =
    files === null
      ? 'no files checked'
      : `${files.length} files under ${CONTENT_DIR}/, ${read} mock content files checked`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\nboundary: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  addToResult(io.resultFile, value, problems, {});
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = boundaryGate({
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
