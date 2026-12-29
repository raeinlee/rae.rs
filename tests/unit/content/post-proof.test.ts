// What a post's verification section shows (R-CNT-03, R-CRY-02, R-CRY-11, ADR-0140), read from the
// documents and the manifest the build wrote. Expected hashes come from the files' own bytes.

import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildContent } from '../../../src/lib/content/build.ts';
import { buildChain, CHAIN_ROOT } from '../../../src/lib/content/chain.ts';
import { DOCUMENTS_ROOT, MOCK_TREE } from '../../../src/lib/content/collections.ts';
import { loadPostProof } from '../../../src/lib/content/post-proof.ts';
import { hexToBytes } from '../../../src/lib/crypto/hex.ts';
import { SITE_ADDRESS } from '../../../src/lib/page/feeds.ts';
import { leafHash, verifyInclusion } from '../../../src/lib/snapshot/merkle.ts';

const SAMPLE_SITE = 'tests/fixtures/sample-site';
const POST = 'one-character';

function project(env: Record<string, string>) {
  const cwd = mkdtempSync(join(tmpdir(), 'post-proof-'));
  for (const path of [MOCK_TREE, SAMPLE_SITE, 'tests/fixtures/chain']) {
    cpSync(path, join(cwd, path), { recursive: true });
  }
  buildContent(env, cwd, { has: () => false } as never);
  buildChain(env, cwd);
  return cwd;
}

describe("a post's proof in a preview build", () => {
  let cwd: string;
  beforeAll(() => {
    cwd = project({});
  });
  const shown = () => loadPostProof(POST, {}, cwd);

  it("gives the document's path and the SHA-256 of its bytes", () => {
    const bytes = readFileSync(join(cwd, DOCUMENTS_ROOT, `posts/${POST}.md`));
    expect(shown()).toMatchObject({
      path: `/posts/${POST}.md`,
      hash: createHash('sha256').update(bytes).digest('hex'),
    });
  });

  it("gives the command that hashes the document at the site's address", () => {
    expect(shown().command).toBe(`curl -s ${SITE_ADDRESS}posts/${POST}.md | sha256sum`);
  });

  it("gives the tip's height and root, and a proof that ties the hash to that root", () => {
    const { header } = JSON.parse(readFileSync(join(cwd, CHAIN_ROOT, 'chain/1.json'), 'utf8'));
    const { hash, snapshot } = shown();
    if (!snapshot) throw new Error('a preview build has a snapshot');
    const { index, size, proof, root } = snapshot;
    expect(snapshot).toMatchObject({ height: header.height, root: header.root, test: true });
    const claim = { index, size, proof: proof.map(hexToBytes), root: hexToBytes(root) };
    const leaf = leafHash(hexToBytes(hash), `posts/${POST}.md`);
    expect(verifyInclusion({ ...claim, leaf })).toBe(true);
    expect(proof.length).toBeGreaterThan(0);
  });

  it('stops the build when the manifest lists no such document, or another hash for it', () => {
    const file = join(cwd, DOCUMENTS_ROOT, 'posts/unlisted.md');
    writeFileSync(file, 'TEST');
    expect(() => loadPostProof('unlisted', {}, cwd)).toThrow(
      'posts/unlisted.md is not in the manifest with the hash of its bytes',
    );
    const changed = join(cwd, DOCUMENTS_ROOT, 'posts/code-sampler.md');
    writeFileSync(changed, 'TEST');
    expect(() => loadPostProof('code-sampler', {}, cwd)).toThrow(
      'posts/code-sampler.md is not in the manifest with the hash of its bytes',
    );
  });
});

describe("a post's proof in a build without a chain", () => {
  it.each(['production', 'private'])('has the hash and the command only, in %s', (mode) => {
    const env = { SITE_ENV: mode, CONTENT_ROOT: SAMPLE_SITE };
    const cwd = project(env);
    writeFileSync(join(cwd, DOCUMENTS_ROOT, 'posts/tide.md'), 'TEST');
    const shown = loadPostProof('tide', env, cwd);
    expect(shown.hash).toBe(createHash('sha256').update('TEST').digest('hex'));
    expect(shown.snapshot).toBeUndefined();
  });

  it('never shows a snapshot an earlier preview build left behind', () => {
    expect(loadPostProof(POST, { SITE_ENV: 'production' }, project({})).snapshot).toBeUndefined();
  });
});
