Feature: Site baseline
  Every page shows its main content without JavaScript, can be zoomed, and an unknown address
  gets a real not-found page.

  @R-CNT-09
  Scenario: The home page shows its main content without JavaScript
    Given JavaScript is turned off
    When I open the home page
    Then the main content shows the home page heading

  @R-NFR-04
  Scenario: Pinch zoom is never disabled
    When I open every page of the site
    Then no page stops the visitor from zooming

  @R-CNT-02
  Scenario: An unknown address answers with status 404
    When I request an address that does not exist
    Then the response status is 404
    And the main content shows the not-found heading
