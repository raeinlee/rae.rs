// Site copy and the mock fallback (§2.3, R-CNT-10, ADR-0033).

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOG_KINDS } from '../../../src/lib/content/collections.ts';
import {
  chooseCopy,
  GROUPS,
  LINK_LISTS,
  loadSite,
  MOCK_SITE_FILE,
  parseYaml,
  REQUIRED,
  SITE_FILE,
  type SiteFile,
  siteDocuments,
} from '../../../src/lib/content/site.ts';

const copy = (tag: string) => ({
  lang: `${tag}-lang`,
  description: `${tag} description`,
  name: `${tag} name`,
  home: { title: `${tag} home title`, heading: `${tag} home heading`, intro: `${tag} intro` },
  notFound: { title: `${tag} nf title`, heading: `${tag} nf heading`, body: `${tag} nf body` },
  footer: { mockMarker: `${tag} marker` },
  about: {
    title: `${tag} about title`,
    heading: `${tag} about heading`,
    bio: `${tag} bio`,
    logHeading: `${tag} log heading`,
    kinds: Object.fromEntries(LOG_KINDS.map((kind) => [kind, `${tag} ${kind}`])),
  },
  posts: {
    listTitle: `${tag} posts title`,
    listHeading: `${tag} posts heading`,
    dateLabel: `${tag} date label`,
    tagsLabel: `${tag} tags label`,
    empty: `${tag} no posts`,
  },
  work: {
    title: `${tag} work title`,
    heading: `${tag} work heading`,
    role: `${tag} role`,
    org: `${tag} org`,
    period: `${tag} period`,
    ongoing: `${tag} ongoing`,
    stack: `${tag} stack`,
    outcomes: `${tag} outcomes`,
    links: `${tag} links`,
  },
  homeSections: {
    postsHeading: `${tag} latest heading`,
    workHeading: `${tag} featured heading`,
    contactHeading: `${tag} contact heading`,
    contactLinks: [{ label: `${tag} contact`, url: `https://${tag}.example/` }],
  },
  meta: {
    postsDescription: `${tag} posts description`,
    workDescription: `${tag} work description`,
    aboutDescription: `${tag} about description`,
    notFoundDescription: `${tag} nf description`,
    personName: `${tag} person`,
  },
  nav: {
    label: `${tag} nav label`,
    posts: `${tag} nav posts`,
    work: `${tag} nav work`,
    about: `${tag} nav about`,
  },
});

const REAL = 'root/site.yml';
const MOCK = 'root/_mock/site.yml';
const real = (data: unknown): SiteFile => ({ name: REAL, data });
const mockFile =
  (data: unknown = { mock: true, ...copy('mock') }) =>
  () => ({ name: MOCK, data });
const neverRead = () => {
  throw new Error('the mock copy was read');
};

describe('the strings the pages use', () => {
  it('lists every required string, and groups them by their first part', () => {
    expect(REQUIRED).toEqual([
      'lang',
      'description',
      'name',
      'home.title',
      'home.heading',
      'home.intro',
      'notFound.title',
      'notFound.heading',
      'notFound.body',
      'footer.mockMarker',
      'about.title',
      'about.heading',
      'about.bio',
      'about.logHeading',
      'about.kinds.talk',
      'about.kinds.release',
      'about.kinds.publication',
      'about.kinds.award',
      'about.kinds.oss',
      'about.kinds.milestone',
      'posts.listTitle',
      'posts.listHeading',
      'posts.dateLabel',
      'posts.tagsLabel',
      'posts.empty',
      'work.title',
      'work.heading',
      'work.role',
      'work.org',
      'work.period',
      'work.ongoing',
      'work.stack',
      'work.outcomes',
      'work.links',
      'homeSections.postsHeading',
      'homeSections.workHeading',
      'homeSections.contactHeading',
      'homeSections.contactLinks',
      'nav.label',
      'nav.posts',
      'nav.work',
      'nav.about',
      'meta.postsDescription',
      'meta.workDescription',
      'meta.aboutDescription',
      'meta.notFoundDescription',
      'meta.personName',
    ]);
    expect(GROUPS).toEqual([
      'lang',
      'description',
      'name',
      'home',
      'notFound',
      'footer',
      'about',
      'posts',
      'work',
      'homeSections',
      'nav',
      'meta',
    ]);
    expect(LINK_LISTS).toEqual(['homeSections.contactLinks']);
  });

  it('names the two files', () => {
    expect(SITE_FILE).toBe('site.yml');
    expect(MOCK_SITE_FILE).toBe('_mock/site.yml');
  });
});

describe('parseYaml', () => {
  it('reads YAML, and names a file that is not YAML', () => {
    expect(parseYaml('a.yml', 'x: 1\n')).toEqual({ x: 1 });
    expect(() => parseYaml('a.yml', 'a: [unclosed')).toThrow(new Error('a.yml is not valid YAML'));
  });
});

describe('chooseCopy in dev and preview builds', () => {
  it('uses the mock copy when there is no site.yml, and marks it', () => {
    expect(chooseCopy(real(undefined), mockFile(), false)).toEqual({
      copy: copy('mock'),
      mock: true,
    });
  });

  it('uses a complete site.yml without reading the mock copy', () => {
    expect(chooseCopy(real(copy('real')), neverRead, false)).toEqual({
      copy: copy('real'),
      mock: false,
    });
  });

  it('falls back to the mock copy one group at a time', () => {
    const partial = { ...copy('real'), home: { title: 'real home title', heading: '  ' } };
    delete (partial as Partial<typeof partial>).lang;
    const { copy: chosen, mock } = chooseCopy(real(partial), mockFile(), false);
    expect(mock).toBe(true);
    expect(chosen).toEqual({ ...copy('real'), lang: 'mock-lang', home: copy('mock').home });
  });

  it('marks a site.yml that says "mock: true"', () => {
    expect(chooseCopy(real({ mock: true, ...copy('real') }), neverRead, false)).toEqual({
      copy: copy('real'),
      mock: true,
    });
    expect(chooseCopy(real({ mock: false, ...copy('real') }), neverRead, false).mock).toBe(false);
  });

  it('names the mock strings a fallback needs but cannot find', () => {
    const partial = { ...copy('real'), footer: {} };
    const thin = { ...copy('mock'), footer: {}, home: {} };
    expect(() => chooseCopy(real(partial), mockFile(thin), false)).toThrow(
      new Error(`${MOCK} is missing these strings: footer.mockMarker`),
    );
    expect(() =>
      chooseCopy(real(undefined), () => ({ name: MOCK, data: undefined }), false),
    ).toThrow(`${MOCK} is missing these strings: ${REQUIRED.join(', ')}`);
  });

  it('treats an empty site.yml, which YAML reads as null, as having no strings', () => {
    expect(chooseCopy(real(null), mockFile(), false)).toEqual({ copy: copy('mock'), mock: true });
    expect(() => chooseCopy(real(null), neverRead, true)).toThrow(
      `${REAL} is missing these strings: ${REQUIRED.join(', ')}`,
    );
  });

  it('treats a string written as another type as missing', () => {
    const chosen = chooseCopy(real({ ...copy('real'), lang: 12 }), mockFile(), false);
    expect(chosen.copy.lang).toBe('mock-lang');
  });

  it('treats a list of links as missing unless every link has a label and an address', () => {
    const withLinks = (contactLinks: unknown) => ({
      ...copy('real'),
      homeSections: { ...copy('real').homeSections, contactLinks },
    });
    const two = [
      { label: 'a', url: 'https://a.example/' },
      { label: 'b', url: 'mailto:b@b.example' },
    ];
    expect(chooseCopy(real(withLinks(two)), neverRead, true).copy.homeSections.contactLinks).toBe(
      two,
    );
    for (const broken of [
      [],
      'https://a.example/',
      [{ label: 'a', url: 'https://a.example/' }, { label: 'b' }],
      [{ url: 'https://a.example/' }],
      [{ label: ' ', url: 'https://a.example/' }],
      [null],
    ]) {
      expect(() => chooseCopy(real(withLinks(broken)), neverRead, true)).toThrow(
        new Error(`${REAL} is missing these strings: homeSections.contactLinks`),
      );
      const chosen = chooseCopy(real(withLinks(broken)), mockFile(), false).copy;
      expect(chosen.homeSections).toEqual(copy('mock').homeSections);
    }
  });

  it('rejects "mock" written as anything but true or false', () => {
    expect(() => chooseCopy(real({ mock: 'yes', ...copy('real') }), neverRead, false)).toThrow(
      new Error(`${REAL}: "mock" must be true or false`),
    );
  });
});

describe('chooseCopy in production builds', () => {
  it('uses site.yml without reading the mock copy', () => {
    expect(chooseCopy(real(copy('real')), neverRead, true)).toEqual({
      copy: copy('real'),
      mock: false,
    });
  });

  it('fails without site.yml, naming it', () => {
    expect(() => chooseCopy(real(undefined), neverRead, true)).toThrow(
      new Error(
        `${REAL} is missing, and a production build (SITE_ENV=production) needs the owner's site copy`,
      ),
    );
  });

  it('fails on a missing string instead of falling back, naming each', () => {
    const partial = { ...copy('real'), home: { title: 'x' }, footer: { mockMarker: ' ' } };
    expect(() => chooseCopy(real(partial), neverRead, true)).toThrow(
      new Error(`${REAL} is missing these strings: home.heading, home.intro, footer.mockMarker`),
    );
  });

  it('fails on a file that is not a mapping', () => {
    expect(() => chooseCopy(real(['a list']), neverRead, true)).toThrow(
      `${REAL} is missing these strings: ${REQUIRED.join(', ')}`,
    );
  });

  it('fails on a site.yml marked "mock: true"', () => {
    expect(() => chooseCopy(real({ mock: true, ...copy('real') }), neverRead, true)).toThrow(
      new Error(
        `${REAL} is marked "mock: true", and a production build (SITE_ENV=production) must not contain mock content`,
      ),
    );
  });
});

describe('loadSite', () => {
  const yaml = (data: object) => JSON.stringify(data);

  /** A project folder with a content folder, `content`, holding the given files. */
  function project(files: Record<string, string>): string {
    const cwd = mkdtempSync(join(tmpdir(), 'site-'));
    for (const [path, text] of Object.entries(files)) {
      const file = join(cwd, 'content', path);
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, text);
    }
    return cwd;
  }

  const allEntries = {
    'posts/a.md': '',
    'work/a.md': '',
    'log/a.yml': '',
  };

  it('lists the site.yml files a build may read, for the redaction check (R-CNT-08)', () => {
    const cwd = project({ 'site.yml': 'a: 1\n', '_mock/site.yml': 'b: 2\n' });
    const env = { CONTENT_ROOT: 'content' };
    expect(siteDocuments(env, cwd)).toEqual([
      { filePath: 'content/site.yml', data: { a: 1 } },
      { filePath: 'content/_mock/site.yml', data: { b: 2 } },
    ]);
    expect(siteDocuments({ ...env, SITE_ENV: 'production' }, cwd)).toEqual([
      { filePath: 'content/site.yml', data: { a: 1 } },
    ]);
    expect(siteDocuments(env, project({ 'site.yml': 'just text\n' }))).toEqual([]);
    expect(siteDocuments(env, project({ 'site.yml': '' }))).toEqual([]);
  });

  it('reads the content folder CONTENT_ROOT names', () => {
    const cwd = project({ 'site.yml': yaml(copy('real')), ...allEntries });
    expect(loadSite({ CONTENT_ROOT: 'content' }, cwd)).toEqual({ ...copy('real'), mock: false });
  });

  it('marks the site when a collection falls back to mock entries', () => {
    const { 'log/a.yml': _, ...noLog } = allEntries;
    const cwd = project({ 'site.yml': yaml(copy('real')), ...noLog });
    expect(loadSite({ CONTENT_ROOT: 'content' }, cwd).mock).toBe(true);
  });

  it('falls back to the mock copy in the content folder', () => {
    const cwd = project({ '_mock/site.yml': yaml(copy('mock')), ...allEntries });
    expect(loadSite({ CONTENT_ROOT: 'content' }, cwd)).toEqual({ ...copy('mock'), mock: true });
  });

  it('in production, names the missing site.yml by its place in the content folder', () => {
    const cwd = project({ '_mock/site.yml': yaml(copy('mock')), ...allEntries });
    expect(() => loadSite({ CONTENT_ROOT: 'content/', SITE_ENV: 'production' }, cwd)).toThrow(
      /^content\/site\.yml is missing, and a production build/,
    );
  });

  it('in production, never marks the site, since nothing falls back', () => {
    const cwd = project({ 'site.yml': yaml(copy('real')) });
    expect(loadSite({ CONTENT_ROOT: 'content', SITE_ENV: 'production' }, cwd).mock).toBe(false);
  });

  it('names a site.yml that is not YAML', () => {
    const cwd = project({ 'site.yml': 'a: [unclosed' });
    expect(() => loadSite({ CONTENT_ROOT: 'content' }, cwd)).toThrow(
      'content/site.yml is not valid YAML',
    );
  });

  it('reads the repository’s own mock copy by default', () => {
    const site = loadSite();
    expect(site.mock).toBe(true);
    expect(site.footer.mockMarker).not.toBe('');
  });
});
