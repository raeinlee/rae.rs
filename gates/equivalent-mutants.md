# Equivalent mutants

Owner-controlled (whitepaper §2.4, §6.1 G-MUT; ADR-0007).

An equivalent mutant is a change Stryker makes to the code that no test can notice, because the
changed program behaves exactly like the original. Such a mutant can only be skipped with a
`Stryker disable` comment in the code, and §2.4 forbids marking a mutant as equivalent without an
entry here explaining why. G-MUT fails on any `Stryker disable` comment under `src/` or `signer/` that
no entry covers. G-SUPPRESS also requires an `ADR-NNNN` reference on the comment's line.

Entries are added by the owner, in a `gate-change` PR, usually after the verifier proposes them
(§6.6 step 5).

## Format

Each entry is a level-3 heading naming one file and the mutators the file's comments disable,
followed by the reason. `all` covers every mutator in the file.

```md
### src/lib/crypto/hex.ts: StringLiteral, ArithmeticOperator

Why no test can tell these mutants from the original: …
```

- The file is the path from the repository root.
- Mutator names are Stryker's (for example `StringLiteral`, `EqualityOperator`), in any letter
  case, separated by commas.
- The reason is the text up to the next heading. An entry without one fails G-MUT.

## Entries

None yet.
