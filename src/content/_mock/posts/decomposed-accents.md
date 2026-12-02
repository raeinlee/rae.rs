---
# Mock post (whitepaper §2.3, design rule 4 in docs/plan.md). Placeholder text that exercises the
# layout; none of it is the owner's writing.
mock: true
title: "Café, naïve, Ångström: a title stored in decomposed (NFD) form"
summary: "Mock post: every accent in the title is a separate combining mark, so naïve string comparisons see different bytes."
date: 2026-02-02
tags: ["unicode", "Ledger"]
---

Mock body. The title above is stored in Unicode normalization form D: each accented letter is a
base letter followed by a combining mark. It should render exactly like its composed twin.
