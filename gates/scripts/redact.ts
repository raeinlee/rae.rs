// G-REDACT: redacted org names never ship. Owner-controlled (whitepaper §2.4, §6.1, R-CNT-08;
// ADR-0011).
//
//   node gates/scripts/redact.ts      writes $GATE_RESULT
//
// Collects the org of every work entry in the mock tree (src/content/_mock/) and the sample site
// (tests/fixtures/sample-site/), their drafts/ included, whose orgVisibility is "redacted" or
// missing (D-10's default): the repository holds no other content (G-BOUNDARY). It then checks
// every build the gauntlet makes (ADR-0110): the repository's dist/, a preview build of the mock
// tree, which G-REPRO rebuilds alike, and a production build of the sample site,
// which it makes itself in a clean copy, as G-MOCK does. It searches every file of each for the
// names: HTML, JSON, XML, source maps, Cloudflare's settings files
// and anything else, with the text of PNG metadata chunks too (OG images, S2.10). Before
// comparing, both the name and each file's text are normalized, so the name is found behind
// HTML character references, JSON and JavaScript escapes, percent-encoding, letter case, and
// spaces, hyphens, underscores or line breaks between its words. A page is also read as its reader
// sees it, so bold, a link or an invisible character inside the name doesn't hide it (ADR-0150).
//
// Under the publish profile it checks one build, the rehearsed candidate, for the names in the
// candidate's work entries and in the store's drafts (ADR-0152).
//
// The gate never prints a redacted name. Its output and result name the work entry instead.

import { lstatSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { parse } from 'yaml';
import { type Publication, publicationIn } from './publication.ts';
import { BUILD_TIMEOUT_MS, buildIn, cleanCopy, removeCopies } from './repro.ts';

/** The sample site, which G-REDACT builds for production (R-CNT-10). */
export const SAMPLE_SITE = 'tests/fixtures/sample-site';
/** Where work entries live: the mock tree's and the sample site's, drafts included (§2.3). */
export const WORK_DIRS = [
  'src/content/_mock/work',
  'src/content/_mock/drafts/work',
  `${SAMPLE_SITE}/work`,
  `${SAMPLE_SITE}/drafts/work`,
];

const FRONTMATTER = new Set(['.md', '.mdx', '.markdown', '.mdoc']);
const DATA = new Set(['.yml', '.yaml', '.json']);
/** Formats Astro can read entries from, but this gate can't. */
const UNREADABLE = new Set(['.toml']);

export interface RedactedOrg {
  /** The work entry's file, repo-relative. */
  entry: string;
  name: string;
}

/** Every regular file under dir, relative to it, sorted. Links are skipped. */
function filesUnder(dir: string, prefix = ''): string[] {
  if (!lstatSync(join(dir, prefix), { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(join(dir, prefix), { withFileTypes: true })
    .flatMap((e) => {
      const path = prefix === '' ? e.name : `${prefix}/${e.name}`;
      if (e.isDirectory()) return filesUnder(dir, path);
      return e.isFile() ? [path] : [];
    })
    .sort();
}

type Data = Record<string, unknown>;
const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The frontmatter of a Markdown file, or null when it has none. */
function frontmatter(text: string): string | null {
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  return m === null ? null : String(m[1]);
}

/** The entries in a data file: one object, a list of them, or objects keyed by id. */
function entriesIn(data: unknown): Data[] {
  if (Array.isArray(data)) return data.filter(isObject);
  if (!isObject(data)) return [];
  if ('org' in data || 'orgVisibility' in data) return [data];
  const values = Object.values(data);
  return values.length > 0 && values.every(isObject) ? (values as Data[]) : [data];
}

function readEntries(file: string, text: string): Data[] | string {
  const ext = extname(file).toLowerCase();
  if (FRONTMATTER.has(ext)) {
    const yaml = frontmatter(text);
    if (yaml === null) return 'has no frontmatter.';
    try {
      return entriesIn(parse(yaml));
    } catch {
      return 'has frontmatter that is not valid YAML.';
    }
  }
  try {
    return entriesIn(parse(text));
  } catch {
    return 'is not valid YAML or JSON.';
  }
}

/** The redacted orgs in one work entry file, or why the gate can't read it. */
function orgsInFile(root: string, file: string): RedactedOrg[] | string | null {
  const ext = extname(file).toLowerCase();
  if (UNREADABLE.has(ext)) {
    return 'G-REDACT reads work entries written in Markdown, MDX, YAML or JSON only.';
  }
  if (!FRONTMATTER.has(ext) && !DATA.has(ext)) return null;
  const entries = readEntries(file, readFileSync(join(root, file), 'utf8'));
  if (typeof entries === 'string') return entries;
  // D-10: an org is redacted unless its entry says "named".
  const redacted = entries.filter((e) => e.orgVisibility !== 'named');
  if (redacted.some((e) => typeof e.org !== 'string' || normalize(e.org) === '')) {
    return 'a redacted entry with no "org" text.';
  }
  return redacted.map((e) => ({ entry: file, name: String(e.org) }));
}

/** Every redacted org in the work entries under root, and the entries the gate couldn't read. */
export function redactedOrgs(
  root: string,
  dirs = WORK_DIRS,
): { orgs: RedactedOrg[]; problems: string[] } {
  const orgs: RedactedOrg[] = [];
  const problems: string[] = [];
  const files = dirs.flatMap((dir) => filesUnder(join(root, dir)).map((f) => `${dir}/${f}`));
  for (const file of files.sort()) {
    const found = orgsInFile(root, file);
    if (typeof found === 'string') problems.push(`${file}: ${found}`);
    else if (found) orgs.push(...found);
  }
  return { orgs, problems };
}

// ---------------------------------------------------------------------------------------------
// Normalizing text, so encodings can't hide a name.

/** HTML's named references for Latin-1 (U+00A0 to U+00FF), in order, and a few common others. */
const LATIN1 =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'.split(
    ' ',
  );
const NAMED: Record<string, string> = {
  ...Object.fromEntries(LATIN1.map((name, i) => [name, String.fromCodePoint(0xa0 + i)])),
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  zwj: '',
  zwnj: '',
};

const codePoint = (code: number, whole: string) =>
  Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;

function decodeReferences(text: string): string {
  return text.replace(
    /&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g,
    (whole, ref: string) => {
      if (ref[0] !== '#') return NAMED[ref] ?? whole;
      const hex = ref[1] === 'x' || ref[1] === 'X';
      return codePoint(hex ? Number.parseInt(ref.slice(2), 16) : Number(ref.slice(1)), whole);
    },
  );
}

const hexEscape = (whole: string, hex: string) => codePoint(Number.parseInt(hex, 16), whole);

/** JavaScript and JSON escapes: \u{…}, \uXXXX, \xXX, and an escaped slash or quote. */
function decodeEscapes(text: string): string {
  return text
    .replace(/\\u\{([0-9a-fA-F]{1,6})\}/g, hexEscape)
    .replace(/\\u([0-9a-fA-F]{4})/g, hexEscape)
    .replace(/\\x([0-9a-fA-F]{2})/g, hexEscape)
    .replace(/\\([/'"])/g, '$1');
}

function decodePercent(text: string): string {
  return text.replace(/(?:%[0-9a-fA-F]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

/**
 * Text as the gate compares it: escapes, character references (twice, for double escaping) and
 * percent-encoding decoded; NFKC; lower case; and every run of white space, hyphens, underscores
 * and plus signs made one space.
 */
export function normalize(text: string): string {
  const decoded = decodePercent(decodeReferences(decodeReferences(decodeEscapes(text))));
  return decoded
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s ​\-_+]+/g, ' ')
    .trim();
}

/**
 * Normalized text as a reader sees it (ADR-0150): no invisible characters, one kind of apostrophe
 * and quotation mark, and capitals, which write ß and SS alike.
 */
export const asSeen = (normalized: string): string =>
  normalized
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .replace(/ +/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toUpperCase();

/** The TeX beside a formula, which the page doesn't show. */
const TEX = /<annotation\b[^>]*>[\s\S]*?<\/annotation>/gi;
/** A tag. A quoted attribute may hold a ">". */
const TAG = /<\/?([a-z][a-z0-9-]*)(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
/** Elements that sit inside a line, MathML's included, so they don't part the letters around them. */
const INLINE =
  /^(?:a|abbr|b|code|del|em|i|ins|kbd|mark|q|s|small|span|strong|sub|sup|u|semantics|m(?!ain|arquee|enu|eta)[a-z]+)$/i;

/** A page's text without its tags: nothing in place of an inline one, a space for any other. */
export const pageText = (html: string): string =>
  html.replace(TEX, '').replace(TAG, (_, name: string) => (INLINE.test(name) ? '' : ' '));

// ---------------------------------------------------------------------------------------------
// PNG metadata.

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function inflated(data: Buffer): Buffer {
  try {
    return inflateSync(data);
  } catch {
    return data;
  }
}

/** The text of one tEXt, zTXt or iTXt chunk, or null for other chunks. */
function chunkText(type: string, data: Buffer): string | null {
  const nul = data.indexOf(0);
  if (nul === -1) return null;
  if (type === 'tEXt') return data.subarray(nul + 1).toString('latin1');
  if (type === 'zTXt') return inflated(data.subarray(nul + 2)).toString('latin1');
  if (type !== 'iTXt') return null;
  const compressed = data[nul + 1] === 1;
  const language = data.indexOf(0, nul + 3);
  const translated = language === -1 ? -1 : data.indexOf(0, language + 1);
  if (translated === -1) return null;
  const body = data.subarray(translated + 1);
  return (compressed ? inflated(body) : body).toString('utf8');
}

/** The text in a PNG's metadata chunks. Empty for anything that isn't a whole PNG. */
export function pngTexts(bytes: Uint8Array): string[] {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return [];
  const texts: string[] = [];
  for (let at = 8; at + 8 <= buf.length; ) {
    const length = buf.readUInt32BE(at);
    const type = buf.subarray(at + 4, at + 8).toString('latin1');
    const end = at + 8 + length;
    if (end + 4 > buf.length) return [];
    const text = chunkText(type, buf.subarray(at + 8, end));
    if (text !== null) texts.push(text);
    if (type === 'IEND') break;
    at = end + 4;
  }
  return texts;
}

// ---------------------------------------------------------------------------------------------
// The gate.

export interface Leak {
  /** The file in dist/, repo-relative. */
  file: string;
  /** The work entry whose redacted org it contains. */
  entry: string;
}

/**
 * Every reading of a file a name could hide in: as UTF-8, as Latin-1, its PNG metadata, and a
 * page's text. A zero-width space counts as a space, and in a page's text as nothing too.
 */
function readings(file: string, bytes: Buffer): string[] {
  const text = bytes.toString('utf8');
  const page = file.endsWith('.html') ? pageText(text) : '';
  const all = [
    text,
    bytes.toString('latin1'),
    ...pngTexts(bytes),
    page,
    page.replace(/\u200B/g, ''),
  ];
  return all.map((reading) => asSeen(normalize(reading)));
}

/** Looks for texts in one file, in any reading and however they are written. G-CANARY uses it too. */
export function searchIn(file: string, bytes: Uint8Array): (text: string) => boolean {
  const texts = readings(file, Buffer.from(bytes));
  return (text) => texts.some((t) => t.includes(asSeen(normalize(text))));
}

/** Searches every file in `dir`'s dist/ for the names; `label` follows each file it names. */
function findLeaks(dir: string, orgs: RedactedOrg[], label: string) {
  const files = filesUnder(join(dir, 'dist'));
  const leaks: Leak[] = [];
  for (const file of files) {
    const holds = searchIn(file, readFileSync(join(dir, 'dist', file)));
    for (const org of orgs) {
      if (holds(org.name)) leaks.push({ file: `dist/${file}${label}`, entry: org.entry });
    }
  }
  return { files: files.length, leaks };
}

/** Builds the sample site for production in a new clean copy. Returns the copy's folder. */
export type SampleBuild = (root: string) => string;

export function sampleBuild(root: string): string {
  const dir = cleanCopy(root, 'g-redact');
  const env = { CONTENT_ROOT: SAMPLE_SITE, SITE_ENV: 'production' };
  const failed = buildIn(dir, BUILD_TIMEOUT_MS, env);
  if (failed !== null) {
    removeCopies([dir]);
    throw new Error(`The production build of ${SAMPLE_SITE} ${failed}`);
  }
  return dir;
}

/** The candidate's redacted names, and the store's drafts', in the rehearsed site (ADR-0152). */
function checkPublication(root: string, { place, store }: Publication) {
  const dirs = [`${relative(store, place)}/content/work`, 'content/drafts/work'];
  const { orgs, problems } = redactedOrgs(store, dirs);
  const { files, leaks } = findLeaks(root, orgs, '');
  problems.push(...leaks.map(leakProblem));
  return { orgs: orgs.length, builds: 1, files, leaks, problems };
}

const leakProblem = (l: Leak) => `${l.file} contains the redacted org of ${l.entry}.`;

function check(root: string, build: SampleBuild) {
  const { orgs, problems } = redactedOrgs(root);
  if (!lstatSync(join(root, 'dist'), { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`dist/ is missing at ${join(root, 'dist')}: run pnpm build first.`);
  }
  const preview = findLeaks(root, orgs, '');
  const copy = build(root);
  let sample: ReturnType<typeof findLeaks>;
  try {
    sample = findLeaks(copy, orgs, ` (production build of ${SAMPLE_SITE})`);
  } finally {
    removeCopies([copy]);
  }
  const leaks = [...preview.leaks, ...sample.leaks];
  problems.push(...leaks.map(leakProblem));
  return { orgs: orgs.length, builds: 2, files: preview.files + sample.files, leaks, problems };
}

export interface RedactIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  /** The sample site's production build; tests stand in for it. */
  sampleBuild?: SampleBuild;
  /** The candidate to check, under the publish profile. */
  publication?: Publication | undefined;
}

/** Runs G-REDACT. Returns the exit code: 0 pass, 1 fail. */
export function redactGate(io: RedactIo): number {
  let outcome: ReturnType<typeof check>;
  try {
    outcome = io.publication
      ? checkPublication(io.root, io.publication)
      : check(io.root, io.sampleBuild ?? sampleBuild);
  } catch (err) {
    outcome = { orgs: 0, builds: 0, files: 0, leaks: [], problems: [String(err)] };
  }
  const { orgs, builds, files, leaks, problems } = outcome;
  const value = `${orgs} redacted org(s), ${files} file(s) in the dist/ of ${builds} build(s), ${leaks.length} leaks`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\nredact: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  if (io.resultFile) {
    const metrics = { orgs, builds, files, leaks: leaks.length };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, leaks, problems }, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = redactGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    publication: publicationIn(process.env),
  });
}
