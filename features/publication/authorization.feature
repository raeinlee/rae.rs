Feature: The owner authorizes each block in the signer
  The signer runs in an account of its own, which holds the key. It copies the candidate that
  publishing prepared and trusts nothing in it. It works out the rest itself, shows what would be
  signed and every difference from the last accepted state, and waits for the owner to type the
  block's height. The documents are fictional, the key is the public TEST key, and every folder is
  a temporary one.

  @R-PUB-02
  Scenario: The signer shows every change, hidden characters included
    Given a signer whose last accepted block is 1
    And a candidate that edits one post, hiding a character that reverses text in it, and adds another post
    When the owner opens the candidate in the signer
    Then the signer shows block 2 with both posts named as changed and added
    And the edited line shows the hidden character as <U+202E>
    And the candidate's own text reaches the screen with no hidden character left

  @R-PUB-02 @R-CRY-19
  Scenario: The signer warns when the code changes
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    When the owner opens the candidate in the signer
    Then the signer warns that the code changes, naming the old version and the new one

  @R-PUB-02
  Scenario: A candidate holding a draft is refused
    Given a signer whose last accepted block is 1
    And a candidate that also holds a file under drafts/
    When the owner opens the candidate in the signer
    Then the signer refuses it, naming that place, and asks for no approval

  @R-PUB-02 @R-CRY-13
  Scenario: Typing the height signs the block
    Given a signer whose last accepted block is 1
    And a candidate that edits one post, hiding a character that reverses text in it, and adds another post
    When the owner opens the candidate in the signer and types 2
    Then the exchange folder holds a record that verifies as block 2 of the chain
    And it commits to the candidate's documents and code

  @R-PUB-02
  Scenario: Typing anything else signs nothing
    Given a signer whose last accepted block is 1
    And a candidate with the same documents, built by another version of the code
    When the owner opens the candidate in the signer and types yes
    Then the signer says that nothing was signed, and no record is written
