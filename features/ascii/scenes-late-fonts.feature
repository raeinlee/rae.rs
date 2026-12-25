Feature: A page with a scene is shown before its fonts arrive
  When the site's fonts are slow, a visitor reads the page in a fallback typeface until they come.
  A page with a scene is no exception, whatever alphabet its words are written in (ADR-0130).

  @R-NFR-01 @R-NFR-03 @R-ASC-04
  Scenario: Each page with a scene is shown while its fonts are held back
    Given a sample site with captions for all three scenes
    When I open each page with a scene, with its fonts held back
    Then the browser drew each page while its fonts were still missing
