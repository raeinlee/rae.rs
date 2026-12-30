Feature: Publishing starts from what changed
  The owner publishes the whole publishable tree as one new state. Publishing first compares that
  tree, and the adopted code version, with the ledger's newest block. Each scenario runs the real
  command on a fictional store and a local ledger signed with the public TEST key, all in a
  temporary folder.

  @R-PUB-01
  Scenario: Nothing changed, nothing is published
    Given a fictional store whose content and code equal the ledger's newest block
    When the owner publishes
    Then the command succeeds and says there is nothing to publish
    And no block is prepared and the ledger is unchanged

  @R-PUB-01 @R-PUB-05
  Scenario: An edit prepares the next block, and drafts are never opened
    Given a fictional store whose content and code equal the ledger's newest block
    And a post was added, and drafts/ holds a post nobody can read
    When the owner publishes
    Then the next block is prepared with the added post and without the draft
    And the ledger is unchanged
