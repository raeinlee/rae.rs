Feature: A still torus above the latest posts

  @R-CNT-02 @R-CNT-09 @R-ASC-01 @R-ASC-02 @R-ASC-03 @R-ASC-05 @R-ASC-06 @R-ASC-08
  Scenario: A reader can see the captioned torus and reach the first post without JavaScript
    Given a copy of the sample site with a home torus caption and description
    And JavaScript is turned off
    When the site is built for production from that content folder
    And I open that sample home page
    Then the page shows the same shaded torus as the first frame
    And the characters are hidden from assistive technology with a description and a visible caption
    And the frame reserves its shape and leaves the first article in reach on a phone

  @R-CNT-11 @R-ASC-08
  Scenario: An uncaptioned home page leaves out the scene
    Given a copy of the sample site
    When the site is built for production from that content folder
    And I open that sample home page
    Then the home page has no scene or caption
