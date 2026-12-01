Feature: The Stop hook
  An agent cannot end its turn while the code has a type error or a lint warning, or after it
  changed a file the owner has locked on master. A tree that already passed ends the turn at once.
  Each scenario runs the hook in a temporary copy of the repository, never in the real one.

  @harness
  Scenario: A turn cannot end while there is a type error
    Given a temporary copy of the repository, on a branch off master
    And a new source file with a type error
    When the agent tries to end its turn
    Then the turn does not end
    And the hook says the type check failed

  @harness
  Scenario: A turn cannot end while there is a lint warning
    Given a temporary copy of the repository, on a branch off master
    And a new source file with a lint warning that the safe fixes cannot remove
    When the agent tries to end its turn
    Then the turn does not end
    And the hook says the lint check failed

  @harness
  Scenario: A turn cannot end after a locked file was changed on the branch
    Given a temporary copy of the repository, on a branch off master
    And a change on the branch to a file the owner has locked on master
    When the agent tries to end its turn
    Then the turn does not end
    And the hook names the locked file

  @harness
  Scenario: A tree that already passed ends the turn without re-running the checks
    Given a temporary copy of the repository, on a branch off master
    And a new source file with no problems
    And the hook has already let a turn end on this tree
    When the agent tries to end its turn again, with every check made to fail
    Then the turn ends
