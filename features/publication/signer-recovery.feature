Feature: A signer that lost its history refuses to sign
  Without its history, the signer can't know whether a block it signed is still waiting somewhere. It
  refuses to sign until the owner has read the public ledger's newest block on another device, and
  has either dealt with a surviving record or stated that there is none. The key is the public TEST key,
  and every folder is a temporary one.

  @R-PUB-03
  Scenario: No record survives, and the owner says so
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    And the signer's history is lost
    When the owner opens the candidate in the signer and types 2
    Then the signer refuses and names the recovery, and no record is written
    When the owner recovers the signer from the ledger's newest block and states that no record survives
    Then the statement is kept with the block it was made for
    And block 2 can be authorized

  @R-PUB-03
  Scenario: A surviving record is completed instead of signed again
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    And the owner authorized block 2
    And the signer's history is lost
    When the owner recovers the signer with the record of block 2 and completes it
    Then the exchange folder holds that same record, and it verifies as block 2

  @R-PUB-03
  Scenario: The owner must know the ledger's newest block
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    And the signer's history is lost
    When the owner recovers the signer with another block's hash
    Then the recovery stops, and the signer still has no history
