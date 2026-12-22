Feature: The protocol core
  What a reader will be able to check once the site publishes its chain: the documents, their
  hashes, the proof of work, the genesis block and the links between blocks. No page shows these
  yet, so the scenarios use the mock posts and TEST chains, signed with the public TEST key.
  Hashes are recomputed with Node's own SHA-256, not with the site's code.

  @R-CRY-01
  Scenario: A published document comes from the owner's source, not from the page
    Given the mock posts
    When each post's document is produced twice
    Then both times give the same bytes
    And each document holds the post's Markdown as it was written

  @R-CRY-02
  Scenario: A document's content hash is the SHA-256 of its bytes
    Given a TEST chain and the documents it commits to
    Then the hash listed for each document is the SHA-256 of its bytes, in lowercase hex
    And the website those documents make is valid
    When one byte of any document changes
    Then the website is refused, naming that document

  @R-CRY-04
  Scenario: Every block carries its proof of work, at the first nonce that gives it
    Given a TEST chain and the documents it commits to
    Then every block's hash starts with 16 zero bits
    And no lower nonce would have given any of those blocks such a hash
    And each block's signature is over its mined hash

  @R-CRY-05
  Scenario: Genesis gives the chain its identity and commits to no content
    Given a TEST chain that holds only its genesis block
    Then the chain is valid, and its identity is the genesis hash and public key
    And the genesis block holds a message and a public key, but no content and no software version
    And no website can be deployed from it, because it commits no content
    And the block after it is the first that commits to content

  @R-CRY-06
  Scenario: An unchanged chain is valid under its pinned identity
    Given a TEST chain of three blocks
    Then the chain is valid under its pinned identity

  @R-CRY-06
  Scenario Outline: A chain that breaks a rule is refused, naming the check and the block
    Given a TEST chain of three blocks
    When <change>
    Then the chain is refused at the "<check>" check of block <block>

    Examples:
      | change                                              | check     | block |
      | block 1's record gains a space                      | format    | 1     |
      | block 1 is left out                                 | height    | 1     |
      | block 1 has a nonce that gives no proof of work     | work      | 1     |
      | block 1 carries the signature of block 2            | signature | 1     |
      | genesis names a key that did not sign it            | signature | 0     |
      | block 2 follows a different block 1                 | prev      | 2     |
      | block 2 is dated before block 1                     | time      | 2     |
      | the chain starts from another genesis than the pin  | pin       | 0     |
