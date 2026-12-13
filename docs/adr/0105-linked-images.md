# ADR-0105: Images and videos are linked, never committed

- Status: Proposed in the `spec-change/linked-images` PR. Accepted when the owner merges it.
- Date: 2026-12-14
- Change: spec-change
- Whitepaper: 0.16.0, §4.7, §4.8 (new), §9 (D-30)

## Context

The publishable tree holds only `site.yml`, `posts/*.md`, `work/*.md` and `log/*.yml`, so a post
had no way to show an image. Committing images would mean a new document type: a change to the
frozen path grammar (§4.4.3), the projection, the signer and both verifiers, and binary files in
the owner's store and every state. A YouTube embed would load third-party scripts and cookies,
against R-NFR-06 and R-NFR-07.

## Decision

The owner, 2026-12-14 (D-30):
1. **Images are hosted elsewhere and linked** with plain Markdown, `![alt](https://…)`. A
   document commits the address and the alt text, never the image, and the site promises nothing
   about what the address serves. Protocol v1 is unchanged.
2. **Allowlisted hosts only:** the owner's Cloudflare image store and `i.ytimg.com` (YouTube's
   thumbnails), in one list in code. Adding a host (another major service) is a one-line change.
   The CSP's `img-src` names exactly `'self'`, `data:` and the listed hosts. A build fails on a
   non-`https:` address or an unlisted host. The check is in the site's rendering code, not in the
   projection, so protocol v1's projection is untouched.
3. **Privacy:** `referrerpolicy="no-referrer"`. The host sees a visitor's address and the time of
   the request; the owner accepts this. The site tracks no one itself.
4. **The layout sets the size** (the skeleton method). Each image sits in a fixed 16:9 box at the
   column's width, with a still placeholder in `--rule` until it loads, and `object-fit: contain`.
   The image's own size never moves the page. Images load lazily.
5. **Videos are thumbnails that link out.** No embed, no `<iframe>`, no third-party script.
6. **Tests:** one layout check (the box keeps its size when the image arrives), on a same-origin
   placeholder that only non-production builds accept. No test reaches a third-party host.

## Assumptions

- **16:9 for every image.** The owner asked for a layout-set size and `contain`; one shape is the
  simplest. Portrait images show smaller, letterboxed. A per-image shape would need syntax beyond
  plain Markdown, so it waits for a need.
- The placeholder doesn't animate: §5.4 allows motion only in the ASCII object.

## Consequences

- No binary file enters the repository, the store's publishable tree or any state.
- A linked picture can change or vanish without a new block (§4.7). The address it was published
  under stays verifiable.
- G-LINK's weekly external check reports dead image links, without blocking.
- §3 is unchanged: images aren't scripts, set no cookies, and the site does no tracking, so
  R-NFR-06 and R-NFR-07 hold as written.
