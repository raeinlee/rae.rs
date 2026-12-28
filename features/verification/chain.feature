Feature: The chain page and the key page

  @R-CRY-10 @R-CRY-04 @R-CNT-02
  Scenario: Every block on the chain page shows a fingerprint of its hash
    Given the chain the site serves
    When I open the chain page
    Then it lists every block, newest first, each with its hash, time and code version
    And each block shows a 16 by 16 drawing of its hash's bits, labelled with its height and hash
    And each fingerprint's first row is empty because the block was mined at 16 bits

  @R-CRY-10
  Scenario: The same block always draws the same fingerprint
    Given a block hash
    When the fingerprint is rendered twice
    Then both SVGs are byte-identical

  @R-CRY-05 @R-CNT-02
  Scenario: Genesis is shown as the chain's identity, and its key has a page
    Given the chain the site serves
    When I open the chain page
    Then its last block is genesis, shown as the chain's identity with its message and no code version
    When I follow genesis's key
    Then the key page shows the key genesis names, and the SHA-256 of its bytes

  @R-CRY-03
  Scenario Outline: A TEST chain says so before anything else can be read from it
    Given a screen 375 pixels wide
    When I open "<page>" on the TEST chain
    Then the TEST-chain label is on screen without scrolling, above every hash and key

    Examples:
      | page    |
      | /chain/ |
      | /key/   |
