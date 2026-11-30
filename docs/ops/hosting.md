# Hosting: Cloudflare dashboard steps

The site is served by Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
integration (D-5, ADR-0019). These steps are done once, by the owner, in the GitHub and Cloudflare
dashboards. GitHub holds no Cloudflare secrets, and agents never handle Cloudflare credentials.

1. **GitHub app.** Install the "Cloudflare Workers & Pages" app with access to this repository,
   then authorize it for your own account. These are two separate steps.
2. **Import.** In the Cloudflare dashboard, under Workers & Pages, create a Worker by importing
   this repository. Name it `personal`, the `name` in `wrangler.jsonc`. If the two differ,
   deploys go to a different Worker.
3. **Build command.** Settings › Build: set the build command to `pnpm build`. Keep the default
   deploy command (`npx wrangler deploy`) and preview command (`npx wrangler preview`).
4. **Branches.** Settings › Build › Branch control: the production branch is the repository's
   default branch, `master`. Some screens don't offer a choice, because `master` is the only
   one. Tick the setting for builds of non-production branches ("Enable Preview Builds"), so
   each PR gets a preview.
5. **Build variables.** Settings › Build › Build variables and secrets. They apply to every
   build, production included:
   - `NODE_VERSION` = `26.13.1`: the Node version CI uses. Without it, the deploy command runs on
     the build image's default Node, and npm refuses to run (`EBADDEVENGINES`). When Node is
     upgraded, change this and `devEngines` in `package.json` together.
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
- Every response carries the security headers (R-NFR-06), the 404 page included (OD-4). To look
  for yourself, run `curl -sI <preview URL>/no-such-page/`. The status is 404, and the
  `content-security-policy`, `strict-transport-security`, `x-content-type-options`,
  `referrer-policy` and `permissions-policy` headers are all there.
- A push to `master` deploys to the production `workers.dev` address.
