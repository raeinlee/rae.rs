import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type CommandRunner,
  clientImports,
  depsGate,
  LICENSE_POLICY,
  parseLicensePolicy,
  readLockfile,
  shippedPackages,
  spdxAllows,
} from '../scripts/deps.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const POLICY = readFileSync(join(ROOT, LICENSE_POLICY), 'utf8');

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'g-deps-lic-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** A pnpm 12 lockfile: pnpm's own document first, then the project's. */
const LOCKFILE = `---
lockfileVersion: '9.0'

importers:

  .:
    packageManagerDependencies:
      pnpm:
        specifier: 12.23.0
        version: 12.23.0

---
lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    dependencies:
      shipme:
        specifier: 1.0.0
        version: 1.0.0(peer@2.0.0)
      astro:
        specifier: 7.0.0
        version: 7.0.0
    devDependencies:
      tool:
        specifier: 3.0.0
        version: 3.0.0

packages:

  shipme@1.0.0:
    resolution: {integrity: sha512-a}

snapshots:

  shipme@1.0.0(peer@2.0.0):
    dependencies:
      helper: 2.1.0
      peer: 2.0.0
    optionalDependencies:
      native: 0.1.0

  helper@2.1.0:
    dependencies:
      shipme: 1.0.0(peer@2.0.0)

  peer@2.0.0: {}

  native@0.1.0: {}

  astro@7.0.0:
    dependencies:
      lightningcss: 1.30.0

  lightningcss@1.30.0: {}

  tool@3.0.0: {}
`;

const PACKAGE_JSON = JSON.stringify({
  dependencies: { shipme: '1.0.0', astro: '7.0.0' },
  devDependencies: { tool: '3.0.0' },
});

const page = (script: string) =>
  `---\nimport Page from '../components/Page.astro';\n---\n\n<Page title="x">\n  <h1>x</h1>\n  ${script}\n</Page>\n`;

describe('spdxAllows', () => {
  const allowed = new Set(['MIT', 'Apache-2.0', 'BSD-3-Clause']);

  it('reads single licenses, OR, AND, WITH and parentheses', () => {
    expect(spdxAllows('MIT', allowed)).toBe(true);
    expect(spdxAllows('MPL-2.0', allowed)).toBe(false);
    expect(spdxAllows('(MIT OR GPL-3.0)', allowed)).toBe(true);
    expect(spdxAllows('MIT AND GPL-3.0', allowed)).toBe(false);
    expect(spdxAllows('MIT AND (Apache-2.0 OR GPL-2.0)', allowed)).toBe(true);
    expect(spdxAllows('Apache-2.0 WITH LLVM-exception', allowed)).toBe(true);
    expect(spdxAllows('mit or gpl-3.0', allowed)).toBe(true);
  });

  it('allows nothing it cannot read', () => {
    expect(spdxAllows('', allowed)).toBe(false);
    expect(spdxAllows('Unknown', allowed)).toBe(false);
    expect(spdxAllows('(MIT', allowed)).toBe(false);
    expect(spdxAllows('MIT OR', allowed)).toBe(false);
    expect(spdxAllows('MIT)', allowed)).toBe(false);
    expect(spdxAllows('MIT AND )', allowed)).toBe(false);
    expect(spdxAllows('(MIT Apache-2.0)', allowed)).toBe(false);
    expect(spdxAllows('MIT WITH', allowed)).toBe(false);
  });
});

describe('parseLicensePolicy', () => {
  it('reads gates/licenses.json: the shipped allowlist, fonts and data', () => {
    const policy = parseLicensePolicy(POLICY);
    expect([...policy.shipped].sort()).toEqual([
      '0BSD',
      'Apache-2.0',
      'BSD-2-Clause',
      'BSD-3-Clause',
      'BlueOak-1.0.0',
      'ISC',
      'MIT',
    ]);
    expect(policy.fonts.licenses).toEqual(['OFL-1.1']);
    expect(policy.data.licenses).toEqual(['CC0-1.0', 'Unlicense']);
  });

  it('rejects a malformed file', () => {
    expect(() => parseLicensePolicy('{')).toThrow(/is not valid JSON/);
    expect(() => parseLicensePolicy('[]')).toThrow(/must hold a JSON object/);
    expect(() => parseLicensePolicy('{"shipped":["MIT"],"extra":1}')).toThrow(
      /unknown key "extra"/,
    );
    expect(() => parseLicensePolicy('{"shipped":[],"fonts":{},"data":{}}')).toThrow(
      /"shipped" must be a non-empty list/,
    );
    const group = { licenses: ['MIT'], packages: ['a'] };
    const extra = { shipped: ['MIT'], fonts: { ...group, more: 1 }, data: group };
    expect(() => parseLicensePolicy(JSON.stringify(extra))).toThrow(
      /"fonts" has an unknown key "more"/,
    );
  });
});

describe('clientImports', () => {
  it('finds packages imported by client scripts, following local modules', () => {
    const root = project({
      'src/pages/index.astro': page(
        "<script>\n    import { hero } from '../islands/hero.ts';\n    import 'astro:transitions/client';\n    hero();\n  </script>",
      ),
      'src/islands/hero.ts':
        "import { sha256 } from '@noble/hashes/sha2.js';\nimport { frame } from './frame';\nexport const hero = () => frame(sha256);\n",
      'src/islands/frame.ts': "import 'node:fs';\nexport { frame } from './util/index';\n",
      'src/islands/util/index.ts':
        "import x from 'tiny-lib';\nexport const frame = (f: unknown) => [f, x];\n",
      'src/components/Page.astro': "---\nimport { parse } from 'yaml';\n---\n<slot />\n",
    });
    expect(clientImports(root)).toEqual({
      packages: ['@noble/hashes', 'astro', 'tiny-lib'],
      problems: [],
    });
  });

  it('reads a component without frontmatter, and follows a shared module once', () => {
    const root = project({
      'src/components/Bare.astro': "<script>import './a'; import './b';</script>",
      'src/components/a.ts': "import './shared';\n",
      'src/components/b.ts': "import './shared';\n",
      'src/components/shared.ts': "import '@scope/pkg/sub/path.js';\n",
    });
    expect(clientImports(root)).toEqual({ packages: ['@scope/pkg'], problems: [] });
  });

  it('skips inline scripts and data scripts, and follows a script loaded by src', () => {
    const root = project({
      'src/pages/a.astro': page(
        '<script is:inline>import x from "inline-only";</script><script type="application/ld+json">{"a":1}</script><script src="../islands/b.ts"></script>',
      ),
      'src/islands/b.ts': "import 'from-src';\n",
    });
    expect(clientImports(root).packages).toEqual(['from-src']);
  });

  it('reports what it cannot follow: a missing module, and framework islands', () => {
    const root = project({
      'src/pages/a.astro': page("<script>import './gone';</script><Hero client:visible />"),
      'src/content/_mock/x.mdx': '<Globe client:load />\n',
    });
    expect(clientImports(root).problems).toEqual([
      'src/content/_mock/x.mdx: a client: directive. G-DEPS can only follow <script> elements, so a framework island needs a gate-change (§4.5).',
      'src/pages/a.astro: a client: directive. G-DEPS can only follow <script> elements, so a framework island needs a gate-change (§4.5).',
      'src/pages/a.astro: imports ./gone, which is not a file under src/.',
    ]);
  });

  it('ships no package but the two /verify/ needs (R-CRY-12, ADR-0138)', () => {
    const { packages, problems } = clientImports(ROOT);
    expect(problems).toEqual([]);
    expect(['@noble/curves', '@noble/hashes']).toEqual(expect.arrayContaining(packages));
  });
});

describe('shippedPackages', () => {
  it('follows a package to everything it brings with it, optional ones included', () => {
    const lock = readLockfile(project({ 'pnpm-lock.yaml': LOCKFILE }));
    expect(shippedPackages(lock, ['shipme'])).toEqual({
      packages: ['helper@2.1.0', 'native@0.1.0', 'peer@2.0.0', 'shipme@1.0.0'],
      problems: [],
    });
  });

  it('reports a client import that package.json does not list', () => {
    const lock = readLockfile(project({ 'pnpm-lock.yaml': LOCKFILE }));
    expect(shippedPackages(lock, ['left-pad']).problems).toEqual([
      'client code imports left-pad, which package.json does not list.',
    ]);
  });

  it('treats a package without a snapshot as depending on nothing', () => {
    const lock = readLockfile(
      project({
        'pnpm-lock.yaml':
          "lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n      solo:\n        specifier: 1.0.0\n        version: 1.0.0\n",
      }),
    );
    expect(shippedPackages(lock, ['solo']).packages).toEqual(['solo@1.0.0']);
  });

  it('refuses a lockfile with no dependencies for the project', () => {
    const root = project({ 'pnpm-lock.yaml': "lockfileVersion: '9.0'\nimporters: {}\n" });
    expect(() => readLockfile(root)).toThrow(
      'pnpm-lock.yaml holds no dependencies for the project.',
    );
  });

  it('reads this repository’s lockfile', () => {
    expect(shippedPackages(readLockfile(ROOT), ['@noble/hashes']).packages).toEqual([
      '@noble/hashes@2.4.0',
    ]);
  });
});

describe('depsGate', () => {
  const audit = (advisories: object = {}) => JSON.stringify({ advisories });
  const licenses = (entries: Record<string, [name: string, version: string][]>) =>
    JSON.stringify(
      Object.fromEntries(
        Object.entries(entries).map(([license, pkgs]) => [
          license,
          pkgs.map(([name, version]) => ({ name, versions: [version], license })),
        ]),
      ),
    );
  const ALL = licenses({
    MIT: [
      ['shipme', '1.0.0'],
      ['peer', '2.0.0'],
      ['astro', '7.0.0'],
    ],
    'BlueOak-1.0.0': [['helper', '2.1.0']],
    ISC: [['native', '0.1.0']],
    'MPL-2.0': [['lightningcss', '1.30.0']],
    'FSL-1.1-Apache-2.0': [['tool', '3.0.0']],
  });

  function gateProject(extra: Record<string, string> = {}): string {
    return project({
      'package.json': PACKAGE_JSON,
      'pnpm-lock.yaml': LOCKFILE,
      [LICENSE_POLICY]: POLICY,
      'docs/adr/0001-stack.md': '`shipme`, `astro` and `tool`.\n',
      'src/pages/index.astro': page("<script>import { go } from 'shipme'; go();</script>"),
      ...extra,
    });
  }

  async function run(
    root: string,
    outputs: { audit?: string; licenses?: string; own?: string } = {},
  ) {
    const calls: string[][] = [];
    const runner: CommandRunner = (args) => {
      calls.push(args);
      const replies: Record<string, string> = {
        audit: outputs.audit ?? audit(),
        licenses: outputs.licenses ?? ALL,
        '--dir': outputs.own ?? audit(),
      };
      return { status: 0, stdout: replies[String(args[0])] ?? '' };
    };
    const out: string[] = [];
    const resultFile = join(root, 'result.json');
    const code = await depsGate({
      root,
      env: {},
      resultFile,
      write: (t) => out.push(t),
      run: runner,
    });
    return { code, calls, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
  }

  it('passes when shipped code is allowed, and only reports tool licenses', async () => {
    const { code, calls, out, result } = await run(gateProject());
    expect(code).toBe(0);
    expect(calls).toEqual([
      ['audit', '--json'],
      ['licenses', 'list', '--json'],
    ]);
    expect(out).toContain('deps: PASS. 4 shipped package(s), 0 high or critical advisories');
    expect(result.shipped).toEqual([
      { id: 'helper@2.1.0', license: 'BlueOak-1.0.0' },
      { id: 'native@0.1.0', license: 'ISC' },
      { id: 'peer@2.0.0', license: 'MIT' },
      { id: 'shipme@1.0.0', license: 'MIT' },
    ]);
    expect(result.toolLicenses).toEqual({ 'FSL-1.1-Apache-2.0': 1, MIT: 1, 'MPL-2.0': 1 });
  });

  it('fails a shipped package whose license is not on the allowlist, wherever it sits', async () => {
    const mpl = licenses({
      MIT: [
        ['shipme', '1.0.0'],
        ['peer', '2.0.0'],
      ],
      ISC: [['native', '0.1.0']],
      'MPL-2.0': [['helper', '2.1.0']],
    });
    const { code, result } = await run(gateProject(), { licenses: mpl });
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'helper@2.1.0 ships to visitors under MPL-2.0, which gates/licenses.json does not allow for shipped code.',
    ]);
  });

  it('allows fonts and data licenses only for the packages gates/licenses.json names', async () => {
    const policy = JSON.parse(POLICY);
    policy.fonts.packages = ['peer'];
    const ofl = licenses({
      MIT: [['shipme', '1.0.0']],
      'BlueOak-1.0.0': [['helper', '2.1.0']],
      'OFL-1.1': [
        ['peer', '2.0.0'],
        ['native', '0.1.0'],
      ],
    });
    const root = gateProject({ [LICENSE_POLICY]: JSON.stringify(policy) });
    const { result } = await run(root, { licenses: ofl });
    expect(result.problems).toEqual([
      'native@0.1.0 ships to visitors under OFL-1.1, which gates/licenses.json does not allow for shipped code.',
    ]);
  });

  it('fails a shipped package whose license it cannot find', async () => {
    const some = licenses({ MIT: [['shipme', '1.0.0']] });
    const { result } = await run(gateProject(), { licenses: some });
    expect(result.problems).toContain(
      'helper@2.1.0 ships to visitors, and pnpm reports no license for it.',
    );
  });

  it('also fails on advisories, audit exceptions and packages no ADR names', async () => {
    const root = gateProject({
      'docs/adr/0001-stack.md': '`shipme` and `astro`.\n',
      'pnpm-workspace.yaml': 'auditConfig:\n  ignoreCves: [CVE-1]\n',
    });
    const advisories = {
      7: {
        id: 7,
        module_name: 'tool',
        severity: 'critical',
        github_advisory_id: 'GHSA-7',
        title: 'Bad',
        findings: [{ paths: ['.>tool'] }],
      },
    };
    const { code, result } = await run(root, { audit: audit(advisories) });
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'tool has a critical vulnerability, GHSA-7: Bad (.>tool).',
      'pnpm-workspace.yaml sets auditConfig, which hides advisories from pnpm audit.',
      'tool is in package.json, but no ADR names it in backticks (P9).',
    ]);
  });

  // signer/ and ops/ledger-repo/ install from a package.json and lockfile of their own (ADR-0151).
  it.each(['signer', 'ops/ledger-repo'])(
    'holds the packages of %s/ to the same audit and ADR rules',
    async (folder) => {
      const own = JSON.stringify({ dependencies: { shipme: '1.0.0', 'left-pad': '1.0.0' } });
      const root = gateProject({
        [`${folder}/package.json`]: own,
        [`${folder}/.npmrc`]: 'audit-level=critical\n',
      });
      const { code, calls, result } = await run(root, {
        own: '{"error":{"code":"ERR_PNPM_AUDIT_NO_LOCKFILE"}}',
      });
      expect(calls).toContainEqual(['--dir', folder, '--ignore-workspace', 'audit', '--json']);
      expect(code).toBe(1);
      expect(result.problems).toEqual([
        `${folder}/: pnpm audit gave no JSON report (exit code 0): {"error":{"code":"ERR_PNPM_AUDIT_NO_LOCKFILE"}}`,
        `${folder}/: .npmrc sets audit options, which can hide advisories from pnpm audit.`,
        `${folder}/: left-pad is in package.json, but no ADR names it in backticks (P9).`,
      ]);
      const good = gateProject({ [`${folder}/package.json`]: '{"dependencies":{"shipme":"1"}}' });
      expect((await run(good)).result.problems).toEqual([]);
    },
  );

  it('reads odd entries in the license list without failing on them', async () => {
    const odd = JSON.stringify({
      MIT: [
        { name: 'shipme', versions: ['1.0.0'], license: 'MIT' },
        { name: 'peer', versions: ['2.0.0'] },
        { name: 'helper', versions: ['2.1.0'], license: 'ISC' },
        { name: 'native', versions: ['0.1.0'], license: 'MIT' },
        { name: 'noversions' },
      ],
      ISC: 'not a list',
    });
    const { code, result } = await run(gateProject(), { licenses: odd });
    expect(result.problems).toEqual([]);
    expect(code).toBe(0);
  });

  it('fails when pnpm gives no license list, or a file is missing', async () => {
    const { result } = await run(gateProject(), { licenses: 'oops' });
    expect(result.problems).toContain('pnpm licenses list gave no JSON report: oops');
    const missing = await run(project({ 'package.json': PACKAGE_JSON }));
    expect(missing.code).toBe(1);
    expect(missing.result.problems.join('\n')).toMatch(/pnpm-lock\.yaml|licenses\.json/);
  });
});
