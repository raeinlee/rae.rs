Feature: The site's own links
  A crawler or a feed reader that follows the links the site publishes about itself reaches the
  site's own pages: robots.txt's sitemap, the sitemaps' pages, the feed's links and each page's
  canonical address. Against a deployed site (SITE_URL) the links are followed exactly as
  published, so each one must be on the address that site is served at. Against the local copy of
  the host, which stands in for the site's address, each one is followed by its path there.

  @R-CNT-05 @R-NFR-05
  Scenario: The deployed site's own links lead to its pages
    When I follow the links the site publishes about itself: robots.txt, the sitemaps, the feed and each page's canonical address
    Then each link answers, and each page it leads to names that same link as its canonical address
    And every link is at the address the site is served at
