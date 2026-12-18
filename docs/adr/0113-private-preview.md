# ADR-0113: The private preview: its base-path file, its network denial and how it serves

- Status: Proposed in the S2.9 PR (`m2/s2.9-private-preview`). Accepted when the owner merges it.
- Date: 2026-12-19
- Change: none to the whitepaper (a `spec-change` is proposed below)
- Whitepaper: 0.17.0, §2.3, §2.5, §4.6.1, §4.7, R-PUB-04
- Builds on: ADR-0073 (build modes), ADR-0108 (preparation), ADR-0109 (one content root)
- Amends: ADR-0108 §3 (the format of `preview.json`)

## Context

R-PUB-04 asks for a `private` build of the publishable tree and `drafts/`, served only on
`127.0.0.1`, under an unguessable base path that never appears on a command line, with a host
check, and never deployed. Drafts are marked with words from `site.yml`, and their documents are
byte-identical to what publishing would produce. §2.5 and §4.7 deny the network to every step
that reads the store. A build outside `private` mode must refuse `preview.json`.

The spec leaves open where the base path is kept and in what form, how the owner starts the
preview, how the network is denied, how a site whose pages give addresses from the root is served
under a base path, and how drafts and mock fallbacks are marked.

## Decision

1. **The base-path file is `<store>/private-preview`,** beside the content folder: for the owner,
   `~/vpw/private-preview`. It holds one line: a slash, at least 43 characters of `A-Z a-z 0-9 - _`,
   and a slash (`/<base64url of 32 random bytes>/`), with an optional final newline. The command
   makes it on first use from 32 bytes of `crypto.randomBytes`, with mode `600`, and refuses it
   when any group or other permission bit is set or when it holds anything else. Errors name the
   file and never show what it holds. Deleting the file gives a new base path on the next run.
2. **The owner's command is `pnpm preview:private <store> [--port <n>]`** (default port 4398). The
   store's location is an argument; the base path never is, nor an environment variable. It reads
   the base path, builds `<store>/content` in `private` mode, and serves `dist/`. It prints the
   address without the base path, and where the file is: the owner opens the file to complete the
   address. The server prints nothing else, and logs no request.
3. **A private build runs only with network access denied.** `SITE_ENV=private` is a third build
   mode. The content step refuses to run it unless Node's permission model denies the network
   (`process.permission.has('net') === false`), so `SITE_ENV=private pnpm build` stops before it
   reads anything. The command runs Astro with `node --permission --allow-fs-read=*
   --allow-fs-write=<working copy> --allow-worker --allow-addons`: no network, no child processes,
   writes only inside the working copy. Astro's bundler needs worker threads and its native addon.
   Reads aren't narrowed: Astro and Node read paths that differ between machines, and the denied
   network is what keeps a draft from leaving. Telemetry is off for the build.
4. **The build is what production would publish; the server rebases what it sends.** No Astro
   `base`: `dist/` and every document are exactly what production builds from the same tree, plus
   the draft markers. The server answers only `GET` and `HEAD` with the Host header
   `127.0.0.1:<port>` (so not `localhost`, which a DNS-rebinding page could name) under the whole
   base path. There it maps the rest of the path into `dist/`: a regular file, or a folder's
   `index.html`. Paths with dot segments, empty segments, backslashes, NUL or bad escapes never
   leave the build. A page the build lacks, and `404.html` at its own address, get the build's
   not-found page with 404, as production answers. Everything else gets the same empty 404, so an
   answer never says whether a page exists. When it sends a page or stylesheet, the server adds the
   base path to each address from the root, so styles, fonts and links stay under it. It changes
   only `href`, `src`, `srcset` (first address), `action` and `poster` in real tags, `style`
   attributes and elements, and `url()` in stylesheets: never text, code samples or scripts.
   Every answer sends `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and
   `X-Content-Type-Options: nosniff`, so the base path never leaves in a `Referer` header.
5. **`preview.json` is `{"drafts":[…],"mock":[…]}`.** Both lists hold source paths, sorted:
   the drafts, and every prepared item marked `mock: true`, a mock fallback included. A private
   build shows the mock marker when the mock list isn't empty (§4.6.1). A private build requires
   the file. Production and preview builds refuse it wherever pages ask for drafts, which every
   page does. A `preview.json` in a content folder was already refused as a path outside the
   publishable tree (ADR-0108).
6. **The draft marker is `private.draftMarker` in `site.yml`,** required in every build like every
   other string (design rule 6). A private build shows it on its own line: above a draft's
   heading on its page, under a draft in the posts list, the work list and the log, and in the
   footer when `site.yml` itself is a draft. It has no style of its own, so no stylesheet changes.
7. **Not here:** the clean extract of the adopted code (S5.7), which will run this same command
   from `~/vpw/workspace/<sha>/`; and the production `_headers` (CSP and the rest), which the
   preview doesn't send.

## Consequences

- The owner previews with `pnpm preview:private ~/vpw` and opens the address under the base path
  in `~/vpw/private-preview`. Navigation works as on the live site.
- Residual (§4.7, "A draft read by a compromised dependency"): a native addon or a worker thread
  the build allows could open the network itself, since the permission model covers only
  JavaScript's APIs. The server process listens, so the permission model can't deny it the
  network; its code opens no connection, which a unit test checks.
- A preview build is byte-identical to `master`'s except for the order of the lines in the home
  page's inline style element: the list components' new imports move them in Vite's module graph.
  The one unscoped line stays first, and the rule that moves applies only to the home page's own
  sections, which no other rule there matches, so the cascade and every screenshot are unchanged.
- The production sample site and the mock `site.yml` gain `private.draftMarker`; the owner adds
  the same key to the real `site.yml` before the first publication, or a production build fails.
- Proposed `spec-change`: §2.5's store table gains `~/vpw/private-preview` (the base path, mode
  `600`), and §4.6.1 names the command.
