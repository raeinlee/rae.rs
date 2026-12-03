Feature: About page
  The about page introduces the owner in his own words and lists his log: talks, releases,
  publications, awards, open-source work and milestones, newest first. Every word on it comes
  from the site copy or from the log itself.

  @R-CNT-02
  Scenario: The about page shows the bio
    When I open the about page
    Then the main heading is the about page's heading from the site copy
    And the main content shows the bio from the site copy

  @R-CNT-02
  Scenario: The about page lists every log entry, newest first
    When I open the about page
    Then the log lists every log entry of the site, newest first
    And each log entry shows its date, its kind as worded in the site copy, its title and its note
    And each log entry with an address links its title to that address
