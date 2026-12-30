// What the build does after Astro, for linked images (whitepaper §4.8, R-NFR-06, ADR-0106): it
// completes the CSP's img-src in dist/_headers from the two lists, and only a build outside
// production serves the same-origin placeholder.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { parseHeadersFile } from '../../../gates/scripts/headers.ts';
import { DOCUMENTS_ROOT } from '../../../src/lib/content/collections.ts';
import { imageHosts } from '../../../src/lib/content/site.ts';
import { finishImages } from '../../../src/lib/images/finish.ts';
import {
  PLACEHOLDER_PATH,
  PLACEHOLDER_SVG,
  readImageHosts,
  withImgSrc,
  YOUTUBE_THUMBNAILS,
} from '../../../src/lib/images/hosts.ts';

const PUBLIC_HEADERS = readFileSync('public/_headers', 'utf8');

/** A built project: its published site.json, and dist/ with the headers public/_headers gives. */
function project(site: string | undefined): string {
  const cwd = mkdtempSync(join(tmpdir(), 'finish-images-'));
  mkdirSync(join(cwd, DOCUMENTS_ROOT), { recursive: true });
  if (site !== undefined) writeFileSync(join(cwd, DOCUMENTS_ROOT, 'site.json'), site);
  mkdirSync(join(cwd, 'dist'));
  writeFileSync(join(cwd, 'dist', '_headers'), PUBLIC_HEADERS);
  return cwd;
}

/** Every source the img-src directive of each policy names, in order. */
function imgSources(headers: string): string[][] {
  const { rules, problems } = parseHeadersFile(headers);
  expect(problems).toEqual([]);
  return rules.flatMap((rule) =>
    rule.set
      .filter(([name]) => name === 'content-security-policy')
      .map(([, value]) => {
        const directive = value
          .split(';')
          .map((part) => part.trim().split(/\s+/))
          .find(([name]) => name === 'img-src');
        return directive?.slice(1) ?? [];
      }),
  );
}

describe('imageHosts', () => {
  it("reads image_hosts from the build's site.yml, naming the file it was copied from", () => {
    expect(imageHosts({}, project('image_hosts: [a.example.com]\n'))).toEqual(['a.example.com']);
    expect(imageHosts({}, project('name: x\n'))).toEqual([]);
    expect(() => imageHosts({}, project('image_hosts: [A.example.com]\n'))).toThrow(
      'src/content/_mock/site.yml: "image_hosts" must hold bare lowercase hostnames',
    );
    expect(() =>
      imageHosts({ SITE_ENV: 'production', CONTENT_ROOT: 'store' }, project('image_hosts: x\n')),
    ).toThrow('store/site.yml: "image_hosts" must be a list');
    expect(() => imageHosts({}, project(undefined))).toThrow(
      'src/content/_mock/site.yml is missing',
    );
  });
});

describe('finishImages', () => {
  it("writes img-src as exactly 'self', data:, i.ytimg.com and the listed hosts", () => {
    const cwd = project('image_hosts: [images.example.com, b.example.org]\n');
    finishImages(join(cwd, 'dist'), { SITE_ENV: 'production' }, cwd);
    const written = readFileSync(join(cwd, 'dist', '_headers'), 'utf8');
    const sources = imgSources(written);
    expect(sources.length).toBeGreaterThan(0);
    for (const list of sources) {
      expect(list).toEqual([
        "'self'",
        'data:',
        YOUTUBE_THUMBNAILS,
        'images.example.com',
        'b.example.org',
      ]);
    }
    expect(written).toBe(withImgSrc(PUBLIC_HEADERS, ['images.example.com', 'b.example.org']));
  });

  it('allows i.ytimg.com only when site.yml lists no host', () => {
    const cwd = project('name: x\n');
    finishImages(join(cwd, 'dist'), { SITE_ENV: 'production' }, cwd);
    for (const list of imgSources(readFileSync(join(cwd, 'dist', '_headers'), 'utf8'))) {
      expect(list).toEqual(["'self'", 'data:', YOUTUBE_THUMBNAILS]);
    }
  });

  it('serves the placeholder outside production only', () => {
    const preview = project('{}\n');
    finishImages(join(preview, 'dist'), {}, preview);
    expect(readFileSync(join(preview, 'dist', PLACEHOLDER_PATH), 'utf8')).toBe(PLACEHOLDER_SVG);

    const production = project('{}\n');
    finishImages(join(production, 'dist'), { SITE_ENV: 'production' }, production);
    expect(existsSync(join(production, 'dist', PLACEHOLDER_PATH))).toBe(false);
  });

  it("gives the mock build's headers the mock site.yml's hosts", () => {
    const mock = parse(readFileSync('src/content/_mock/site.yml', 'utf8'));
    const hosts = readImageHosts(mock.image_hosts, 'mock');
    for (const list of imgSources(withImgSrc(PUBLIC_HEADERS, hosts))) {
      expect(list).toEqual(["'self'", 'data:', YOUTUBE_THUMBNAILS, ...hosts]);
    }
  });
});
