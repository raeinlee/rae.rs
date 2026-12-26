@R-CRY-17 @R-CRY-03
Feature: The manifest ties the documents to the chain

  Scenario: The documents rebuild the root the chain's tip commits to
    Given the manifest the site serves
    And the chain the site serves
    When I download every document it lists
    Then the leaves computed from the downloads rebuild the tip's root
    And the TypeScript verifier accepts the chain and the whole website
