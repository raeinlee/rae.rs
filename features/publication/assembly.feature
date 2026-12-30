Feature: Only the rehearsed site can be published
  Once the owner has signed the next block, the site is built again with it. It must be the site
  that was rehearsed, apart from the block's own hash, fingerprint, time and record. The scenario
  runs the real command on a fictional store and a local ledger signed with the public TEST key,
  all in a temporary folder.

  @R-PUB-01 @R-PUB-03
  Scenario: A difference outside the block's own values stops the publication
    Given a fictional store whose content and code equal the ledger's newest block
    And the next block was rehearsed and signed
    But one word of one page is not what the build with the signed block makes
    When the owner assembles the publication
    Then the command stops and names that page, and no other file
    And the publication is not assembled
    And the ledger is unchanged
