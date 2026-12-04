Feature: The Stop hook
  An agent cannot end its turn after it changed a file the owner has locked on master. Lint,
  types and tests are checked on every commit instead (pre-commit-hook.feature).
  Each scenario runs the hook in a temporary copy of the repository, never in the real one.

  @harness
  Scenario: A turn cannot end after a locked file was changed on the branch
    Given a temporary copy of the repository, on a branch off master
    And a change on the branch to a file the owner has locked on master
    When the agent tries to end its turn
    Then the turn does not end
    And the hook names the locked file

  @harness
  Scenario: A turn ends when the branch changed no locked file
    Given a temporary copy of the repository, on a branch off master
    And a new source file with no problems
    When the agent tries to end its turn
    Then the turn ends
