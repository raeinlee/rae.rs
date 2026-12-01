Feature: The Stop hook catches renamed and moved locked files
  Renaming or moving a file the owner has locked on master changes it as surely as editing or
  deleting it, so an agent cannot end its turn after doing so, whether the rename is committed or
  only staged. Each scenario runs the hook in a temporary copy of the repository, never in the
  real one.

  @harness
  Scenario Outline: A turn cannot end after a locked file was renamed or moved on the branch
    Given a temporary copy of the repository, on a branch off master
    And the branch renames the locked file "<locked>" to "<renamed>", <state>
    When the agent tries to end its turn
    Then the turn does not end
    And the hook names the locked file "<locked>"

    Examples:
      | locked                        | renamed                               | state                   |
      | CLAUDE.md                     | docs/CLAUDE-moved.md                  | committed               |
      | CLAUDE.md                     | docs/CLAUDE-moved.md                  | staged but not committed |
      | features/site/baseline.feature | features/site/baseline-renamed.feature | committed               |
      | features/site/baseline.feature | baseline.feature                      | committed               |
