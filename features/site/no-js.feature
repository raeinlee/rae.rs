Feature: Every route works without JavaScript
  With JavaScript turned off, every page of the site shows its main content under its main
  heading, and its navigation is made of plain links that take the visitor to the page they
  name. The pages are the ones in the built site, so a new route is covered as soon as it is
  built. An address the site doesn't serve shows the not-found page, which is checked the same way.

  @R-CNT-09
  Scenario: With JavaScript off, every page shows its main content under its main heading
    Given JavaScript is turned off
    When I open each page in the built site, and an address it does not serve
    Then each shows its main content, under exactly one visible main heading

  @R-CNT-09
  Scenario: With JavaScript off, every page's navigation works as plain links
    Given JavaScript is turned off
    When I open each page in the built site, and an address it does not serve
    Then each navigation link has an address that is a page of the site
    And following each navigation link from every page opens that page with its main content
