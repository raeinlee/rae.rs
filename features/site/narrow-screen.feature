Feature: Narrow screens
  On a screen 320 pixels wide, nothing makes the page scroll sideways, not even a very long word
  or web address with nowhere to break.

  @R-NFR-04
  Scenario: A very long unbroken word or web address does not make any page scroll sideways
    Given a screen 320 pixels wide
    When a very long unbroken word and a very long web address appear in each page's headings and paragraphs
    Then no page is wider than the screen
