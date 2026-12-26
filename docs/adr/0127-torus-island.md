# ADR-0127: The torus island

- Status: Proposed in the S3.4 PR. Accepted when the owner merges it.
- Date: 2026-12-24
- Slices: S3.4, S3.5, S3.7 (`m3/s3.4-torus-motion`)
- Requirements: R-ASC-04, R-ASC-05, R-ASC-07, R-ASC-09, R-NFR-02, R-NFR-04, R-NFR-06
- Builds on: ADR-0012 (G-DEPS), ADR-0084 (script scenario), ADR-0123 (the still frame)

## Context

R-ASC-04 says the island "loads with `client:visible`". That is an Astro directive for framework
components, and G-DEPS rejects every `client:` directive, because it can't follow what a framework
ships (ADR-0012 §5). §4.5 makes islands plain TypeScript.

## Decision

1. **A plain script whose motion waits.** `src/islands/torus.ts` is loaded by a bundled `<script>` in
   the torus component. The motion starts when some of the drawing is on screen, which is what
   `client:visible` is for. Two things differ. The file is fetched with the page: it is small and
   doesn't block the page. And the drawing becomes a control as soon as the script runs, before the
   page's load event. If it waited to be seen, the Tab key's order could change while a visitor was
   tabbing through the page, which CI caught in WebKit.
2. **Every script is a file.** Astro writes a script under 4 kB into the page, which the CSP
   (`script-src 'self'`) blocks. `assetsInlineLimit` in `astro.config.mjs` turns that off for
   scripts only. Styles are handled as before.
3. **How a page shows it has an island.** The figure carries `data-island="torus"`. The R-NFR-02
   scenario accepts that mark as well as `<astro-island>`, and now only on the pages R-CNT-02 gives an
   island: `/`, `/about/`, the not-found page, `/verify/` and `/search/`. Before, the mark alone
   excused any page. Now a script on a post fails even if the post claims an island.
4. **One loop, or none.** The loop exists only while the drawing is on screen, in a visible tab, not
   held, not paused, and reduced motion is off. Otherwise no animation frame is asked for. Two frames
   are never less than 50 ms apart. A full turn takes about 25 seconds.
5. **Reduced motion** stops the ring turning by itself. Dragging and the arrow keys still turn it,
   one drawing for each movement the visitor makes, without a loop.
6. **Pausing (WCAG 2.2.2).** A click, a tap, Space or Enter pauses the ring, and the same again
   starts it. It works by mouse, touch and keyboard and needs no new words. Nothing on the page says
   so, and there is no visible button. The owner decided this on 2026-12-25, for the globe too.
7. **Touch.** `touch-action: pan-y pinch-zoom` leaves vertical swipes and pinches to the browser. A
   finger turns the ring once it has moved 10 px, more sideways than up or down. A swipe that starts
   vertically never turns it. A mouse drags in any direction after 4 px.
8. **Turning follows the screen.** The ring looks the same however it spins about its own axis, so
   any drag can be kept as a pitch and a yaw. Dragging down moves the near side down from every angle.
9. **The grid.** Font size still follows the container (ADR-0123). The script measures a character
   and draws as many as fit, up to 64×32, for example when a browser's minimum font size makes them
   larger. A measured shape within 3% of 0.6 counts as 0.6, so rounding never redraws the built frame.
10. **The control's name** is the scene's description from `site.yml`. Its role is `application`, so
    screen readers pass the arrow keys through. The role, the name and the tab stop are added by the
    script, so a page without JavaScript offers no control that does nothing.

11. **`/verify/` and `/search/` load the same way** (added 2026-12-26, owner): a plain script file, on
    their own pages only. It needs no framework and no change to G-DEPS.

## Rejected

- **`client:visible` with a framework, or teaching G-DEPS to accept it.** It adds a framework to a
  2 kB script.
- **Fetching the island only when visible.** It adds a loader and a second request, and saves
  nothing when the torus is in the first screen.
- **Stopping by itself within 5 seconds.** It meets WCAG 2.2.2 without a control, but the owner asked
  for a torus that turns.
