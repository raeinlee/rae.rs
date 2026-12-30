Feature: Publishing rehearses the next block
  Before anything is signed, the prepared documents are built into the whole site, on the ledger's
  records plus a placeholder for the next block. The placeholder can't pass for a real block. The
  scenario runs the real command on a fictional store and a local ledger signed with the public
  TEST key, all in a temporary folder.

  @R-PUB-01
  Scenario: An edit is rehearsed on the ledger, which stays as it was
    Given a fictional store whose content and code equal the ledger's newest block
    And a post was added, and drafts/ holds a post nobody can read
    When the owner publishes
    Then the site was rehearsed on the ledger with a placeholder for that block
    And the ledger is unchanged
