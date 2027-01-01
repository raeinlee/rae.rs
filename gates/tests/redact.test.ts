import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  normalize,
  pngTexts,
  redactedOrgs,
  redactGate,
  SAMPLE_SITE,
  sampleBuild,
} from '../scripts/redact.ts';
import { gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
/** A fictional org that only these tests use. */
const NAME = 'Example Studio & Söhne';

const entry = (org: string, visibility?: string) =>
  [
    '---',
    'title: "A role"',
    `org: ${JSON.stringify(org)}`,
    ...(visibility === undefined ? [] : [`orgVisibility: ${visibility}`]),
    'orgDescriptor: "A studio"',
    '---',
    '',
    'Body.',
    '',
  ].join('\n');

/** A repository root holding these files. */
function project(files: Record<string, string | Uint8Array>): string {
  const root = mkdtempSync(join(tmpdir(), 'g-redact-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** Folders the stand-in sample builds made, to check each is removed. */
const sampleCopies: string[] = [];

/** A stand-in for the sample site's production build: a new folder holding these dist/ files. */
const fakeSampleBuild =
  (dist: Record<string, string> = {}) =>
  () => {
    const dir = project(Object.fromEntries(Object.entries(dist).map(([f, c]) => [`dist/${f}`, c])));
    mkdirSync(join(dir, 'dist'), { recursive: true });
    sampleCopies.push(dir);
    return dir;
  };

function run(root: string, sample = fakeSampleBuild()) {
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = redactGate({ root, resultFile, write: (t) => out.push(t), sampleBuild: sample });
  const text = readFileSync(resultFile, 'utf8');
  return { code, out: out.join(''), text, result: JSON.parse(text) };
}

/** A PNG holding these chunks after its signature (CRCs are not checked). */
function png(chunks: [type: string, data: Buffer][]): Buffer {
  const parts: Uint8Array[] = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])];
  for (const [type, data] of [...chunks, ['IEND', Buffer.alloc(0)] as [string, Buffer]]) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    parts.push(length, Buffer.from(type, 'latin1'), data, Buffer.alloc(4));
  }
  return Buffer.concat(parts);
}

const ztxt = (text: string) =>
  Buffer.concat([Buffer.from('Title\0\0', 'latin1'), deflateSync(Buffer.from(text, 'latin1'))]);
const itxt = (text: string, compressed: boolean) =>
  Buffer.concat([
    Buffer.from('Title\0', 'latin1'),
    Buffer.from([compressed ? 1 : 0, 0]),
    Buffer.from('en\0Titel\0', 'utf8'),
    compressed ? deflateSync(Buffer.from(text, 'utf8')) : Buffer.from(text, 'utf8'),
  ]);

describe('redactedOrgs', () => {
  it('reads redacted orgs from the sample site and the mock tree, drafts included, redacted by default (D-10)', () => {
    const root = project({
      'src/content/work/real.md': entry('Ignored Org'),
      'src/content/_mock/drafts/work/e.md': entry('Draft Org'),
      'tests/fixtures/sample-site/drafts/work/f.md': entry('Sample Draft Org'),
      'tests/fixtures/sample-site/work/a.md': entry('Alpha Org', 'redacted'),
      'tests/fixtures/sample-site/work/b.md': entry('Beta Org'),
      'tests/fixtures/sample-site/work/c.md': entry('Named Org', 'named'),
      'src/content/_mock/work/d.md': entry('Delta Org', '"redacted"'),
      'tests/fixtures/sample-site/work/data.yaml': 'org: Epsilon Org\norgVisibility: redacted\n',
      'tests/fixtures/sample-site/work/list.json': JSON.stringify([
        { org: 'Zeta Org' },
        { org: 'Eta', orgVisibility: 'named' },
      ]),
      'tests/fixtures/sample-site/work/cover.png': 'not an entry',
    });
    expect(redactedOrgs(root)).toEqual({
      orgs: [
        { entry: 'src/content/_mock/drafts/work/e.md', name: 'Draft Org' },
        { entry: 'src/content/_mock/work/d.md', name: 'Delta Org' },
        { entry: 'tests/fixtures/sample-site/drafts/work/f.md', name: 'Sample Draft Org' },
        { entry: 'tests/fixtures/sample-site/work/a.md', name: 'Alpha Org' },
        { entry: 'tests/fixtures/sample-site/work/b.md', name: 'Beta Org' },
        { entry: 'tests/fixtures/sample-site/work/data.yaml', name: 'Epsilon Org' },
        { entry: 'tests/fixtures/sample-site/work/list.json', name: 'Zeta Org' },
      ],
      problems: [],
    });
  });

  it('reads entries keyed by id, skips scalars and links, and reports an entry without an org', () => {
    const root = project({
      'tests/fixtures/sample-site/work/keyed.yml': 'a:\n  org: Alpha Org\nb:\n  org: Beta Org\n',
      'tests/fixtures/sample-site/work/scalar.yml': 'just text\n',
      'tests/fixtures/sample-site/work/plain.yml': 'title: x\nrole: y\n',
      'tests/fixtures/sample-site/work/bom.md': `\uFEFF${entry('Gamma Org')}`,
      'tests/fixtures/sample-site/work/bad-front.md': '---\norg: [unclosed\n---\n',
    });
    symlinkSync(
      join(root, 'tests/fixtures/sample-site/work/keyed.yml'),
      join(root, 'tests/fixtures/sample-site/work/link.yml'),
    );
    expect(redactedOrgs(root)).toEqual({
      orgs: [
        { entry: 'tests/fixtures/sample-site/work/bom.md', name: 'Gamma Org' },
        { entry: 'tests/fixtures/sample-site/work/keyed.yml', name: 'Alpha Org' },
        { entry: 'tests/fixtures/sample-site/work/keyed.yml', name: 'Beta Org' },
      ],
      problems: [
        'tests/fixtures/sample-site/work/bad-front.md: has frontmatter that is not valid YAML.',
        'tests/fixtures/sample-site/work/plain.yml: a redacted entry with no "org" text.',
      ],
    });
  });

  it('treats an unknown visibility as redacted', () => {
    const root = project({ 'tests/fixtures/sample-site/work/a.md': entry('Alpha Org', 'hidden') });
    expect(redactedOrgs(root).orgs).toEqual([
      { entry: 'tests/fixtures/sample-site/work/a.md', name: 'Alpha Org' },
    ]);
  });

  it('reports entries it cannot read, since it could not check them', () => {
    const root = project({
      'tests/fixtures/sample-site/work/no-front.md': 'Just text.\n',
      'tests/fixtures/sample-site/work/bad.yml': 'org: [unclosed\n',
      'tests/fixtures/sample-site/work/no-org.md': '---\ntitle: x\n---\n',
      'tests/fixtures/sample-site/work/x.toml': 'org = "T"\n',
    });
    expect(redactedOrgs(root).problems).toEqual([
      'tests/fixtures/sample-site/work/bad.yml: is not valid YAML or JSON.',
      'tests/fixtures/sample-site/work/no-front.md: has no frontmatter.',
      'tests/fixtures/sample-site/work/no-org.md: a redacted entry with no "org" text.',
      'tests/fixtures/sample-site/work/x.toml: G-REDACT reads work entries written in Markdown, MDX, YAML or JSON only.',
    ]);
  });

  it("reads the repository's mock and sample entries whose org is redacted", () => {
    const { orgs, problems } = redactedOrgs(ROOT);
    expect(problems).toEqual([]);
    expect(orgs.map((o) => o.entry)).toContain(
      'src/content/_mock/work/orbital-cartography-guild.md',
    );
    expect(orgs.map((o) => o.entry)).toContain(`${SAMPLE_SITE}/work/sample-harbour-survey.md`);
  });
});

describe('normalize', () => {
  it('decodes the encodings a name can hide behind, and folds case and separators', () => {
    expect(normalize('Example&nbsp;Studio &amp; S&ouml;hne')).toBe(normalize(NAME));
    expect(normalize('EXAMPLE STUDIO &#38; S&#xF6;HNE')).toBe(normalize(NAME));
    expect(normalize('Example Studio \\u0026 S\\u00f6hne')).toBe(normalize(NAME));
    expect(normalize('Example%20Studio%20%26%20S%C3%B6hne')).toBe(normalize(NAME));
    expect(normalize('example-studio_&+söhne')).toBe(normalize(NAME));
    expect(normalize('Example\n      Studio & Söhne')).toBe(normalize(NAME));
  });

  it('decodes every JavaScript escape form', () => {
    expect(normalize('Example Studio \\x26 S\\u{F6}hne')).toBe(normalize(NAME));
    expect(normalize('a\\/b \\"c\\"')).toBe('a/b "c"');
  });

  it('leaves malformed escapes as they are', () => {
    expect(normalize('100%zz \\uZZZZ &#xFFFFFFF; &nope;')).toBe(
      '100%zz \\uzzzz &#xfffffff; &nope;',
    );
  });
});

describe('pngTexts', () => {
  it('reads tEXt, zTXt and iTXt chunks, compressed or not', () => {
    const image = png([
      ['IHDR', Buffer.alloc(13)],
      ['tEXt', Buffer.from('Comment\0plain words', 'latin1')],
      ['zTXt', ztxt('deflated words')],
      ['iTXt', itxt('international wörds', true)],
      ['iTXt', itxt('raw wörds', false)],
    ]);
    expect(pngTexts(image)).toEqual([
      'plain words',
      'deflated words',
      'international wörds',
      'raw wörds',
    ]);
  });

  it('skips text chunks too short to hold their parts', () => {
    const image = png([
      ['tEXt', Buffer.from('no separator', 'latin1')],
      ['iTXt', Buffer.from('Title\0\0\0no-language-end', 'latin1')],
      ['tEXt', Buffer.from('k\0kept', 'latin1')],
    ]);
    expect(pngTexts(image)).toEqual(['kept']);
  });

  it('returns nothing for a file that is not a PNG, or one cut short', () => {
    expect(pngTexts(Buffer.from('GIF89a'))).toEqual([]);
    expect(pngTexts(png([['tEXt', Buffer.from('a\0b')]]).subarray(0, 20))).toEqual([]);
  });
});

describe('redactGate', () => {
  const work = { 'tests/fixtures/sample-site/work/studio.md': entry(NAME) };

  it('passes when no redacted name is in dist/', () => {
    const root = project({ ...work, 'dist/index.html': '<p>A studio</p>' });
    const sample = fakeSampleBuild({ 'index.html': '<p>A sample</p>' });
    const { code, out, result } = run(root, sample);
    expect(code).toBe(0);
    expect(out).toContain(
      'redact: PASS. 1 redacted org(s), 2 file(s) in the dist/ of 2 build(s), 0 leaks.',
    );
    expect(result.metrics).toEqual({ orgs: 1, builds: 2, files: 2, leaks: 0 });
  });

  const leaks: [where: string, file: string, content: string | Buffer][] = [
    ['HTML', 'work/index.html', '<p>Example Studio &amp; S&ouml;hne</p>'],
    ['HTML across a line break', '404.html', '<p>Example\n    Studio &amp; Söhne</p>'],
    [
      'JSON',
      'chain.json',
      JSON.stringify({ org: 'Example Studio & Söhne' }).replace('&', '\\u0026'),
    ],
    ['XML', 'rss.xml', '<item><title><![CDATA[Example Studio & Söhne]]></title></item>'],
    [
      'a source map',
      '_astro/a.js.map',
      JSON.stringify({ sourcesContent: [`const o = "${NAME}";`] }),
    ],
    [
      'a URL',
      'sitemap-0.xml',
      '<loc>https://x.org/work/example-studio-sohne/?q=Example%20Studio%20%26%20S%C3%B6hne</loc>',
    ],
    ['PNG metadata', 'og/a.png', png([['zTXt', ztxt('Example Studio & S\xf6hne')]])],
    ['PNG international text', 'og/b.png', png([['iTXt', itxt(NAME, true)]])],
    [
      'a page, with one word in bold',
      'a.html',
      '<p>Example <strong>Studio</strong> &amp; Söhne</p>',
    ],
    ['a page, with part of a word in bold', 'a.html', '<p>Ex<b>ample</b> Studio &amp; Söhne</p>'],
    [
      'a page, with one word linked',
      'a.html',
      '<p>Example <a href="/a" title="1 > 0">Studio</a> &amp; Söhne</p>',
    ],
    ['a page, with one word as code', 'a.html', '<p>Example <code>Studio</code> &amp; Söhne</p>'],
    [
      'a page, with one word as maths',
      'a.html',
      '<p>Example <math><semantics><mrow><mi>S</mi><mi>tudio</mi></mrow><annotation encoding="application/x-tex">Studio</annotation></semantics></math> &amp; Söhne</p>',
    ],
    ['a page, across a line break tag', 'a.html', '<p>Example<br>Studio &amp; Söhne</p>'],
    ['a page, with a soft hyphen', 'a.html', '<p>Exam&shy;ple Studio &amp; Söhne</p>'],
    ['a page, with a zero-width space', 'a.html', '<p>Exam\u200Bple Studio &amp; Söhne</p>'],
    ['capitals, where one letter becomes two', 'a.json', '{"a":"EXAMPLE STUDIO & SÖHNE"}'],
    ['a file Cloudflare reads', '_headers', `/x\n  X-Org: ${NAME}\n`],
  ];

  for (const [where, file, content] of leaks) {
    it(`finds the name in ${where}`, () => {
      const root = project({ ...work, [`dist/${file}`]: content, 'dist/index.html': '<p>ok</p>' });
      const { code, result } = run(root);
      expect(code).toBe(1);
      expect(result.leaks).toEqual([
        { file: `dist/${file}`, entry: 'tests/fixtures/sample-site/work/studio.md' },
      ]);
    });
  }

  it('finds a name whose ß is written SS, and one whose apostrophe the page turned curly', () => {
    for (const [name, page] of [
      ['Große Straße', '<p>GROSSE STRASSE</p>'],
      ["Example's Studio", '<p>Example’s Studio</p>'],
      ['The "Example" Studio', '<p>The “Example” Studio</p>'],
    ] as const) {
      const files = { 'tests/fixtures/sample-site/work/studio.md': entry(name) };
      expect(run(project({ ...files, 'dist/index.html': page })).code).toBe(1);
    }
  });

  it('does not join the words of separate blocks, or read tags in a file that is not a page', () => {
    const files = { 'tests/fixtures/sample-site/work/studio.md': entry('Studio') };
    const dist = { 'dist/index.html': '<p>Stu</p><p>dio</p>', 'dist/a.js': 'stu<b>dio' };
    expect(run(project({ ...files, ...dist })).code).toBe(0);
  });

  it('never prints a redacted name, in its output or its result', () => {
    const root = project({ ...work, 'dist/index.html': `<p>${NAME}</p>` });
    const { code, out, text } = run(root);
    expect(code).toBe(1);
    expect(out).toContain(
      'dist/index.html contains the redacted org of tests/fixtures/sample-site/work/studio.md.',
    );
    for (const shown of [out, text]) {
      expect(normalize(shown)).not.toContain(normalize(NAME));
      expect(shown).not.toContain('Example Studio');
    }
  });

  it('skips links in dist/, which point outside it', () => {
    const outside = project({ 'secret.txt': NAME });
    const root = project({ ...work, 'dist/index.html': '<p>ok</p>' });
    symlinkSync(join(outside, 'secret.txt'), join(root, 'dist', 'linked.txt'));
    expect(run(root).code).toBe(0);
  });

  it('ignores named orgs', () => {
    const root = project({
      'tests/fixtures/sample-site/work/n.md': entry(NAME, 'named'),
      'dist/index.html': `<p>${NAME}</p>`,
    });
    expect(run(root).code).toBe(0);
  });

  it('fails when an entry cannot be read, or dist/ is missing', () => {
    const unreadable = project({
      'tests/fixtures/sample-site/work/x.md': 'no frontmatter',
      'dist/index.html': '',
    });
    expect(run(unreadable).result.problems).toEqual([
      'tests/fixtures/sample-site/work/x.md: has no frontmatter.',
    ]);
    const noDist = project(work);
    const { code, result } = run(noDist);
    expect(code).toBe(1);
    expect(result.problems[0]).toMatch(/dist\/ is missing/);
  });

  it("finds a name in the sample site's production build, names that build, and removes it", () => {
    const root = project({ ...work, 'dist/index.html': '<p>ok</p>' });
    sampleCopies.length = 0;
    const { code, result } = run(root, fakeSampleBuild({ 'work/index.html': `<p>${NAME}</p>` }));
    expect(code).toBe(1);
    expect(result.leaks).toEqual([
      {
        file: `dist/work/index.html (production build of ${SAMPLE_SITE})`,
        entry: `${SAMPLE_SITE}/work/studio.md`,
      },
    ]);
    expect(sampleCopies).toHaveLength(1);
    expect(existsSync(sampleCopies[0] as string)).toBe(false);
  });

  it('fails, naming the cause, when the sample build fails', () => {
    const root = project({ ...work, 'dist/index.html': '<p>ok</p>' });
    const broken = () => {
      throw new Error('The production build of the sample site failed (exit code 1)');
    };
    const { code, result } = run(root, broken);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'Error: The production build of the sample site failed (exit code 1)',
    ]);
  });
});

/** A repository whose `pnpm build` writes dist/ from its environment, or fails when told to. */
const BUILD = `import { mkdirSync, writeFileSync } from 'node:fs';
if (process.env.FAIL_SAMPLE) process.exit(3);
mkdirSync('dist');
writeFileSync('dist/env.txt', process.env.SITE_ENV + ' ' + process.env.CONTENT_ROOT);
`;

describe('sampleBuild', () => {
  const repo = () =>
    gitRepo({
      'package.json': JSON.stringify({ scripts: { build: 'node build.mjs' } }),
      'build.mjs': BUILD,
    });

  it('builds the sample site for production in a clean copy, and returns the copy', () => {
    const root = repo();
    const dir = sampleBuild(root);
    expect(dir).not.toBe(root);
    expect(readFileSync(join(dir, 'dist', 'env.txt'), 'utf8')).toBe(`production ${SAMPLE_SITE}`);
  });

  it('throws what went wrong, and removes the copy, when the build fails', () => {
    process.env.FAIL_SAMPLE = '1';
    try {
      expect(() => sampleBuild(repo())).toThrow(
        `The production build of ${SAMPLE_SITE} failed (exit code 3)`,
      );
    } finally {
      delete process.env.FAIL_SAMPLE;
    }
  });
});
