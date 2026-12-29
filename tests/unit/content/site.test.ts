// Site copy (§2.3, R-CNT-10, ADR-0033), read from the build's one content root (ADR-0109).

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
  parseYaml,
  REQUIRED,
  SITE_FILE,
  type SiteFile,
  siteDocuments,
} from '../../../src/lib/content/site.ts';
import { VERIFY_STRINGS } from '../../../src/lib/verify/copy.ts';

/** The verification page's strings, as site.yml nests them: at most one level under `verify`. */
const verifyCopy = (tag: string) => {
  const nested: Record<string, unknown> = {};
  for (const path of VERIFY_STRINGS) {
    const [, group, name] = path.split('.') as [string, string, string?];
    const text = `${tag} ${path}`;
    nested[group] = name ? { ...(nested[group] as object), [name]: text } : text;
  }
  return nested;
};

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
    verification: {
      heading: `${tag} verification heading`,
      hashLabel: `${tag} content hash`,
      documentLabel: `${tag} document`,
      blockLabel: `${tag} block`,
      commandLabel: `${tag} command`,
      proof: `${tag} proof`,
      rootLabel: `${tag} root`,
      stepsLabel: `${tag} steps`,
    },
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
    chainDescription: `${tag} chain description`,
    keyDescription: `${tag} key description`,
    verifyDescription: `${tag} verify description`,
    notFoundDescription: `${tag} nf description`,
    personName: `${tag} person`,
  },
  nav: {
    label: `${tag} nav label`,
    posts: `${tag} nav posts`,
    work: `${tag} nav work`,
    about: `${tag} nav about`,
  },
  private: { draftMarker: `${tag} draft marker` },
  chain: {
    title: `${tag} chain title`,
    heading: `${tag} chain heading`,
    intro: `${tag} chain intro`,
    testLabel: `${tag} chain testLabel`,
    block: `${tag} chain block`,
    genesis: `${tag} chain genesis`,
    fingerprint: `${tag} chain fingerprint`,
    fingerprintNote: `${tag} chain fingerprintNote`,
    hashLabel: `${tag} chain hashLabel`,
    timeLabel: `${tag} chain timeLabel`,
    codeLabel: `${tag} chain codeLabel`,
    messageLabel: `${tag} chain messageLabel`,
    keyLabel: `${tag} chain keyLabel`,
  },
  key: {
    title: `${tag} key title`,
    heading: `${tag} key heading`,
    intro: `${tag} key intro`,
    keyLabel: `${tag} key keyLabel`,
    hashLabel: `${tag} key hashLabel`,
  },
  verify: verifyCopy(tag),
});

const REAL = 'root/site.yml';
const real = (data: unknown): SiteFile => ({ name: REAL, data });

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
      'posts.verification.heading',
      'posts.verification.hashLabel',
      'posts.verification.documentLabel',
      'posts.verification.blockLabel',
      'posts.verification.commandLabel',
      'posts.verification.proof',
      'posts.verification.rootLabel',
      'posts.verification.stepsLabel',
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
      'meta.chainDescription',
      'meta.keyDescription',
      'meta.verifyDescription',
      'meta.notFoundDescription',
      'meta.personName',
      'private.draftMarker',
      'chain.title',
      'chain.heading',
      'chain.intro',
      'chain.testLabel',
      'chain.block',
      'chain.genesis',
      'chain.fingerprint',
      'chain.fingerprintNote',
      'chain.hashLabel',
      'chain.timeLabel',
      'chain.codeLabel',
      'chain.messageLabel',
      'chain.keyLabel',
      'key.title',
      'key.heading',
      'key.intro',
      'key.keyLabel',
      'key.hashLabel',
      ...VERIFY_STRINGS,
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
      'private',
      'chain',
      'key',
      'verify',
    ]);
    expect(LINK_LISTS).toEqual(['homeSections.contactLinks']);
  });

  it('names the file', () => {
    expect(SITE_FILE).toBe('site.yml');
  });
});

describe('parseYaml', () => {
  it('reads YAML, and names a file that is not YAML', () => {
    expect(parseYaml('a.yml', 'x: 1\n')).toEqual({ x: 1 });
    expect(() => parseYaml('a.yml', 'a: [unclosed')).toThrow(new Error('a.yml is not valid YAML'));
  });
});

describe('chooseCopy', () => {
  it('uses a complete site.yml, in any build', () => {
    expect(chooseCopy(real(copy('real')), true)).toEqual(copy('real'));
    expect(chooseCopy(real({ mock: true, ...copy('mock') }), false)).toEqual(copy('mock'));
  });

  it('fails without site.yml, naming it; nothing falls back to another file', () => {
    for (const production of [true, false]) {
      expect(() => chooseCopy(real(undefined), production)).toThrow(
        new Error(`${REAL} is missing, and every build needs the site's copy`),
      );
    }
  });

  it('fails on a missing string, naming each', () => {
    const partial = { ...copy('real'), home: { title: 'x' }, footer: { mockMarker: ' ' } };
    for (const production of [true, false]) {
      expect(() => chooseCopy(real(partial), production)).toThrow(
        new Error(`${REAL} is missing these strings: home.heading, home.intro, footer.mockMarker`),
      );
    }
  });

  it('fails on a file that is not a mapping, or is empty', () => {
    for (const data of [['a list'], null]) {
      expect(() => chooseCopy(real(data), false)).toThrow(
        `${REAL} is missing these strings: ${REQUIRED.join(', ')}`,
      );
    }
  });

  it('treats a string written as another type as missing', () => {
    expect(() => chooseCopy(real({ ...copy('real'), lang: 12 }), false)).toThrow(
      new Error(`${REAL} is missing these strings: lang`),
    );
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
    expect(chooseCopy(real(withLinks(two)), true).homeSections.contactLinks).toBe(two);
    for (const broken of [
      [],
      'https://a.example/',
      [{ label: 'a', url: 'https://a.example/' }, { label: 'b' }],
      [{ url: 'https://a.example/' }],
      [{ label: ' ', url: 'https://a.example/' }],
      [null],
    ]) {
      expect(() => chooseCopy(real(withLinks(broken)), false)).toThrow(
        new Error(`${REAL} is missing these strings: homeSections.contactLinks`),
      );
    }
  });

  it('rejects "mock" written as anything but true or false', () => {
    expect(() => chooseCopy(real({ mock: 'yes', ...copy('real') }), false)).toThrow(
      new Error(`${REAL}: "mock" must be true or false`),
    );
  });

  it('in production, fails on a site.yml marked "mock: true"', () => {
    expect(() => chooseCopy(real({ mock: true, ...copy('real') }), true)).toThrow(
      new Error(
        `${REAL} is marked "mock: true", and a production build (SITE_ENV=production) must not contain mock content`,
      ),
    );
    expect(chooseCopy(real({ mock: false, ...copy('real') }), true)).toEqual(copy('real'));
  });
});

describe('loadSite', () => {
  const yaml = (data: object) => JSON.stringify(data);

  /** A project folder whose prepared content root holds the given site.yml, if any. */
  function project(text?: string): string {
    const cwd = mkdtempSync(join(tmpdir(), 'site-'));
    const root = join(cwd, 'src', 'generated', 'content');
    mkdirSync(root, { recursive: true });
    if (text !== undefined) writeFileSync(join(root, 'site.yml'), text);
    return cwd;
  }
  const production = { CONTENT_ROOT: 'store/', SITE_ENV: 'production' };

  it("reads the copy from the build's prepared root, and marks every preview build", () => {
    const cwd = project(yaml({ mock: true, ...copy('mock') }));
    expect(loadSite({}, cwd)).toEqual({ ...copy('mock'), mock: true });
    expect(loadSite({ CONTENT_ROOT: 'store' }, cwd).mock).toBe(true);
  });

  it('never marks a production build', () => {
    const cwd = project(yaml(copy('real')));
    expect(loadSite(production, cwd)).toEqual({ ...copy('real'), mock: false });
  });

  it('names a missing or broken site.yml by the file it was copied from', () => {
    expect(() => loadSite(production, project())).toThrow(
      /^store\/site\.yml is missing, and every build needs/,
    );
    expect(() => loadSite({}, project('a: [unclosed'))).toThrow(
      'src/content/_mock/site.yml is not valid YAML',
    );
  });

  it('lists the site.yml the build read, for the redaction check (R-CNT-08)', () => {
    expect(siteDocuments(production, project('a: 1\n'))).toEqual([
      { filePath: 'store/site.yml', data: { a: 1 } },
    ]);
    expect(siteDocuments({}, project('just text\n'))).toEqual([]);
    expect(siteDocuments({}, project(''))).toEqual([]);
    expect(siteDocuments({}, project())).toEqual([]);
  });
});

describe.each([
  ['home', 'torus'],
  ['about', 'globe'],
  ['notFound', 'field'],
] as const)('optional scene copy: %s.%s', (group, scene) => {
  const read = (value: unknown) => {
    const site = copy('sample');
    const data = { ...site, [group]: { ...site[group], [scene]: value } };
    return chooseCopy({ name: SITE_FILE, data }, true)[group];
  };
  it('preserves the caption and description as written', () => {
    const words = { caption: ' x ', description: ' y ' };
    expect(read(words)).toHaveProperty(scene, words);
  });
  it.each([
    null,
    {},
    { caption: 'x' },
    { description: 'y' },
    { caption: ' ', description: 'y' },
    { caption: 'x', description: 1 },
  ])('rejects incomplete scene copy %j', (value) => {
    expect(() => read(value)).toThrow(new RegExp(`${group}\\.${scene}`));
  });
});
