Feature: Security headers
  Every response the site sends, the not-found page included, carries the security headers,
  and nothing on the site runs a script it did not ship itself or sets a cookie.

  @R-NFR-06
  Scenario: Every page is served with the required security headers
    When I request every address the site serves, and one it does not
    Then every response carries the required security headers

  @R-NFR-06
  Scenario: The content security policy never allows inline scripts
    When I request every address the site serves, and one it does not
    Then no response's content security policy allows inline scripts
    And a script written into any page does not run

  @R-NFR-06
  Scenario: No page sets a cookie or loads a third-party script
    When I open every page of the site, and an address it does not serve
    Then no response set a cookie
    And the browser holds no cookie for the site
    And every script the pages loaded came from the site itself
