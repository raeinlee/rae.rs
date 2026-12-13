# ADR-0106: The owner's image hosts are listed in `site.yml`

- Status: Proposed in the `spec-change/image-hosts-in-site-yml` PR. Accepted when the owner merges it.
- Date: 2026-12-14
- Change: spec-change
- Whitepaper: 0.17.0, §2.3, §4.7, §4.8, §9 (D-30 changed)
- Changes: ADR-0105, decision 2

## Context

ADR-0105 kept the image host allowlist in one list in code, so the owner's Cloudflare image store
would be named in the public repository. The owner doesn't want the hostname in the repository.
Visitors still see it in image addresses and the CSP; that is accepted.

A git-untracked setting (`.env`, a build variable) would keep it out of the repository but outside
every published state too: the CSP would depend on a value nobody can see, and no one could rebuild
the site's headers from a commit and a block (R-NFR-08). `site.yml` is outside the repository and
is published in every block, so it has neither problem.

## Decision

The owner, 2026-12-14:
1. **`site.yml` gains `image_hosts`:** a list of bare lowercase hostnames, with no scheme, port,
   path or wildcard. The site schema fails any other value. Missing or empty means no owner hosts.
2. **`i.ytimg.com` stays fixed in code.** The video rule (§4.8) is written against it, and it names
   nothing of the owner's.
3. **The build writes the CSP's `img-src`** into `dist/_headers`: exactly `'self'`, `data:`,
   `i.ytimg.com` and the hosts from `site.yml`. The same commit and the same `site.json` give the
   same header.
4. **The repository never holds the real host.** The mock `site.yml` lists a reserved example host
   (RFC 2606). Agents don't need the real value: tests use the mock and the same-origin placeholder.
5. **Adding a host** is a one-line edit to `site.yml` by the owner, published with the next block.
   It needs no PR.

## Assumptions

- One field in `site.yml` that isn't copy is simpler than a second owner-written file: it adds no
  path to the publishable tree's allowlist (§2.3) or to protocol v1's path grammar (§4.4.3).

## Consequences

- Adding a host is no longer reviewed in a PR. It is signed, as part of the block, by the owner.
- The hostname is public through the site and the published `site.json`, as it always would be, but
  not through the repository.
- `public/_headers` no longer carries the final `img-src`; the build completes it. G-HEADERS checks
  the built headers as before.
