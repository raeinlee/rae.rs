Feature: Dates are days that exist
  A post's or a log entry's date is a day written YYYY-MM-DD. A day that doesn't exist in the
  calendar, such as 30 February, stops the build instead of being moved to another day, and the
  error names the file and the field (R-CNT-01). Each scenario builds a copy of the sample site
  with one file added.

  @R-CNT-01
  Scenario: A date that does not exist stops the build
    Given a copy of the sample site with a post dated "2026-02-30"
    When the site is built from that content folder
    Then the build fails
    And the error names the post's file and the field "date"
