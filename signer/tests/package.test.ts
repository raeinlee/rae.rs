// The signer stands alone (whitepaper §4.4.9, §2.5, ADR-0080): what its code may import, and its
// only dependencies.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const text = (file: string) => readFileSync(join(root, file), 'utf8');
const sources = [
  ...readdirSync(root).filter((name) => name.endsWith('.ts')),
  ...readdirSync(join(root, 'src'), { recursive: true }).map((name) => `src/${name}`),
].filter((name) => name.endsWith('.ts'));

const ALLOWED = [
  'node:fs',
  'node:path',
  'node:readline',
  'node:util',
  '@noble/curves/ed25519.js',
  '@noble/hashes/sha2.js',
  '@noble/hashes/utils.js',
];

describe('the signer’s code', () => {
  it('imports its own files, @noble and Node’s file and terminal modules only', () => {
    expect(sources.length).toBeGreaterThan(5);
    for (const file of sources) {
      for (const { fileName } of ts.preProcessFile(text(file)).importedFiles) {
        if (!fileName.startsWith('.')) expect(ALLOWED, file).toContain(fileName);
        else {
          const target = resolve(root, dirname(file), fileName);
          expect(target.startsWith(join(root, 'src/')), `${file}: ${fileName}`).toBe(true);
          expect(existsSync(target), `${file}: ${fileName}`).toBe(true);
        }
      }
    }
  });

  it('names no global that reaches the network or another program', () => {
    for (const file of sources) {
      expect(text(file), file).not.toMatch(
        /\b(fetch|WebSocket|EventSource|getBuiltinModule|require|eval|Function)\s*\(/,
      );
    }
  });

  it('depends on @noble only, at exact versions', () => {
    const { dependencies, ...rest } = JSON.parse(text('package.json'));
    expect(Object.keys(dependencies)).toEqual(['@noble/curves', '@noble/hashes']);
    for (const version of Object.values(dependencies)) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    for (const field of ['devDependencies', 'optionalDependencies', 'peerDependencies']) {
      expect(rest).not.toHaveProperty(field);
    }
  });
});
