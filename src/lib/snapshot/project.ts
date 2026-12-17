// Projection v1 (whitepaper §4.4.5, D-28, ADR-0079, ADR-0107): one source file of the publishable
// tree becomes one published document, byte for byte, or the projection fails, naming the file
// and the cause. §4.4.5 is the spec; read it there, not here. Protocol v1 is frozen.
//
// Which paths a mode may read (drafts/, mock entries) is the preparation step's concern (§4.6.1).
// ADR-0107 adds what §4.4.5's idempotence needs: a string value a YAML escape writes is
// normalized and checked like the text, and a redacted work entry may omit org.
// JCS here is §4.4.1's sorted-keys JSON.stringify over the profile; S2.11 brings the shared module.

import { logSchema, postSchema, workSchema } from '../content/collections.ts';
import { mockFlag, REQUIRED, requireStrings } from '../content/site.ts';
import { checkMarkdown } from './markdown.ts';
import {
  checkValues,
  ENDS_WITH_W,
  type Fail,
  type Fields,
  parseYaml,
  refuseCharacters,
  STARTS_WITH_W,
  sourceText,
} from './source.ts';

/** A published document: its path (§4.4.3) and its bytes. */
export interface ProjectedDocument {
  path: string;
  bytes: Uint8Array;
}

/** The projection refused a source. The message starts with the source's path. */
export class ProjectionError extends Error {
  constructor(path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = 'ProjectionError';
  }
}

const ID = '[a-z0-9]+(?:-[a-z0-9]+)*';
const SOURCE_PATH = new RegExp(`^(?:site\\.yml|(posts|work)/(${ID})\\.md|log/(${ID})\\.yml)$`);

const BLANK_LINE = /^[ \t]*$/;

/** Projects one source file, given by its path in the publishable tree, to its document. */
export function projectSource(path: string, bytes: Uint8Array): ProjectedDocument {
  const fail: Fail = (reason) => {
    throw new ProjectionError(path, reason);
  };
  const match = SOURCE_PATH.exec(path);
  if (!match) {
    fail(
      'is not a path of the publishable tree (site.yml, posts/<id>.md, work/<id>.md or log/<id>.yml)',
    );
  }
  const text = sourceText(bytes, fail);
  const [, collection, , logId] = match as RegExpExecArray;
  let document: string;
  // The document's path comes from the matched parts, so nothing here repeats SOURCE_PATH's check.
  let documentPath = path;
  if (collection === 'posts' || collection === 'work') {
    document = projectMarkdown(collection, text, fail);
  } else if (logId !== undefined) {
    document = projectLog(text, fail);
    documentPath = `log/${logId}.json`;
  } else {
    document = projectSite(text, path, fail);
    documentPath = 'site.json';
  }
  return { path: documentPath, bytes: new TextEncoder().encode(document) };
}

/** Validates against a schema, failing with every issue, each naming its field. */
function validate<T>(
  schema: {
    safeParse(
      data: unknown,
    ): { success: true; data: T } | { success: false; error: { issues: SchemaIssue[] } };
  },
  data: Fields,
  fail: Fail,
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.map(String).join('.') || '(fields)'} ${issue.message}`,
    );
    fail(`breaks the schema: ${issues.join('; ')}`);
  }
  return result.data;
}

interface SchemaIssue {
  path: PropertyKey[];
  message: string;
}

/** JCS over the profile: JSON.stringify with every object's keys sorted (§4.4.1). */
function jcs(value: unknown): string {
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(jcs).join(',')}]`;
  const object = value as Fields;
  // Keys are ASCII (checkValues), so the default sort, by UTF-16 code units, is JCS's order.
  const keys = Object.keys(object).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${jcs(object[key])}`).join(',')}}`;
}

/** A post or work entry: front matter between two --- lines, then the body. */
function projectMarkdown(collection: 'posts' | 'work', text: string, fail: Fail): string {
  const lines = text.split('\n');
  const close = lines.indexOf('---', 1);
  if (lines[0] !== '---' || close === -1) {
    fail('must start with a line ---, then the front matter, then another line ---');
  }
  const head = lines.slice(0, close + 1).join('\n');
  const rawBody = lines.slice(close + 1).join('\n');
  const bodyLine = close + 2;
  refuseCharacters(head, false, 1, fail);
  refuseCharacters(rawBody, true, bodyLine, fail);

  const data = parseYaml(lines.slice(1, close).join('\n'), 'the front matter', fail);
  checkValues(data, '', true, fail);
  const fields = collection === 'posts' ? postFields(data, fail) : workFields(data, fail);
  const body = projectBody(rawBody, bodyLine, fail);
  return `---\n${jcs(fields)}\n---\n${body === '' ? '' : `\n${body}`}`;
}

function postFields(data: Fields, fail: Fail): Fields {
  const post = validate(postSchema, data, fail);
  return {
    title: post.title,
    summary: post.summary,
    date: data.date,
    tags: [...new Set(post.tags)],
    lang: post.lang,
  };
}

function workFields(data: Fields, fail: Fail): Fields {
  // A redacted entry may omit org, as its own document does, so that document projects again
  // (§4.4.5 idempotence, ADR-0107). The stand-in only satisfies the schema; it is never written.
  const redactedWithoutOrg = data.org === undefined && data.orgVisibility !== 'named';
  const entry = validate(workSchema, redactedWithoutOrg ? { ...data, org: '-' } : data, fail);
  return {
    title: entry.title,
    role: entry.role,
    // A redacted name never reaches a published document (R-CNT-08).
    ...(entry.orgVisibility === 'named' ? { org: entry.org } : {}),
    orgVisibility: entry.orgVisibility,
    ...(entry.orgDescriptor === undefined ? {} : { orgDescriptor: entry.orgDescriptor }),
    period: {
      start: entry.period.start,
      ...(entry.period.end === undefined ? {} : { end: entry.period.end }),
    },
    stack: entry.stack,
    outcomes: entry.outcomes,
    links: entry.links.map(({ label, url }) => ({ label, url })),
    featured: entry.featured,
    order: entry.order,
  };
}

/** The body rules of D-28, then the Markdown checks. Returns "" or the body with one final LF. */
function projectBody(raw: string, firstLine: number, fail: Fail): string {
  const lines = raw.split('\n');
  const start = lines.findIndex((line) => !BLANK_LINE.test(line));
  if (start === -1) return '';
  const end = lines.findLastIndex((line) => !BLANK_LINE.test(line));
  const body = lines.slice(start, end + 1).join('\n');
  if (STARTS_WITH_W.test(body)) {
    fail('the body begins with whitespace, which would make its first line mean something else');
  }
  if (ENDS_WITH_W.test(body)) fail('the body ends with whitespace, which is refused, not trimmed');
  checkMarkdown(body, firstLine + start, fail);
  return `${body}\n`;
}

function projectLog(text: string, fail: Fail): string {
  refuseCharacters(text, false, 1, fail);
  const data = parseYaml(text, 'the log entry', fail);
  checkValues(data, '', true, fail);
  const entry = validate(logSchema, data, fail);
  return jcs({
    date: data.date,
    kind: entry.kind,
    title: entry.title,
    ...(entry.url === undefined ? {} : { url: entry.url }),
    ...(entry.note === undefined ? {} : { note: entry.note }),
  });
}

/** site.json: the site object as written, without `mock`. Its strings are never trimmed. */
function projectSite(text: string, path: string, fail: Fail): string {
  refuseCharacters(text, false, 1, fail);
  const data = parseYaml(text, 'the site file', fail);
  checkValues(data, '', false, fail);
  try {
    mockFlag({ name: path, data });
    requireStrings({ name: path, data }, REQUIRED);
  } catch (error) {
    fail((error as Error).message);
  }
  const { mock: _mock, ...site } = data;
  return jcs(site);
}
