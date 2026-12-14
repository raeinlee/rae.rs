Feature: Mock content
  Every build reads one content root, filled for its mode before the site is built. A preview
  build reads only the mock tree, src/content/_mock/, whatever content folder it is given, and
  says so in the footer. A production build reads only the content folder it is given; it never
  shows mock content: it stops instead, and says what is wrong.

  @R-CNT-10 @R-PUB-05
  Scenario: A preview build reads only the mock tree and shows the marker
    Given a copy of the sample site
    When the site is built for preview from that content folder
    Then the build succeeds
    And the built home page shows the mock home page heading and the mock-content marker
    And no built file contains the title of a post of the sample site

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
