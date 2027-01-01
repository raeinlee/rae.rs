// G-CANDIDATE: a rehearsed site serves exactly what the owner's sources project to, and shows all of
// it. Owner-controlled (whitepaper §4.4.5, §6.1, "The publication gate"; ADR-0152).
//
//   node gates/scripts/candidate.ts      under the publish profile only; writes $GATE_RESULT
//
// A block certifies documents for good, so these are checked before the owner signs. It fails when:
// - the journal's sources break the publishable tree, a schema or a Markdown check, hold a draft or
//   are marked mock;
// - the candidate's documents are not what its sources project to, or change when projected again;
// - state.json's root is not theirs;
// - dist/ serves another set of documents, another manifest, or a private build's draft list;
// - a page doesn't show a text its document commits (rendered.ts).

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOCK_TREE } from '../../src/lib/content/collections.ts';
import { PREVIEW_FILE, prepare } from '../../src/lib/content/prepare.ts';
import type { ProjectedDocument } from '../../src/lib/snapshot/document.ts';
import { buildManifest, isDocumentPath, manifestBytes } from '../../src/lib/snapshot/manifest.ts';
import { projectSource } from '../../src/lib/snapshot/project.ts';
import { type Publication, publicationIn, readDocuments } from './publication.ts';
import { unshownText } from './rendered.ts';

const MANIFEST = 'manifest.json';

const sameBytes = (a: Uint8Array | undefined, b: Uint8Array | undefined): boolean =>
  a !== undefined && b !== undefined && Buffer.from(a).equals(b);

/** The paths whose bytes differ between two sets of documents, or that only one of them has. */
function differing(a: readonly ProjectedDocument[], b: readonly ProjectedDocument[]): string[] {
  const [inA, inB] = [a, b].map((set) => new Map(set.map((d) => [d.path, d.bytes]))) as [
    Map<string, Uint8Array>,
    Map<string, Uint8Array>,
  ];
  const paths = [...new Set([...inA.keys(), ...inB.keys()])].sort();
  return paths.filter((path) => !sameBytes(inA.get(path), inB.get(path)));
}

/** What the journal's sources project to. Preparation checks them as production does. */
function projected(content: string): { documents: ProjectedDocument[]; problems: string[] } {
  const scratch = mkdtempSync(join(tmpdir(), 'g-candidate-'));
  const target = join(scratch, 'content');
  const problems: string[] = [];
  const attempt = <T>(work: () => T[]): T[] => {
    try {
      return work();
    } catch (error) {
      problems.push(`content/${(error as Error).message}`);
      return [];
    }
  };
  try {
    const mode = { mode: 'production', tree: content, mock: MOCK_TREE, target } as const;
    const documents = attempt(() => prepare(mode)).flatMap((path) =>
      attempt(() => [projectSource(path, readFileSync(join(target, path)))]),
    );
    return { documents, problems };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The documents that change when they are projected again: JSON is read as the YAML it also is. */
export function reprojected(
  documents: readonly ProjectedDocument[],
  project: typeof projectSource = projectSource,
): string[] {
  return documents
    .filter((d) => !sameBytes(project(d.path.replace(/\.json$/, '.yml'), d.bytes).bytes, d.bytes))
    .map(({ path }) => `${path} projects to other bytes when it is projected again (§4.4.5).`);
}

/** What is wrong with what dist/ serves, given the candidate's documents. */
function servedProblems(dist: string, documents: ProjectedDocument[], height: number): string[] {
  const files = readDocuments(dist);
  const served = files.filter(({ path }) => isDocumentPath(path));
  const manifest = files.find(({ path }) => path === MANIFEST)?.bytes;
  const problems = differing(documents, served).map(
    (path) => `dist/${path} is not the candidate's document.`,
  );
  if (!sameBytes(manifest, manifestBytes(buildManifest(height, documents)))) {
    problems.push(`dist/${MANIFEST} is not the candidate's manifest.`);
  }
  if (existsSync(join(dist, PREVIEW_FILE))) {
    problems.push(`dist/${PREVIEW_FILE} lists drafts: this is a private build.`);
  }
  return [...problems, ...unshownText(documents, dist)];
}

function check(root: string, { place, candidate }: Publication) {
  const { documents, problems } = projected(join(place, 'content'));
  if (existsSync(join(place, 'content/drafts'))) {
    problems.push('content/drafts/ is in the journal, which never holds a draft.');
  }
  // Sources the projection refuses have no documents to compare with.
  if (problems.length > 0) return { documents, problems };
  const stray = differing(documents, readDocuments(join(place, 'documents')));
  problems.push(...stray.map((path) => `documents/${path} is not what content/ projects to.`));
  if (buildManifest(candidate.height, documents).root !== candidate.root) {
    problems.push('state.json names another root than its documents have.');
  }
  problems.push(...reprojected(documents));
  problems.push(...servedProblems(join(root, 'dist'), documents, candidate.height));
  return { documents, problems };
}

export interface CandidateIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  publication: Publication | undefined;
}

/** Runs G-CANDIDATE. Returns the exit code: 0 pass, 1 fail. */
export function candidateGate(io: CandidateIo): number {
  if (!io.publication) {
    io.write('candidate: FAIL. It runs under the publish profile only.\n');
    return 1;
  }
  const { documents, problems } = check(io.root, io.publication);
  const value = `${documents.length} document(s), ${problems.length} problem(s)`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\ncandidate: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  if (io.resultFile) {
    const metrics = { documents: documents.length, problems: problems.length };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, problems }, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = candidateGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    publication: publicationIn(process.env),
  });
}
