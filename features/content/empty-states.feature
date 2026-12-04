Feature: Empty states
  A site with its copy written but no posts, work or log entries yet still builds for production.
  It says there are no posts yet, and hides the sections and links that would lead nowhere.
  Each scenario builds a copy of the sample site in a temporary folder, in Chromium, Firefox and
  WebKit.

  @R-CNT-11
  Scenario: A production build with no posts, work or log entries builds and hides what is empty
    Given a copy of the sample site with no posts, work or log entries
    When the site is built for production from that content folder
    Then the build succeeds
    And the home page and the posts list show the "no posts yet" line from the site copy
    And the home page has no work section, and the about page has no log section
    And no page links the posts or the work, and every page links the about page
