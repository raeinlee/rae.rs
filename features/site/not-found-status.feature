Feature: The not-found page's status
  The not-found page tells browsers, search engines and link checkers that a page does not exist,
  even when it is opened by its own address.

  @R-CNT-02
  Scenario: The not-found page is never served with status 200
    When I open the not-found page by its own addresses, "/404" and "/404.html"
    Then each answers with status 404
    And each shows the not-found heading
