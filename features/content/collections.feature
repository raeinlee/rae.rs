Feature: Content collections
  Posts, work entries and log entries are checked against their schema when the site is built.
  A file that breaks the schema stops the build, and the error names the file and the field, so
  the owner knows exactly what to fix.

  @R-CNT-01
  Scenario: A post summary longer than 160 characters fails the build
    Given a content folder with a post whose summary is 161 characters long
    When the site is built from that content folder
    Then the build fails
    And the error names the post's file and the field "summary"

  @R-CNT-01
  Scenario: A redacted work entry without a descriptor fails the build
    Given a content folder with a work entry whose organisation is redacted and has no descriptor
    When the site is built from that content folder
    Then the build fails
    And the error names the work entry's file and the field "orgDescriptor"

  @R-CNT-01
  Scenario: The mock content builds
    When the site is built from its own content
    Then the build succeeds
    And every mock post, work entry and log entry is in the built content
