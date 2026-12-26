// Page metadata (R-CNT-05, R-NFR-05; ADR-0063): each page's canonical address at the site's one
// address (ADR-0062), the description of a work entry's page, and the JSON-LD that describes the
// owner (Person) and each post (BlogPosting). Every word comes from site.yml or the content; a
// redacted organisation is named only by its descriptor (R-CNT-08). Dates are the content's own,
// never the build clock's (P6, G-REPRO).

import { isoDay } from '../content/dates.ts';
import { shownOrg } from '../content/work.ts';
import { SITE_ADDRESS } from './feeds.ts';

const SCHEMA = 'https://schema.org';

/** A page's address on the site, from its path as the browser requests it. */
export function canonicalUrl(path: string): string {
  return new URL(path, SITE_ADDRESS).href;
}

/** The address of a post's image for link previews (R-CNT-06), from the post's id. */
export function ogImageUrl(id: string): string {
  return canonicalUrl(`/og/${encodeURIComponent(id)}.png`);
}

/** A work entry page's description: its role, then its organisation or descriptor. */
export function workDescription(data: Parameters<typeof shownOrg>[0] & { role: string }): string {
  return `${data.role}, ${shownOrg(data)}`;
}

const person = (name: string) => ({ '@type': 'Person', name, url: SITE_ADDRESS });

/** The owner, as the home and about pages describe them. */
export function personLd(name: string) {
  return { '@context': SCHEMA, ...person(name) };
}

interface PostData {
  title: string;
  summary: string;
  date: Date;
  tags: string[];
  lang: string;
}

/** A post, written by the owner, at its canonical address. */
export function blogPosting(data: PostData, path: string, author: string) {
  const url = canonicalUrl(path);
  return {
    '@context': SCHEMA,
    '@type': 'BlogPosting',
    headline: data.title,
    description: data.summary,
    datePublished: isoDay(data.date),
    inLanguage: data.lang,
    keywords: data.tags,
    url,
    mainEntityOfPage: url,
    author: person(author),
  };
}

/** JSON for a <script type="application/ld+json">: "<" is escaped, so no text can close it. */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
