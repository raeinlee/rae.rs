Feature: The engineering preview stays out of search results
  Until launch, and on every pull request after it, the engineering site shows mock content. It
  tells crawlers not to index any of it, so nobody finds it in place of the real site. The real
  site is built for production and says no such thing.

  @R-CNT-10 @R-NFR-05
  Scenario: A preview tells crawlers not to index it
    When I request every address the site serves, and one it does not
    Then every response tells crawlers not to index it

  @R-CNT-10 @R-NFR-05
  Scenario: A production build of the sample site can be indexed
    Given a copy of the sample site
    When the site is built for production from that content folder
    Then the build succeeds
    And no address of the built site tells crawlers not to index it
