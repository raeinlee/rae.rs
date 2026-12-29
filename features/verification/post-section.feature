Feature: Every post can be checked by its reader

  @R-CNT-03 @R-CRY-11
  Scenario: A post ends with what a reader needs to check it
    Given the chain the site serves
    When I open a published post
    Then the post ends with a verification section, which shows its content hash
    And the section links the post's published document
    And the section gives the command that downloads the document and hashes it
    And the root and the inclusion proof stay closed until I open them
    And no block's hash is on the page
    When I follow the section's link to the block
    Then the chain page opens at the newest block

  @R-CRY-09 @R-CRY-02 @R-CRY-11
  Scenario: Every post's document matches its page, and its proof leads to the chain
    Given the chain the site serves
    When I open every published post and download its document
    Then the SHA-256 of each download is the content hash its page shows
    And each page's inclusion proof rebuilds the root its page shows
    And that root is the one the chain's newest block commits to

  @R-CRY-03 @R-CNT-03
  Scenario: The section says that a TEST chain is one
    When I open a published post
    Then the TEST-chain label is visible in the verification section, above every hash
