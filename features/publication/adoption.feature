Feature: Production's code changes only when the owner adopts a version
  The website is built with the version of the code that the owner adopted, from a clean copy of that
  version taken from the public repository. New versions never replace it by themselves. Each scenario
  uses a fictional store, a local stand-in for the public repository and made-up answers about its
  checks, all in a temporary folder. Nothing contacts GitHub.

  @R-PUB-06 @R-PUB-04
  Scenario: A version is used only after the owner has seen the private preview it makes
    Given a fictional store that uses an older version of the code than the public repository's newest
    And the store holds a draft post
    When the owner adopts the newest version
    Then the private preview made with that version showed the draft before anything changed
    And once the owner agreed, the store uses that version

  @R-PUB-06
  Scenario: A version whose checks are not green is refused
    Given a fictional store that uses an older version of the code than the public repository's newest
    But the checks of the newest version failed
    When the owner adopts the newest version
    Then the command stops and says that version is not eligible
    And the store still uses the older version

  @R-PUB-06
  Scenario: Publishing names a newer version and doesn't use it
    Given a fictional store that uses an older version of the code than the public repository's newest
    And the ledger's newest block holds that store's content and older version
    When the owner publishes with a newer version available
    Then the newer version is named
    And there is nothing to publish, because the store still uses the older version
