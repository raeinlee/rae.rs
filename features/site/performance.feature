Feature: Pages stay still, run no script they don't need, and talk only to the site
  A page doesn't move under the visitor while it loads. When a font arrives after the page is
  shown, prose may re-wrap onto more or fewer lines in the site's own typeface, but the header,
  the navigation and the column stay exactly where they were, and no line changes height
  (ADR-0084). The fonts are preloaded, so they usually arrive in time, but not always. A page
  with no interactive island holds and loads no script. No page makes the visitor's browser
  contact anyone but the site itself. The pages are the ones in the built site, so a new route is
  covered as soon as it is built, and an address the site doesn't serve shows the not-found page,
  which is checked the same way. Lighthouse's scores are measured by G-LH and its island budgets
  by G-JS, not here.

  @R-NFR-01
  Scenario Outline: Nothing moves while a page and its fonts load, unless a font arrives late, on a screen <width> pixels wide
    Given a screen <width> pixels wide
    When I open every page of the site, and an address it does not serve, and watch it while it and its fonts load
    Then on every page whose fonts all arrived before it was shown, nothing moved
    And on every page with a font that arrived after it was shown, only prose re-wrapped

    Examples:
      | width |
      | 375   |
      | 1280  |

  @R-NFR-01
  Scenario Outline: When fonts arrive late, only prose re-wraps, on a screen <width> pixels wide
    Given a screen <width> pixels wide
    When I open every page of the site, and an address it does not serve, with its fonts held back until it is shown
    Then every page was shown before its fonts arrived
    And the header and navigation of every page stayed exactly where they were
    And no block on any page moved sideways
    And every text block that changed height did so by whole lines

    Examples:
      | width |
      | 375   |
      | 1280  |

  @R-NFR-02
  Scenario: A page with no island holds no script and loads none
    When I open every page of the site, and an address it does not serve, and note its scripts
    Then at least one page has no island
    And no page without an island holds a script or loads one

  @R-NFR-07
  Scenario Outline: No page sends a request to another origin, in the <scheme> color scheme
    Given my device prefers a <scheme> color scheme
    When I open every page of the site, and an address it does not serve, and scroll to its end
    Then every request the pages sent went to the site itself
    And no page asks the browser to connect to another origin ahead of time

    Examples:
      | scheme |
      | light  |
      | dark   |
