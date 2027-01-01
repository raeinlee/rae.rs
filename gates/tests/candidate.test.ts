// G-CANDIDATE: a rehearsed site serves exactly what its sources project to, and shows all of it
// (whitepaper §4.4.5, §6.1, ADR-0152).

import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { candidateGate } from '../scripts/candidate.ts';
import { readPublication } from '../scripts/publication.ts';
import { gateRoot, ROOT, testStore, write } from './publication-store.ts';

const POST = 'posts/sample-low-tide.md';

function setup() {
  const { place } = testStore();
  const root = gateRoot(place);
  const said: string[] = [];
  const resultFile = join(root, 'result.json');
  const run = () => {
    const io = { root, resultFile, write: (t: string) => void said.push(t) };
    const code = candidateGate({ ...io, publication: readPublication(place) });
    return { code, ...JSON.parse(readFileSync(resultFile, 'utf8')) };
  };
  const change = (file: string, from: string | RegExp, to: string) =>
    writeFileSync(file, readFileSync(file, 'utf8').replace(from, to));
  return { place, root, dist: join(root, 'dist'), run, change, output: () => said.join('') };
}

describe('candidateGate', () => {
  it('passes a rehearsed candidate', () => {
    const s = setup();
    expect(s.run()).toEqual({
      code: 0,
      value: '5 document(s), 0 problem(s)',
      metrics: { documents: 5, problems: 0 },
      problems: [],
    });
    expect(s.output()).toContain('candidate: PASS. 5 document(s), 0 problem(s).');
  });

  it.each<[string, (s: ReturnType<typeof setup>) => void, string]>([
    [
      'a source the schema refuses',
      (s) => s.change(join(s.place, 'content', POST), /summary: .*\n/, ''),
      `content/${POST}: breaks the schema`,
    ],
    [
      'a source with an HTML comment',
      (s) => s.change(join(s.place, 'content', POST), 'The sample', 'The <!-- note --> sample'),
      `content/${POST}: has an HTML comment on line`,
    ],
    [
      'a draft key',
      (s) => s.change(join(s.place, 'content', POST), 'title:', 'draft: true\ntitle:'),
      `content/${POST} has a draft key`,
    ],
    [
      'a mock mark',
      (s) => s.change(join(s.place, 'content', POST), 'title:', 'mock: true\ntitle:'),
      `content/${POST} is marked mock`,
    ],
    [
      'a drafts folder in the journal',
      (s) => write(join(s.place, 'content/drafts/posts/a.md'), ''),
      'content/drafts/ is in the journal, which never holds a draft.',
    ],
    [
      'a source edited after the candidate was prepared',
      (s) => s.change(join(s.place, 'content', POST), 'never happened', 'happened'),
      `documents/${POST} is not what content/ projects to.`,
    ],
    [
      'a document without a source',
      (s) => write(join(s.place, 'documents/posts/b.md'), 'x'),
      'documents/posts/b.md is not what content/ projects to.',
    ],
    [
      'a document the site serves otherwise',
      (s) => s.change(join(s.dist, POST), 'never happened', 'happened'),
      `dist/${POST} is not the candidate's document.`,
    ],
    [
      'a document the site does not serve',
      (s) => rmSync(join(s.dist, POST)),
      `dist/${POST} is not the candidate's document.`,
    ],
    [
      'a served document that is not committed',
      (s) => write(join(s.dist, 'work/b.md'), 'x'),
      "dist/work/b.md is not the candidate's document.",
    ],
    [
      'another manifest',
      (s) => s.change(join(s.dist, 'manifest.json'), '"height":1', '"height":2'),
      "dist/manifest.json is not the candidate's manifest.",
    ],
    [
      'another root in the journal',
      (s) => s.change(join(s.place, 'state.json'), /"root":"../, '"root":"zz'),
      'state.json names another root than its documents have.',
    ],
    [
      'a build with a draft list',
      (s) => write(join(s.dist, 'preview.json'), '{}'),
      'dist/preview.json lists drafts: this is a private build.',
    ],
    [
      'text the page does not show',
      (s) => s.change(join(s.dist, 'posts/sample-low-tide/index.html'), 'never happened', ''),
      `${POST}: line 5 is published, but posts/sample-low-tide/index.html does not show it.`,
    ],
  ])('fails %s', (_, damage, problem) => {
    const s = setup();
    damage(s);
    const { code, problems } = s.run();
    expect(code).toBe(1);
    expect(problems.join('\n')).toContain(problem);
    expect(s.output()).toContain('candidate: FAIL.');
  });
});

describe('a projection that is not idempotent', () => {
  it('fails, naming the document', async () => {
    const { reprojected } = await import('../scripts/candidate.ts');
    const document = { path: 'log/a.json', bytes: new TextEncoder().encode('{"b":1}') };
    const other = { path: 'log/a.json', bytes: new TextEncoder().encode('{"b":2}') };
    const seen: string[] = [];
    const project = (path: string) => {
      seen.push(path);
      return other;
    };
    expect(reprojected([document], project)).toEqual([
      'log/a.json projects to other bytes when it is projected again (§4.4.5).',
    ]);
    expect(reprojected([document], () => document)).toEqual([]);
    expect(seen).toEqual(['log/a.yml']);
  });
});

describe('candidate.ts on the command line', () => {
  const run = (env: NodeJS.ProcessEnv, cwd: string) =>
    spawnSync(process.execPath, [join(ROOT, 'gates/scripts/candidate.ts')], {
      cwd,
      env: { ...process.env, ...env },
      encoding: 'utf8',
    });

  it('checks the publication in the environment, and nothing outside the publish profile', () => {
    const store = testStore();
    // A tab in a code sample: the one control character but LF that a body may hold (§4.4.5).
    store.edit(POST, (text) => `${text}\n\`\`\`go\n\treturn nil\n\`\`\`\n`);
    store.again();
    const { place } = store;
    const root = gateRoot(place);
    const pass = run({ GAUNTLET_PROFILE: 'publish', PUBLICATION: place, GATE_RESULT: '' }, root);
    expect([pass.status, pass.stdout]).toEqual([0, expect.stringContaining('candidate: PASS')]);
    const none = run({ GAUNTLET_PROFILE: 'pr', PUBLICATION: place, GATE_RESULT: '' }, root);
    expect([none.status, none.stdout]).toEqual([
      1,
      expect.stringContaining('publish profile only'),
    ]);
  });
});

describe('the published work schema, as plain Node runs it', () => {
  // The gate runs src/lib/ in Node itself, which strips types and so gives the code other columns than
  // Vite does. The coverage report then counts a schema's check once for each, and a check only Vite
  // ran looks untested (ADR-0152). This runs it in Node as well.
  const SCRIPT = `
    const { workDocumentSchema } = await import('./src/lib/content/collections.ts');
    const entries = JSON.parse(process.argv[1]);
    console.log(JSON.stringify(entries.map((e) => workDocumentSchema.safeParse(e).success)));`;

  it('takes an organisation exactly when it is named (R-CNT-08)', () => {
    const entry = { title: 'A', role: 'B', period: { start: '2026-01' }, order: 1 };
    const named = { ...entry, orgVisibility: 'named' };
    const redacted = { ...entry, orgVisibility: 'redacted', orgDescriptor: 'A society' };
    const entries = [{ ...named, org: 'C' }, named, redacted, { ...redacted, org: 'C' }];
    const args = ['--input-type=module', '-e', SCRIPT, JSON.stringify(entries)];
    const out = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
    expect(out.stdout.trim(), out.stderr).toBe('[true,false,true,false]');
  });
});
