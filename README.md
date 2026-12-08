# rae.rs

A verifiable personal website. An experiment in agentic software engineering.

> **Under construction.** The engineering infrastructure is established. The website is being built incrementally. Follow the [roadmap](docs/plan.md).

## The website

The website is a chain of authorized states. Each time the owner publishes, the whole public state of the site (every post, work entry, log entry and line of site copy) is committed to one block: a Merkle root over its documents, mined to a small proof of work, and signed once by the owner's key in a separate macOS account.

Only documents in the publishable tree are ever published. Drafts and editorial history stay private.

Each block is recorded in a public ledger repository and anchored in Bitcoin through OpenTimestamps, automatically. Anyone can check a document with nothing more than `curl` and `sha256sum`, and the whole site with an independent verifier.

The ambition is to make the integrity, authorship and timestamp of published content independently verifiable, rather than matters of trust.

## The experiment

Inspired by Robert C. Martin's approach to agentic software development, this project explores a fundamental shift in engineering practice: **engineering the system that produces software, rather than the software alone.**

AI-generated code is deliberately not subject to manual code review. Human review would otherwise constrain machine productivity to human throughput.

Engineering effort is instead invested in architectural intent, executable specifications, agent harnesses, automated verification and continuous delivery.

The agents own implementation. The engineer owns intent, constraints and accountability.

## The gauntlet

Every change must survive an owner-controlled, executable gauntlet.

- **Correctness:** strict typing, unit and property tests, published cryptographic test vectors, coverage, mutation testing and Gherkin acceptance specifications.
- **Quality:** accessibility, Lighthouse, performance budgets, HTML validity, link integrity and functionality without JavaScript.
- **Integrity:** reproducible builds, dependency and license checks, secret scanning and security headers.
- **Self-defense:** protected gates, non-regressing thresholds and nightly adversarial validation of the verification machinery itself.

Recurring failures become improvements to the gauntlet, compounding the value of engineering effort across subsequent implementations.

The objective is not maximum code generation speed, but sustainable, verified delivery throughput.

## Documents

| Document                                   | Purpose                                        |
| ------------------------------------------ | ---------------------------------------------- |
| [`docs/whitepaper.md`](docs/whitepaper.md) | Vision, specification and architectural intent |
| [`docs/plan.md`](docs/plan.md)             | Roadmap and implementation milestones          |
| [`docs/adr/`](docs/adr/)                   | Architectural decisions and rationale          |
| [`features/`](features/)                   | Executable acceptance specifications           |

## Development

Requires Node LTS and pnpm.

```sh
pnpm install
pnpm dev
pnpm test
pnpm gauntlet
```

## Stack

Astro · TypeScript · @noble/hashes · @noble/curves · OpenTimestamps · Cloudflare Workers

## Authorship

Agents write the code. Every word published on the website is written by the owner.

## License

Copyright © 2026 raeinlee.

Source-available under the [PolyForm Strict License 1.0.0](LICENSE.md).

All published content remains the intellectual property of its author. All rights reserved.
