Feature: A redacted name stops the build wherever it is written
  A redacted organisation's name must not appear anywhere in the built site (R-CNT-08). The build
  looks for it in every other document too, in any letter case, and stops when it finds it. The
  error names the file but never the name, because build logs are read in CI. The scenario builds
  a copy of the sample site with a redacted work entry and a post added. Names match as they do
  for the entry's own fields (ADR-0065).

  @R-CNT-08
  Scenario: A redacted name in any other document stops the build
    Given a copy of the sample site with a redacted work entry
    And a post whose body names that entry's organisation, in another letter case
    When the site is built from that content folder
    Then the build fails, naming the post's file but not the organisation
    And no file in dist/ contains the organisation's name
