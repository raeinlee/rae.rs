# ADR-0149: A redacted name is looked for as a reader sees it

- Status: Proposed in the S4.15 PR (`m4/s4.15-redacted-name-markup`). Accepted when the owner merges it.
- Date: 2027-01-01
- Requirements: R-CNT-08
- Whitepaper: 0.21.3, §3.1; no change to it
- Amends: ADR-0065, decisions 1 and 2 (the matching rule, and that the build's rule is the gate's)

## Context

M4's recheck published a redacted organisation's name (`docs/qa/M4.md`, F3). One word of it was bold, so the
text as written, `Paper **Moon** Press`, doesn't contain the name, while the page shows all of it. A link,
code or a backslash line break inside the name did the same. Invisible characters, and ß written as SS, gave
text that looks like the name. A published name can't be recalled.

## Decision

1. **The build looks in two texts of each body:** the Markdown as written, as before, and the text its page shows.
   The second is read with the projection's own Markdown parser. It joins the text of formatted words, links,
   code and maths, and an image's alternative text. Addresses and titles of links and images are looked at too.
2. **Names and texts are compared as they look,** in every field: after ADR-0065's normalization, invisible
   characters are dropped (Unicode's Default_Ignorable_Code_Point), curly and straight apostrophes and quotation
   marks are the same, and both sides are put in capitals, which makes ß and SS the same.
3. **The build may be stricter than G-REDACT.** ADR-0065 kept the two equal, so that the build accepts only what
   the gate accepts. That still holds: this rule finds everything the old one found, and more. S4.16 brings the
   gate level.

## Not covered

- A name with no space between its words (`PaperMoonPress`), as ADR-0011 decided: short names would be found inside
  ordinary words.
- A CJK name broken across two lines. The page shows a space there.
- Look-alike letters from another alphabet, initials, and part of a name.
- A name that is a common word (ADR-0065, decision 5), and text inside a picture.
- A TeX command around part of a name, such as `$\text{Moon}$`. S4.16 reads the built page, where the command is gone.

## Consequences

- A name with formatting inside it stops the build, which names the file and the field, never the name.
- A name can be found across two paragraphs, when one ends with its first words and the next starts with the rest.
  The check of the text as written did that already.
