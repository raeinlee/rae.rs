# ADR-0138: The packages the site may send to browsers

- Status: Proposed in its `gate-change` PR (`gate-change/client-packages`). Accepted when the owner merges it.
- Date: 2026-12-28
- Requirements: R-CRY-12; none changed
- Builds on: ADR-0133 (a check earns its place)

## Context

A test in G-UNIT expected the site to send no npm package to browsers. That was true until `/verify/`:
R-CRY-12 has it hash and check signatures in the browser with `@noble/hashes` and `@noble/curves`. G-DEPS
accepts both packages, but the test fails as soon as the page exists.

## Decision

The test names the two packages R-CRY-12 asks for, and fails on any other. It still fails if G-DEPS meets
client code it can't follow.

It passes with either package missing, because `/verify/` lands in a later PR: a `gate-change` PR can't carry
site code (whitepaper §6.3).

## Consequences

- A third package in the browser still needs a `gate-change` PR, so the owner sees it before it ships.
- The test doesn't prove that `/verify/` uses the two packages. The page's own tests and scenarios do that.
- G-DEPS, its licence policy and its self-test patches are unchanged, and CI takes no longer.
