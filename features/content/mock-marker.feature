Feature: The mock-content marker can be seen
  Every page of a preview ends with a marker that says its words are placeholders. It is a warning,
  so it has to be visible on the page a visitor gets, with the page's own styles, not only present
  in its text.

  @R-CNT-10
  Scenario Outline: The marker is visible on every page, in the <scheme> color scheme, on a screen <width> pixels wide
    Given a screen <width> pixels wide
    And my device prefers a <scheme> color scheme
    When I open every page of the site, and an address it does not serve, and scroll to its mock-content marker
    Then on every page the marker is on screen, uncovered, and as readable as the page's text must be

    Examples:
      | scheme | width |
      | light  | 375   |
      | light  | 1280  |
      | dark   | 375   |
      | dark   | 1280  |
