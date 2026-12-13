---
# Mock post (whitepaper §2.3, design rule 4 in docs/plan.md). Placeholder text that exercises the
# layout; none of it is the owner's writing.
mock: true
title: "A mock sampler of code blocks, written in MDX"
summary: "Mock MDX post with code in several languages and one very long line."
date: 2025-11-11
tags: ["code", "Ledger"]
---

Mock MDX body. This file is MDX, so it can hold an export like the one above.

```ts
export function mockHash(input: string): string {
  return [...input].reverse().join(''); // not a hash: a placeholder
}
```

```sh
curl -s https://example.org/posts/mock.md | sha256sum
```

```json
{ "mock": true, "aVeryLongKeyThatMakesThisLineOverflowOnNarrowScreensWithoutWrapping": "0123456789abcdef0123456789abcdef" }
```
