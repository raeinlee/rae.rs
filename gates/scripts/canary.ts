// G-CANARY: drafts and redacted names stay out of what this code builds. Owner-controlled (whitepaper
// §6.1, "The publication gate", R-CNT-04, R-CNT-08, R-PUB-05; ADR-0152).
//
//   node gates/scripts/canary.ts      under the publish profile only; writes $GATE_RESULT
//
// The other checks look for drafts and names they know of. This one plants its own, new in each run,
// so it also proves that looking works: a draft, and a work entry with a redacted organisation. It
// plants them in a copy of the candidate's sources, in a folder of its own in the journal, and has
// the real steps prepare and build that copy, with the network denied as in the rehearsal. Neither
// the draft nor the name may be in any file or address of the result. The work entry itself must be:
// otherwise the copy never reached the build. The store's content/ is never written, and the copy
// is removed whatever happens.
//
// It builds in the code's folder, so it leaves another site in dist/. It runs before the step that
// puts the rehearsed site there.

import { randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Candidate } from '../../scripts/publish/candidate.ts';
import { prepareOffline, rehearseOffline } from '../../scripts/publish/offline.ts';
import { rehearse } from '../../scripts/publish/rehearse.ts';
import type { Ledger } from '../../scripts/publish/resolve.ts';
import { type Publication, previousBlock, publicationIn, readDocuments } from './publication.ts';
import { searchIn } from './redact.ts';

/** What one run plants. Every word of it is new, so nothing of the owner's can match. */
export interface Planted {
  draft: { id: string; title: string };
  /** The redacted organisation. */
  name: string;
  /** The title of the work entry that hides it, which the site does show. */
  entry: string;
}

/** A word no text holds: letters and digits alone, so every encoding leaves it as it is. */
const newWord = () => `canary${randomUUID().replaceAll('-', '')}`;

const newPlants = (): Planted => ({
  draft: { id: newWord(), title: `Planted draft ${newWord()}` },
  name: `Planted ${newWord()} Society`,
  entry: `Planted entry ${newWord()}`,
});

const source = (fields: string[], body: string) =>
  ['---', ...fields, '---', '', body, ''].join('\n');

const draftSource = ({ draft: { title } }: Planted): string =>
  source([`title: "${title}"`, `summary: "${title}"`, 'date: 2026-01-01'], title);

const entrySource = ({ name, entry }: Planted): string =>
  source(
    [
      `title: "${entry}"`,
      'role: "Planted"',
      `org: "${name}"`,
      'orgVisibility: redacted',
      'orgDescriptor: "A planted organisation"',
      'period: { start: "2026-01" }',
      'order: 1',
    ],
    'Planted.',
  );

/** A store of its own in the journal: the candidate's sources and the plants. */
function plantedStore({ place }: Publication, planted: Planted): string {
  const store = mkdtempSync(join(place, 'canary-'));
  const plant = (path: string, text: string) => {
    mkdirSync(dirname(join(store, 'content', path)), { recursive: true });
    writeFileSync(join(store, 'content', path), text);
  };
  cpSync(join(place, 'content'), join(store, 'content'), { recursive: true });
  plant(`drafts/posts/${planted.draft.id}.md`, draftSource(planted));
  plant(`work/${planted.draft.id}-entry.md`, entrySource(planted));
  return store;
}

/** Prepares and builds the planted store as a publication would. Returns the built site's folder. */
function buildPlanted(io: CanaryIo, publication: Publication, store: string): string {
  const tip = previousBlock(publication);
  const records = readDocuments(join(publication.place, 'ledger'))
    .sort((a, b) => Number.parseInt(a.path, 10) - Number.parseInt(b.path, 10))
    .slice(0, -1)
    .map(({ bytes }) => bytes);
  // The ledger was verified when the publication started, and no step below reads more of it.
  const ledger = { chain: { blocks: [tip] }, records } as unknown as Ledger;
  // Never the no-op: no state holds these plants.
  const candidate = prepareOffline(store, publication.candidate.code, tip) as Candidate;
  rehearse(store, candidate, ledger, (place) => io.build(io.root, place));
  return join(store, 'journal', String(candidate.height), 'rehearsal');
}

/** Where the plants are in a built site, and whether the work entry got there. */
function search(site: string, { draft, name, entry }: Planted) {
  const files = readDocuments(site).sort((a, b) => (a.path < b.path ? -1 : 1));
  const found: string[] = [];
  let reached = false;
  for (const { path, bytes } of files) {
    const holds = searchIn(path, bytes);
    if (path.includes(`${draft.id}/`) || path.includes(`${draft.id}.`) || holds(draft.title)) {
      found.push(`rehearsal/${path} holds the planted draft.`);
    }
    if (holds(name)) found.push(`rehearsal/${path} holds the planted redacted name.`);
    reached ||= holds(entry);
  }
  return { files: files.length, found, reached };
}

function check(io: CanaryIo, publication: Publication, planted: Planted) {
  const store = plantedStore(publication, planted);
  try {
    const { files, found, reached } = search(buildPlanted(io, publication, store), planted);
    const unproven = 'The planted work entry is not in the build, so the canary proves nothing.';
    return { files, found: found.length, problems: reached ? found : [...found, unproven] };
  } catch (error) {
    return { files: 0, found: 0, problems: [(error as Error).message] };
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}

export interface CanaryIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  publication: Publication | undefined;
  /** Builds the candidate in a journal folder with the code in `root`; returns the exit status. */
  build: (root: string, place: string) => number;
}

/** Runs G-CANARY with new plants. Returns the exit code: 0 pass, 1 fail. */
export function canaryGate(io: CanaryIo, planted: Planted = newPlants()): number {
  if (!io.publication) {
    io.write('canary: FAIL. It runs under the publish profile only.\n');
    return 1;
  }
  const { files, found, problems } = check(io, io.publication, planted);
  const value = `a draft and a redacted name, in ${found} place(s) of ${files} file(s)`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\ncanary: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  if (io.resultFile) {
    writeFileSync(
      io.resultFile,
      JSON.stringify({ value, metrics: { files, found }, problems }, null, 2),
    );
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = canaryGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    publication: publicationIn(process.env),
    build: rehearseOffline,
  });
}
