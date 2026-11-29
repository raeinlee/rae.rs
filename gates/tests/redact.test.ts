import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { normalize, pngTexts, redactedOrgs, redactGate } from '../scripts/redact.ts';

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

function run(root: string) {
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = redactGate({ root, resultFile, write: (t) => out.push(t) });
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
  it('reads redacted orgs from real and mock work entries, redacted by default (D-10)', () => {
    const root = project({
      'src/content/work/a.md': entry('Alpha Org', 'redacted'),
      'src/content/work/b.md': entry('Beta Org'),
      'src/content/work/c.md': entry('Named Org', 'named'),
      'src/content/_mock/work/d.md': entry('Delta Org', '"redacted"'),
      'src/content/work/data.yaml': 'org: Epsilon Org\norgVisibility: redacted\n',
      'src/content/work/list.json': JSON.stringify([
        { org: 'Zeta Org' },
        { org: 'Eta', orgVisibility: 'named' },
      ]),
      'src/content/work/cover.png': 'not an entry',
    });
    expect(redactedOrgs(root)).toEqual({
      orgs: [
        { entry: 'src/content/_mock/work/d.md', name: 'Delta Org' },
        { entry: 'src/content/work/a.md', name: 'Alpha Org' },
        { entry: 'src/content/work/b.md', name: 'Beta Org' },
        { entry: 'src/content/work/data.yaml', name: 'Epsilon Org' },
        { entry: 'src/content/work/list.json', name: 'Zeta Org' },
      ],
      problems: [],
    });
  });

  it('reads entries keyed by id, skips scalars and links, and reports an entry without an org', () => {
    const root = project({
      'src/content/work/keyed.yml': 'a:\n  org: Alpha Org\nb:\n  org: Beta Org\n',
      'src/content/work/scalar.yml': 'just text\n',
      'src/content/work/plain.yml': 'title: x\nrole: y\n',
      'src/content/work/bom.md': `\uFEFF${entry('Gamma Org')}`,
      'src/content/work/bad-front.md': '---\norg: [unclosed\n---\n',
    });
    symlinkSync(join(root, 'src/content/work/keyed.yml'), join(root, 'src/content/work/link.yml'));
    expect(redactedOrgs(root)).toEqual({
      orgs: [
        { entry: 'src/content/work/bom.md', name: 'Gamma Org' },
        { entry: 'src/content/work/keyed.yml', name: 'Alpha Org' },
        { entry: 'src/content/work/keyed.yml', name: 'Beta Org' },
      ],
      problems: [
        'src/content/work/bad-front.md: has frontmatter that is not valid YAML.',
        'src/content/work/plain.yml: a redacted entry with no "org" text.',
      ],
    });
  });

  it('treats an unknown visibility as redacted', () => {
    const root = project({ 'src/content/work/a.md': entry('Alpha Org', 'hidden') });
    expect(redactedOrgs(root).orgs).toEqual([
      { entry: 'src/content/work/a.md', name: 'Alpha Org' },
    ]);
  });

  it('reports entries it cannot read, since it could not check them', () => {
    const root = project({
      'src/content/work/no-front.md': 'Just text.\n',
      'src/content/work/bad.yml': 'org: [unclosed\n',
      'src/content/work/no-org.md': '---\ntitle: x\n---\n',
      'src/content/work/x.toml': 'org = "T"\n',
    });
    expect(redactedOrgs(root).problems).toEqual([
      'src/content/work/bad.yml: is not valid YAML or JSON.',
      'src/content/work/no-front.md: has no frontmatter.',
      'src/content/work/no-org.md: a redacted entry with no "org" text.',
      'src/content/work/x.toml: G-REDACT reads work entries written in Markdown, MDX, YAML or JSON only.',
    ]);
  });

  it("reads the repository's mock entry, whose org is redacted", () => {
    const { orgs, problems } = redactedOrgs(ROOT);
    expect(problems).toEqual([]);
    expect(orgs.map((o) => o.entry)).toContain(
      'src/content/_mock/work/orbital-cartography-guild.md',
    );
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
  const work = { 'src/content/work/studio.md': entry(NAME) };

  it('passes when no redacted name is in dist/', () => {
    const root = project({ ...work, 'dist/index.html': '<p>A studio</p>' });
    const { code, out, result } = run(root);
    expect(code).toBe(0);
    expect(out).toContain('redact: PASS. 1 redacted org(s), 1 file(s) in dist/, 0 leaks.');
    expect(result.metrics).toEqual({ orgs: 1, files: 1, leaks: 0 });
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
    ['a file Cloudflare reads', '_headers', `/x\n  X-Org: ${NAME}\n`],
  ];

  for (const [where, file, content] of leaks) {
    it(`finds the name in ${where}`, () => {
      const root = project({ ...work, [`dist/${file}`]: content, 'dist/index.html': '<p>ok</p>' });
      const { code, result } = run(root);
      expect(code).toBe(1);
      expect(result.leaks).toEqual([{ file: `dist/${file}`, entry: 'src/content/work/studio.md' }]);
    });
  }

  it('never prints a redacted name, in its output or its result', () => {
    const root = project({ ...work, 'dist/index.html': `<p>${NAME}</p>` });
    const { code, out, text } = run(root);
    expect(code).toBe(1);
    expect(out).toContain(
      'dist/index.html contains the redacted org of src/content/work/studio.md.',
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
      'src/content/work/n.md': entry(NAME, 'named'),
      'dist/index.html': `<p>${NAME}</p>`,
    });
    expect(run(root).code).toBe(0);
  });

  it('fails when an entry cannot be read, or dist/ is missing', () => {
    const unreadable = project({
      'src/content/work/x.md': 'no frontmatter',
      'dist/index.html': '',
    });
    expect(run(unreadable).result.problems).toEqual(['src/content/work/x.md: has no frontmatter.']);
    const noDist = project(work);
    const { code, result } = run(noDist);
    expect(code).toBe(1);
    expect(result.problems[0]).toMatch(/dist\/ is missing/);
  });
});
