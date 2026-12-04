Feature: The pre-commit hook
  No commit, by an agent or the owner, can contain a type error or a lint warning. Before every
  commit the hook applies the safe fixes, then checks lint, types and the fast tests, and stops
  at the first failure. Files the safe fixes rewrote go into the commit as fixed.
  Each scenario runs the hook in a temporary copy of the repository, never in the real one.

  @harness
  Scenario: A commit with a type error is rejected
    Given a temporary copy of the repository, on a branch off master
    And the pre-commit hook is installed
    And a new source file with a type error
    When the agent commits the new file
    Then the commit is rejected
    And the hook says the type check failed

  @harness
  Scenario: A commit with a lint warning is rejected
    Given a temporary copy of the repository, on a branch off master
    And the pre-commit hook is installed
    And a new source file with a lint warning that the safe fixes cannot remove
    When the agent commits the new file
    Then the commit is rejected
    And the hook says the lint check failed

  @harness
  Scenario: A formatting problem is fixed and the fix is committed
    Given a temporary copy of the repository, on a branch off master
    And the pre-commit hook is installed
    And a new source file with a formatting problem that the safe fixes remove
    When the agent commits the new file
    Then the commit is made
    And the committed file is the fixed one
