import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadSite, parseSite, REQUIRED, SITE_FILE } from '../../../src/lib/content/site.ts';

const VALID = [
  'mock: true',
  'lang: en',
  'description: Site description',
  'home:',
  '  title: Home title',
  '  heading: Home heading',
  '  intro: Home intro',
  'notFound:',
  '  title: Missing title',
  '  heading: Missing heading',
  '  body: Missing body',
  'footer:',
  '  mockMarker: Mock marker',
  '',
].join('\n');

describe('parseSite', () => {
  it('reads every string the pages use', () => {
    expect(parseSite(VALID)).toEqual({
      mock: true,
      lang: 'en',
      description: 'Site description',
      home: { title: 'Home title', heading: 'Home heading', intro: 'Home intro' },
      notFound: { title: 'Missing title', heading: 'Missing heading', body: 'Missing body' },
      footer: { mockMarker: 'Mock marker' },
    });
  });

  it('lists the strings it requires', () => {
    expect(REQUIRED).toEqual([
      'lang',
      'description',
      'home.title',
      'home.heading',
      'home.intro',
      'notFound.title',
      'notFound.heading',
      'notFound.body',
      'footer.mockMarker',
    ]);
  });

  it('treats a file without "mock: true" as real copy', () => {
    expect(parseSite(VALID.replace('mock: true\n', '')).mock).toBe(false);
    expect(parseSite(VALID.replace('mock: true', 'mock: false')).mock).toBe(false);
  });

  it('names every missing or empty string', () => {
    const text = VALID.replace('  heading: Home heading\n', '').replace(
      '  body: Missing body',
      '  body: "  "',
    );
    expect(() => parseSite(text)).toThrow(
      new Error(`${SITE_FILE} is missing these strings: home.heading, notFound.body`),
    );
  });

  it('names the strings of a section left empty', () => {
    const text = VALID.replace(/footer:\n {2}mockMarker: Mock marker\n/, 'footer:\n');
    expect(() => parseSite(text)).toThrow(
      new Error(`${SITE_FILE} is missing these strings: footer.mockMarker`),
    );
  });

  it('rejects a string written as another type', () => {
    expect(() => parseSite(VALID.replace('lang: en', 'lang: 12'))).toThrow(
      /missing these strings: lang$/,
    );
  });

  it('rejects a file that is not a mapping, or not YAML', () => {
    expect(() => parseSite('- a list\n')).toThrow(
      /missing these strings: lang, description, home.title/,
    );
    expect(() => parseSite('a: [unclosed')).toThrow(`${SITE_FILE} is not valid YAML`);
  });

  it('rejects "mock" written as anything but true or false', () => {
    expect(() => parseSite(VALID.replace('mock: true', 'mock: yes please'))).toThrow(
      `${SITE_FILE}: "mock" must be true or false`,
    );
  });
});

describe('loadSite', () => {
  it('reads src/content/_mock/site.yml under the given root', () => {
    const root = mkdtempSync(join(tmpdir(), 'site-'));
    mkdirSync(join(root, 'src', 'content', '_mock'), { recursive: true });
    writeFileSync(join(root, SITE_FILE), VALID);
    expect(loadSite(root).home.heading).toBe('Home heading');
  });

  it('reads the repository’s own mock copy by default', () => {
    expect(loadSite().mock).toBe(true);
  });
});
