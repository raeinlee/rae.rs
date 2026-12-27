Feature: A visitor can check a published document on the verification page
  The page hashes the document in the browser and checks it against the chain the site serves. It
  says plainly whether the document was accepted, rejected or could not be checked, and shows the
  input and output of each step.

  @R-CRY-12
  Scenario: A published document is accepted, and every step is shown
    Given I downloaded a post's published document
    When I drop it on the verification page
    Then the page says the document is accepted
    And it shows the document's hash, the newest block's hash and the root the proof leads to
    And every request the page sent went to the site itself

  @R-CRY-12
  Scenario: A published document is accepted when its text is pasted
    Given I downloaded a post's published document
    When I paste its text on the verification page
    Then the page says the document is accepted

  @R-CRY-12
  Scenario: A document with one byte changed is rejected
    Given I downloaded a post's published document
    And one byte of it changed
    When I drop it on the verification page
    Then the page says it is rejected, because the newest block commits to other bytes
    And no step after the one that failed is shown

  @R-CRY-12
  Scenario: A block changed and mined again is rejected
    Given I downloaded a post's published document
    And the site serves a newest block that was changed and mined again under its old signature
    When I drop it on the verification page
    Then the page says it is rejected, because a block's signature is not the chain's

  @R-CRY-12
  Scenario: A forged block is rejected
    Given I downloaded a post's published document
    And the site serves a newest block that someone else mined and signed
    When I drop it on the verification page
    Then the page says it is rejected, because a block's signature is not the chain's

  @R-CRY-03 @R-CRY-12
  Scenario: On a TEST chain, the page says so before anything can be checked
    Given a screen 375 pixels wide
    When I open the verification page
    Then the TEST-chain label is on screen without scrolling, above every control

  @R-CRY-12
  Scenario: Without the chain there is no verdict
    Given I downloaded a post's published document
    And the site's chain can't be fetched
    When I drop it on the verification page
    Then the page says nothing was checked, because a file could not be read

  @R-CRY-12 @R-CNT-09
  Scenario: With JavaScript off, the page shows how to verify from the command line
    Given JavaScript is turned off
    When I open the verification page
    Then it shows the commands that check a document, its proof and the chain, with their instructions
    And it shows none of the controls that need JavaScript
