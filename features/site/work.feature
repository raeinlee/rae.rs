Feature: Work
  The work list shows every work entry, featured entries first and then the newest period first.
  Each entry has a page of its own with its role, its organisation (or only its descriptor, when
  the organisation is redacted), its period, its stack, its outcomes and its links.

  @R-CNT-02
  Scenario: The work list shows featured entries first, then the newest period first
    When I open the work list
    Then it links once to the page of every work entry, named by the entry's title
    And the entries come featured first, then the newest period first

  @R-CNT-02
  Scenario: A work entry's page shows the entry's fields
    When I open the page of every work entry
    Then each page's main heading is the entry's title
    And each page shows the entry's role, organisation or descriptor, period and stack, labelled from site.yml
    And each page lists the entry's outcomes and links under headings from site.yml, when it has any
