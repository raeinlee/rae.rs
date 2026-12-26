// Page metadata (R-CNT-05, R-NFR-05, R-CNT-08; ADR-0063): canonical addresses at the site's one
// address, work entries' descriptions, and the JSON-LD for the owner and for posts.

import { describe, expect, it } from 'vitest';
import { SITE_ADDRESS } from '../../../src/lib/page/feeds.ts';
import {
  blogPosting,
  canonicalUrl,
  jsonLdText,
  ogImageUrl,
  personLd,
  workDescription,
} from '../../../src/lib/page/meta.ts';

describe('canonicalUrl', () => {
  it("puts a page's path on the site's address", () => {
    expect(canonicalUrl('/')).toBe(SITE_ADDRESS);
    expect(canonicalUrl('/posts/a/')).toBe(`${SITE_ADDRESS}posts/a/`);
  });

  it('keeps a percent-encoded path as it is', () => {
    expect(canonicalUrl('/posts/%E4%BB%AE/')).toBe(`${SITE_ADDRESS}posts/%E4%BB%AE/`);
  });
});

describe('ogImageUrl', () => {
  it("names a post's image at the site's address, percent-encoded", () => {
    expect(ogImageUrl('a')).toBe(`${SITE_ADDRESS}og/a.png`);
    expect(ogImageUrl('仮')).toBe(`${SITE_ADDRESS}og/%E4%BB%AE.png`);
  });
});

describe('workDescription', () => {
  it('names the role and a named organisation', () => {
    expect(workDescription({ role: 'Role', org: 'Org', orgVisibility: 'named' })).toBe('Role, Org');
  });

  it("names only a redacted organisation's descriptor", () => {
    const data = {
      role: 'Role',
      org: 'Secret Org',
      orgVisibility: 'redacted' as const,
      orgDescriptor: 'A studio',
    };
    expect(workDescription(data)).toBe('Role, A studio');
    expect(workDescription(data)).not.toContain('Secret Org');
  });
});

describe('personLd', () => {
  it('is a schema.org Person at the site address', () => {
    expect(personLd('Name')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: 'Name',
      url: SITE_ADDRESS,
    });
  });
});

describe('blogPosting', () => {
  it('describes a post with its own words, its date as a day, and the owner as author', () => {
    const data = {
      title: 'Title',
      summary: 'Summary',
      date: new Date('2026-03-04T00:00:00Z'),
      tags: ['b', 'a'],
      lang: 'ja',
    };
    expect(blogPosting(data, '/posts/t/', 'Name')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: 'Title',
      description: 'Summary',
      datePublished: '2026-03-04',
      inLanguage: 'ja',
      keywords: ['b', 'a'],
      url: `${SITE_ADDRESS}posts/t/`,
      mainEntityOfPage: `${SITE_ADDRESS}posts/t/`,
      author: { '@type': 'Person', name: 'Name', url: SITE_ADDRESS },
    });
  });
});

describe('jsonLdText', () => {
  it('is JSON that cannot close the script element it sits in', () => {
    const data = { headline: '</script><script>alert(1)</script> & <!--' };
    const text = jsonLdText(data);
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual(data);
  });
});
