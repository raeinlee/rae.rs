// The routes of the built site. Owner-controlled (whitepaper §2.4; ADR-0008).
//
// Finds every route in dist/ for the gates that visit them: G-NOJS and G-A11Y (pages), G-JS
// (pages and their scripts) and G-HEADERS (every path). It handles every route shape in R-CNT-02:
// pages written as <dir>/index.html or <name>.html, the top-level 404.html, and every other file,
// such as /posts/<slug>.md, /chain.json, /rss.xml, the sitemaps and /robots.txt.

import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** "page": an HTML page. "not-found": the top-level 404.html. "file": anything else served. */
export type RouteKind = 'page' | 'not-found' | 'file';

export interface Route {
  /** The address a visitor requests, percent-encoded. */
  url: string;
  /** The file in dist/, relative to it, with forward slashes. */
  file: string;
  kind: RouteKind;
}

/** Cloudflare reads these as settings; it never serves them. */
const SETTINGS = new Set(['_headers', '_redirects']);

/** Every regular file under dir, relative to it. Links are skipped, so nothing outside is served. */
export function filesIn(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return filesIn(dir, path);
    return entry.isFile() ? [path] : [];
  });
}

const encode = (path: string) => path.split('/').map(encodeURIComponent).join('/');

function routeOf(file: string): Route {
  const lower = file.toLowerCase();
  if (lower === '404.html') return { url: '/404.html', file, kind: 'not-found' };
  if (lower === 'index.html' || lower.endsWith('/index.html')) {
    return { url: `/${encode(file.slice(0, -'index.html'.length))}`, file, kind: 'page' };
  }
  if (lower.endsWith('.html')) {
    return { url: `/${encode(file.slice(0, -'.html'.length))}`, file, kind: 'page' };
  }
  return { url: `/${encode(file)}`, file, kind: 'file' };
}

/** Every route in a built site, sorted by address. Throws when dist/ is missing or holds no page. */
export function findRoutes(dist: string): Route[] {
  if (!lstatSync(dist, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`dist/ is missing at ${dist}: run pnpm build first.`);
  }
  const routes = filesIn(dist)
    .filter((file) => !SETTINGS.has(file))
    .map(routeOf)
    .sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  if (!routes.some((route) => route.kind !== 'file')) {
    throw new Error(`dist/ at ${dist} holds no page.`);
  }
  return routes;
}

/** The HTML pages, the not-found page included. */
export function pageRoutes(dist: string): Route[] {
  return findRoutes(dist).filter((route) => route.kind !== 'file');
}
