Feature: The signer never signs a height twice
  The signer writes each authorization to its history before anyone else can see it. After a crash
  it hands over the same record again. Until a block is in the public ledger, the owner can void
  it: the record is erased and its hash is kept. The key is the public TEST key, and every folder is
  a temporary one.

  @R-PUB-03 @R-CRY-13
  Scenario: A crash before the record is handed over changes nothing
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    And the signer was stopped after the owner approved block 2, before its record was written
    When the owner opens the candidate in the signer again, an hour later
    Then the exchange folder holds the very record the history kept, with no new question asked

  @R-PUB-03
  Scenario: A pending block is voided, and its height is used again
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    And the owner authorized block 2
    When the owner voids block 2 in the signer
    Then the record is gone from the exchange folder and from the history, which keeps its hash
    And another block 2 can be authorized

  @R-PUB-03
  Scenario: A block in the ledger can't be voided
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    And the owner authorized block 2
    And block 2 was accepted, and the signer saw the candidate that follows it
    When the owner voids block 2 in the signer
    Then the signer refuses, and its history is unchanged
