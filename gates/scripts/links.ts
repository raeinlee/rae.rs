// G-LINK: links. Owner-controlled (whitepaper §2.4, §6.1; ADR-0011).
//
//   node gates/scripts/links.ts internal   every link inside the site (PR); writes $GATE_RESULT
//   node gates/scripts/links.ts external   every link to other sites (the weekly report, S0.8)
//
// linkinator serves dist/ the way Cloudflare does (a directory without its slash redirects;
// /name serves name.html) and checks every page in dist/ as a starting point, so a page that
// nothing links to is checked too. Links, images, scripts, styles and fragments (#id) count.
// Links to the site's own domain, read from the home page's canonical link, are checked against
// dist/ like any other internal link.

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { type AddressInfo, createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, type LinkResult } from 'linkinator';
import { pageRoutes, type Route } from './routes.ts';

export type LinkMode = 'internal' | 'external';
const MODES: LinkMode[] = ['internal', 'external'];

/** linkinator's static server host (STATIC_SERVER_HOST in its 8.1.0 source). */
const HOST = '127.0.0.1';

/** The site's own origin, from the canonical link on the home page, or null without one. */
export function siteOrigin(dist: string): string | null {
  let html: string;
  try {
    html = readFileSync(join(dist, 'index.html'), 'utf8');
  } catch {
    return null;
  }
  const link = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map((m) => m[0])
    .find((tag) => /\brel\s*=\s*["']?canonical\b/i.test(tag));
  const href = link?.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const value = href?.[1] ?? href?.[2] ?? href?.[3];
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** A port no one is listening on now, for linkinator's server. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, HOST, () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface Broken {
  /** The address as a path for internal links, or in full for external ones. */
  url: string;
  status: number | null;
  /** The page that holds the link, by its address. */
  from: string;
  reason: string;
}

/** Why a link is broken: the first error message linkinator gives, or its HTTP status. */
export function reasonOf(result: Pick<LinkResult, 'status' | 'failureDetails'>): string {
  for (const detail of result.failureDetails ?? []) {
    if (detail instanceof Error && detail.message) return detail.message;
    if (detail && typeof detail === 'object' && 'message' in detail && detail.message) {
      return String(detail.message);
    }
  }
  return result.status ? `HTTP ${result.status}` : 'no response';
}

interface Context {
  /** linkinator's server for dist/. */
  local: string;
  /** The site's own origin, whose links are rewritten to the local server. */
  site: string | null;
  /** Page files in dist/ by their address. */
  pages: Map<string, string>;
}

/** An address as the report shows it: a path for this site, the full URL for others. */
function shown(url: string, ctx: Context): string {
  const full = new URL(url, `${ctx.local}/`);
  if (full.origin !== ctx.local) return url;
  const path = `${full.pathname}${full.search}${full.hash}`;
  return ctx.pages.get(path.slice(1)) ?? path;
}

/** Whether a link points into this site. linkinator applies skip rules before rewriting. */
function isLocal(url: string, ctx: Context): boolean {
  const { origin } = new URL(url, `${ctx.local}/`);
  return origin === ctx.local || origin === ctx.site;
}

async function crawl(root: string, mode: LinkMode) {
  const dist = join(root, 'dist');
  const routes: Route[] = pageRoutes(dist);
  const port = await freePort();
  const origin = siteOrigin(dist);
  const ctx: Context = {
    local: `http://${HOST}:${port}`,
    site: origin,
    pages: new Map(routes.map((r) => [r.file, r.url])),
  };
  const result = await check({
    path: routes.map((r) => r.file),
    serverRoot: dist,
    port,
    recurse: false,
    cleanUrls: true,
    checkFragments: mode === 'internal',
    linksToSkip: async (link) => mode === 'internal' && !isLocal(link, ctx),
    urlRewriteExpressions: origin
      ? [{ pattern: new RegExp(`^${escapeRegExp(origin)}(?=/|$)`), replacement: ctx.local }]
      : [],
  });
  const counted = result.links.filter(
    (l): l is LinkResult & { parent: string } =>
      l.parent !== undefined &&
      l.state !== 'SKIPPED' &&
      (mode === 'internal' || !isLocal(l.url, ctx)),
  );
  const broken: Broken[] = counted
    .filter((l) => l.state === 'BROKEN')
    .map((l) => ({
      url: shown(l.url, ctx),
      status: l.status ?? null,
      from: shown(l.parent, ctx),
      reason: reasonOf(l),
    }))
    .sort((a, b) => `${a.url} ${a.from}`.localeCompare(`${b.url} ${b.from}`));
  return { pages: routes.length, checked: counted.length, broken };
}

export interface LinksIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
}

/** Runs G-LINK in one mode. Returns the exit code: 0 pass, 1 fail, 2 usage. */
export async function linksGate(mode: string | undefined, io: LinksIo): Promise<number> {
  if (!MODES.includes(mode as LinkMode)) {
    io.write('usage: node gates/scripts/links.ts <internal|external>\n');
    return 2;
  }
  let outcome = { pages: 0, checked: 0, broken: [] as Broken[] };
  const problems: string[] = [];
  try {
    outcome = await crawl(io.root, mode as LinkMode);
  } catch (err) {
    problems.push(String(err));
  }
  const { pages, checked, broken } = outcome;
  problems.push(...broken.map((b) => `${b.from} links to ${b.url}: ${b.reason}.`));
  const value = `${checked} ${mode} link(s) on ${pages} page(s), ${broken.length} broken`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(
    `\nlinks (${mode}): ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`,
  );
  if (io.resultFile) {
    const metrics = { pages, checked, broken: broken.length };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, broken, problems }, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await linksGate(process.argv[2], {
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
