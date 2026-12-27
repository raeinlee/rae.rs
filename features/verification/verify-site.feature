Feature: A visitor can check the whole website, or a block they kept
  The website check fetches every document the manifest lists and compares it with the newest block. A
  checkpoint is a block's height and hash a visitor kept from an earlier visit: the chain must still
  hold it.

  @R-CRY-12 @R-CRY-17
  Scenario: The whole website is accepted, and every document is shown
    When I check the whole website on the verification page
    Then the page says the website is accepted
    And it shows every document the manifest lists, with its hash

  @R-CRY-12 @R-CRY-17
  Scenario: A website that serves one changed document is rejected, and the document is named
    Given the site serves a post's published document with one byte changed
    When I check the whole website on the verification page
    Then the page says it is rejected, and names the document that changed

  @R-CRY-12
  Scenario: A block the visitor kept is accepted while the chain holds it
    Given I kept the newest block's height and hash
    When I check it on the verification page
    Then the page says the kept block is accepted

  @R-CRY-12
  Scenario: A block the chain no longer holds is rejected
    Given I kept a block that the chain does not hold
    When I check it on the verification page
    Then the page says it is rejected, because the chain does not hold the block
