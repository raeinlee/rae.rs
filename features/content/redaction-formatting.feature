Feature: Formatting does not hide a redacted name
  A reader sees the same name whether or not one of its words is bold, a link or code. So the build
  looks for a redacted organisation's name (R-CNT-08) in the text a page shows, as well as in the
  text as it is written, and stops when it finds it. The error names the file but never the name.
  The scenario builds a copy of the sample site with a redacted work entry and a post added.

  @R-CNT-08
  Scenario: A redacted name with one word in bold stops the build
    Given a copy of the sample site with a redacted work entry
    And a post whose body names that entry's organisation with one word in bold
    When the site is built from that content folder
    Then the build fails, naming the post's file but not the organisation
    And no file in dist/ contains the organisation's name
