Feature: Home page and navigation
  The home page introduces the site, then lists the latest posts, the featured work and the ways
  to get in touch. Every page has the same navigation, which links each section that has content.
  Each scenario runs in Chromium, Firefox and WebKit, on the site's preview build.

  @R-CNT-02
  Scenario: The home page shows the intro, the latest posts, the featured work and the contact links, in that order
    When I open the home page
    Then the main content shows the intro, the latest posts, the featured work and the contact links, in that order
    And each of those sections is headed from the site copy
    And the contact section links every contact address from the site copy, named by its label

  @R-CNT-02
  Scenario: The latest posts are the newest published posts, at most 5
    When I open the home page
    Then the latest posts are the first posts of the posts list, in the same order, at most 5

  @R-CNT-02
  Scenario: The featured work is the featured entries, at most 3
    When I open the home page
    Then the featured work is the first featured entries of the work list, in the same order, at most 3

  @R-CNT-02 @R-CNT-11
  Scenario: Every page's navigation links each section that has content
    When I open every page of the site, and an address it does not serve, and note its navigation
    Then every page's navigation links posts, work and about, each only when it has content, in that order
    And each navigation link is worded from the site copy

  @R-NFR-04
  Scenario: At 200% zoom no page scrolls sideways
    Given a screen 1280 pixels wide, zoomed to 200%
    When I open every page of the site, and an address it does not serve, at that zoom
    Then no page scrolls sideways
