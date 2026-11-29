// Site copy (§2.3, OD-5): every string a visitor reads comes from site.yml. In M0 the site has only
// the mock copy, src/content/_mock/site.yml; S1.1 adds the owner's file and the fallback rules
// (R-CNT-10). Pages and tests read strings through this loader, never by hard-coding them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

export const SITE_FILE = 'src/content/_mock/site.yml';

export interface Site {
  /** True for mock copy, which the footer marks (R-CNT-10). */
  mock: boolean;
  lang: string;
  /** The site's summary for search engines, on every page that sets none of its own (R-CNT-05). */
  description: string;
  home: { title: string; heading: string; intro: string };
  notFound: { title: string; heading: string; body: string };
  footer: { mockMarker: string };
}

/** Every string the pages use, as dotted paths. */
export const REQUIRED = [
  'lang',
  'description',
  'home.title',
  'home.heading',
  'home.intro',
  'notFound.title',
  'notFound.heading',
  'notFound.body',
  'footer.mockMarker',
];

const valueAt = (data: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      data,
    );

const isText = (value: unknown) => typeof value === 'string' && value.trim() !== '';

function parseYaml(text: string): unknown {
  try {
    return parse(text);
  } catch {
    throw new Error(`${SITE_FILE} is not valid YAML`);
  }
}

/** Reads site.yml's text. Throws, naming every problem, if a required string is missing. */
export function parseSite(text: string): Site {
  const data = parseYaml(text);
  const missing = REQUIRED.filter((path) => !isText(valueAt(data, path)));
  if (missing.length > 0) {
    throw new Error(`${SITE_FILE} is missing these strings: ${missing.join(', ')}`);
  }
  const mock = valueAt(data, 'mock') ?? false;
  if (typeof mock !== 'boolean') throw new Error(`${SITE_FILE}: "mock" must be true or false`);
  return { ...(data as Omit<Site, 'mock'>), mock };
}

/** The site copy under `root`, the repository root by default. */
export function loadSite(root: string = process.cwd()): Site {
  return parseSite(readFileSync(join(root, SITE_FILE), 'utf8'));
}
