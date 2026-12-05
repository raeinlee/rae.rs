Feature: Feed, sitemap and robots.txt
  The site offers an RSS feed of its posts with their full content, a sitemap of its pages, and a
  robots.txt that names the sitemap. Every address in them is a full address on the site's own
  address. Expected posts come from the post files and the posts list, expected pages from the
  built site, and the feed's name and description from site.yml.

  @R-CNT-05 @R-CNT-02
  Scenario: The feed holds every published post with its full content
    When I read the feed
    Then the feed is RSS, named and described from the site copy, linking the site's address
    And it holds one item for every published post, in the order of the posts list
    And each item links the post's page at the site's address and carries its title and date
    And each item carries the whole body the post's page shows

  @R-CNT-05
  Scenario: Every page names the feed
    When I open every page of the site and note the feeds it names
    Then each page names the feed for feed readers

  @R-CNT-05 @R-NFR-05 @R-CNT-02
  Scenario: The sitemap lists every page and parses
    When I read the sitemap
    Then it parses as a sitemap index whose sitemaps each parse
    And together they list every page of the site but the not-found page, each once, at the site's address

  @R-NFR-05 @R-CNT-02
  Scenario: robots.txt lets crawlers in and names the sitemap
    When I read robots.txt
    Then it lets every crawler read every page
    And it names the sitemap at the site's address, which answers with the sitemap
