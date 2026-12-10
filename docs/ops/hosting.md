# Hosting: Cloudflare dashboard steps

The site is served by Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
integration (D-5, ADR-0019). These steps are done once, by the owner, in the GitHub and Cloudflare
dashboards. GitHub holds no Cloudflare secrets, and agents never handle Cloudflare credentials.

1. **GitHub app.** Install the "Cloudflare Workers & Pages" app with access to this repository,
   then authorize it for your own account. These are two separate steps.
2. **Import.** In the Cloudflare dashboard, under Workers & Pages, create a Worker by importing
   this repository. Name it `rae-rs`, the `name` in `wrangler.jsonc`. If the two differ,
   deploys go to a different Worker. Its address, `https://rae-rs.r-lee-intl.workers.dev`, is
   production until the domain (S7.3), and the site's own links point to it (ADR-0094).
3. **Build command.** Settings › Build: set the build command to `pnpm build`. Keep the default
   deploy command (`npx wrangler deploy`) and preview command (`npx wrangler preview`).
4. **Branches.** Settings › Build › Branch control: the production branch is the repository's
   default branch, `master`. Some screens don't offer a choice, because `master` is the only
   one. Tick the setting for builds of non-production branches ("Enable Preview Builds"), so
   each PR gets a preview.
5. **Build variables.** Settings › Build › Build variables and secrets. They apply to every
   build, production included:
   - No `NODE_VERSION`. Cloudflare takes Node from `.node-version` in the repository, which a test
     keeps equal to `devEngines` in `package.json` (ADR-0021). If an older setup has
     `NODE_VERSION`, delete it, so the version is set in one place only.
   - `SITE_ENV` = `preview`, until launch (S7.3). It means "this build may show mock content",
     not "this is a preview deploy". A `production` build must fail while any page still uses
     mock content (R-CNT-10), so it switches to `production` only at launch, once your own
     content is written.
6. **Domains.** Settings › Domains & Routes: keep `workers.dev` and previews on, so each PR gets
   a preview URL. Add no custom domain until S7.3.
7. **No GitHub secrets.** None are needed.

## Checking it works

- Each PR gets Cloudflare's build check and a comment with its preview URL, and the gate report
  links the preview.
- Every production response carries the security headers (R-NFR-06), the 404 page included
  (OD-4). To look for yourself, run `curl -sI https://rae-rs.r-lee-intl.workers.dev/no-such-page/`.
  The status is 404, and the `content-security-policy`, `strict-transport-security`,
  `x-content-type-options`, `referrer-policy` and `permissions-policy` headers are all there.
- Previews are exempt for the 404 page (OD-9, ADR-0026): Cloudflare serves it with the headers to
  a browser, but `curl` gets a bare `Not found` without them. Open a preview's unknown address in
  a browser to see the real 404 page.
- The production check (`.github/workflows/production.yml`) runs the security-header, baseline
  and deployed-links scenarios against production, the address set as `SITE_ADDRESS`
  (ADR-0095). It runs after any successful "Workers Builds: …" check on `master`'s newest commit,
  daily, and by hand from the Actions tab. A failure shows as a failed check on `master`'s newest
  commit, and GitHub emails you when a scheduled run fails. To run the same check from your
  machine: `SITE_URL=https://rae-rs.r-lee-intl.workers.dev pnpm test:deployed` (after
  `pnpm build`).
- The site's own links (canonical addresses, `og:url`, JSON-LD, the feed, the sitemap and
  `robots.txt`) lead to the production address, set once as `SITE_ADDRESS` in
  `src/lib/page/feeds.ts`. To check that they lead to the deployed pages, run
  `SITE_URL=https://rae-rs.r-lee-intl.workers.dev pnpm test:deployed`, which also runs
  `features/site/deployed-links.feature`.
- A push to `master` deploys to the production `workers.dev` address.
