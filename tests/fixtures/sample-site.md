# Sample site

`sample-site/` is fictional content for build scenarios and G-MOCK (R-CNT-10, design rule 5 in
`docs/plan.md`). A production build reads it only when `CONTENT_ROOT` points there. It is not
mock-marked, so a production build of it succeeds, and it is never deployed. None of it is the
owner's writing.

It holds only paths of the publishable tree (`site.yml`, `posts/<id>.md`, `work/<id>.md`,
`log/<id>.yml`): a production build refuses any other file in its content folder (R-PUB-05,
ADR-0109), which is why this note sits beside the folder, not in it.
