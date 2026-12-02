Feature: Mock content
  Until the owner has written the site's copy and content, dev and preview builds fill each gap
  with mock content and say so in the footer. A production build never shows mock content: it
  stops instead, and says what is wrong.

  @R-CNT-10
  Scenario: A preview build without real content shows mock content and the marker
    Given the site has no real copy or content
    When I open the home page
    Then the main content shows the mock home page heading
    And the footer shows the mock-content marker

  @R-CNT-10
  Scenario: A production build without site.yml fails, naming it
    Given a copy of the sample site without its site.yml
    When the site is built for production from that content folder
    Then the build fails
    And the error names the content folder's site.yml

  @R-CNT-10
  Scenario: A production build with a mock post fails, naming it
    Given a copy of the sample site with a post marked as mock
    When the site is built for production from that content folder
    Then the build fails
    And the error names the post's file and the field "mock"

  @R-CNT-10
  Scenario: A production build of the sample site succeeds without the marker
    Given a copy of the sample site
    When the site is built for production from that content folder
    Then the build succeeds
    And the built home page shows the sample site's heading
    And no built page shows a mock-content marker
