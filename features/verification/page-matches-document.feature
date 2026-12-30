Feature: A post's page shows the text its hash covers

  @R-CRY-01
  Scenario: Every post's page shows the title its document holds
    Given the chain the site serves
    When I open every published post and download its document
    Then each page's heading is, character for character, the title in its document
