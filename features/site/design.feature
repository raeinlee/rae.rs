Feature: Design system
  Every page uses the site's own two typefaces, follows the visitor's light or dark setting,
  shows a keyboard user where they are, and shows its main content in every browser engine the
  site supports. Each scenario runs in Chromium, Firefox and WebKit.

  @R-NFR-03
  Scenario: Fonts come only from the site itself, as WOFF2, from at most 2 families
    When I open every page of the site, and an address it does not serve, and note its fonts
    Then the pages loaded at least one font
    And every font the pages loaded came from the site itself
    And every font the pages loaded is a WOFF2 file
    And every font file the pages declare is a WOFF2 file from the site itself
    And the font files the pages declare belong to at most 2 families

  @R-NFR-10
  Scenario Outline: The page colors follow the visitor's <scheme> color scheme
    Given my device prefers a <scheme> color scheme
    When I open every page of the site, and an address it does not serve, and note its colors
    Then every page has the <scheme> theme's background and text colors
    And on every page the text contrasts with the background by at least 4.5 to 1

    Examples:
      | scheme |
      | light  |
      | dark   |

  @R-NFR-04
  Scenario: A keyboard user can reach every link and always sees where focus is
    When I press Tab through every page of the site, and an address it does not serve
    Then focus reaches every link and control on each page, in page order
    And every element that has focus shows a focus outline
    And every focus outline contrasts with the background by at least 3 to 1

  @R-NFR-09
  Scenario: Every page shows its main content in this browser engine
    When I open every page of the site, and an address it does not serve, and note what it shows
    Then every page shows its main content with a heading that is not empty
