# ADR-0064: A JSON-LD data block is not client JS

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-05
- Kind: `spec-change` (whitepaper §6.3)
- Unblocks: S1.4b (`m1/s1.4b-metadata`, ADR-0063).

## Context

R-CNT-05 requires JSON-LD (`BlogPosting`, `Person`), and S1.4b puts a `BlogPosting` on every post
page. JSON-LD can only be written in HTML as `<script type="application/ld+json">`.

The accepted scenario "Maths and code in a post render without a script"
(`features/site/posts.feature`, R-CNT-07) ends with "And the page holds no script". Its step
counts every `<script>` element on the page, so with the `BlogPosting` block it fails in all three
browsers. R-CNT-05 and the scenario disagree only because "script" was never defined.

A JSON-LD block is data. Browsers never run it, the CSP doesn't apply to it, it loads nothing,
and G-JS already leaves out script elements whose type holds data (`gates/scripts/js-budget.ts`).
R-CNT-07's "neither ships client JS" and R-NFR-02's 0 KB budget for post pages are about code a
browser runs, which a data block is not.

## Decision

1. **"Client JS" and "script"** in requirements and scenarios mean script a browser runs: classic
   or module scripts, inline or loaded (whitepaper §4.5).
2. **A JSON-LD data block,** `<script type="application/ld+json">`, is structured data, not client
   JS. It is allowed on any page and G-JS doesn't count it.
3. **It MUST NOT contain a `<` that could close the element,** so no title or summary can end the
   block and turn what follows into markup (ADR-0063 escapes every `<`).
4. **R-CNT-05 says JSON-LD is written as such a data block.**
5. **The scenario text stays the same.** Its meaning is now pinned by §4.5. A `spec-change` PR may
   not change step code (§6.3, ADR-0029), and a reworded line would have no matching step and
   break G-BDD.

Rejected: rewording the scenario line in this PR (no step would match it); moving JSON-LD to an
external file (search engines read it inline, and it would still be a `<script>` element); leaving
JSON-LD off post pages (R-CNT-05 requires it).

## Consequences

- S1.4b narrows the step "the page holds no script" in `tests/bdd/steps/posts.steps.ts` so it
  ignores `application/ld+json` blocks and still fails on any other `<script>` element or any
  script request. S1.4b merges after this PR.
- ADR-0063's "Depends on" section, which expected this PR to reword the step, is brought in line
  by S1.4b.
- No gate changes: G-JS already treats data blocks this way.
