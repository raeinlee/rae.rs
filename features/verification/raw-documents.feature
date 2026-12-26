@R-CRY-09 @R-CNT-02
Feature: Anyone can download a published document's exact bytes

  Scenario: The downloaded bytes hash to the document's entry in the manifest
    Given the manifest the site serves
    When I download every document it lists
    Then the SHA-256 of each download is the hash the manifest lists for it
    And the Markdown documents arrive as plain UTF-8 text
