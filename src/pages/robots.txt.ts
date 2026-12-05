// robots.txt (R-CNT-02, R-NFR-05, ADR-0062): every crawler may read every page, and the sitemap
// is at the site's address.
import type { APIRoute } from 'astro';
import { robotsTxt, SITE_ADDRESS } from '../lib/page/feeds.ts';

export const GET: APIRoute = ({ site }) => new Response(robotsTxt(site ?? new URL(SITE_ADDRESS)));
