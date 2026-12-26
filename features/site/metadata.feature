Feature: Page metadata and structured data
  Every page tells search engines and link previews what it is: a title and a description that no
  other page shares, a canonical address at the site's one address, and Open Graph and Twitter
  card tags that repeat them. Post pages describe themselves as a BlogPosting, and the home and
  about pages describe the owner as a Person, in JSON-LD. "Every page" is every page in the built
  site, the not-found page included; with mock content that takes in the long, CJK, right-to-left
  and emoji titles and the redacted work entries. Expected words come from site.yml and the
  content, never from the page's own code. The not-found page names no canonical address: it has
  no address of its own for a search engine to keep (ADR-0063).

  @R-CNT-05
  Scenario: Every page but the not-found page names its own canonical address
    When I open every page of the site and read its metadata
    Then every page but the not-found page names its own address at the site's address as canonical
    And the not-found page names no canonical address

  @R-CNT-05 @R-NFR-05
  Scenario: No two pages share a title or a description
    When I open every page of the site and read its metadata
    Then every page has a title and a description
    And no two pages share a title
    And no two pages share a description

  @R-CNT-05
  Scenario: Titles and descriptions come from the content and the site copy
    When I open every page of the site and read its metadata
    Then each post's page is titled by the post's title and described by its summary
    And each work entry's page is titled by the entry's title and described by its role and its organisation or descriptor
    And the home, posts list, work list, about and not-found pages take their titles and descriptions from site.yml
    And a title longer than 70 characters is shortened in the browser's title and kept whole in the card titles

  @R-CNT-05
  Scenario: Open Graph and Twitter cards repeat each page's title, description and address
    When I open every page of the site and read its metadata
    Then each page's Open Graph and Twitter tags carry its whole title and its description
    And each page's Open Graph address is its canonical address, and its site name comes from site.yml
    And each post's page is an Open Graph article published on the post's date, and every other page is a website
    And each post's page asks for a large image Twitter card, and every other page for a summary one

  @R-CNT-05 @R-NFR-05
  Scenario: Post pages describe themselves as a BlogPosting
    When I open every page of the site and read its metadata
    Then each post's page carries exactly one block of JSON-LD, and it parses as JSON
    And it is a schema.org BlogPosting with the post's title, summary, date, language, tags and canonical address
    And its author is the Person the home page describes

  @R-CNT-05 @R-NFR-05
  Scenario: The home and about pages describe the owner as a Person
    When I open every page of the site and read its metadata
    Then the home and about pages each carry exactly one block of JSON-LD, and it parses as JSON
    And it is a schema.org Person named from site.yml, at the site's address
    And no other page but a post's page carries JSON-LD

  @R-CNT-05 @R-CNT-08
  Scenario: No page's metadata names a redacted organisation
    When I open every page of the site and read its metadata
    Then no page's title, description, card tags or JSON-LD contain the name of a redacted organisation
    And each redacted work entry's page is described by its descriptor
