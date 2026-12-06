Feature: Drafts stay unpublished
  A post marked draft: true is not published. It has no page of its own, and no list, feed,
  sitemap, metadata or JSON-LD names it, so a visitor, a feed reader or a crawler can't find it.
  A post that doesn't say whether it is a draft is published. The mock draft post's title,
  summary and address are made up to be found nowhere else. Expected titles, summaries and
  addresses come from the post files the build reads, and copy from site.yml.

  @R-CNT-04
  Scenario: A draft's address answers with the not-found page
    When I open the address of every draft post
    Then each answers with status 404 and shows the not-found heading

  @R-CNT-04
  Scenario: No file in the built site names a draft
    When I read every file in the built site
    Then the files read include every page, the feed and the sitemap
    And no file contains a draft's title, summary or address, in any letter case, plain or escaped

  @R-CNT-04 @R-CNT-02
  Scenario: A draft takes no place in the latest posts or the posts list
    When I open the home page
    Then the latest posts are the first posts of the posts list, in the same order, at most 5
    When I open the posts list
    Then the list holds every published post, each linked to its own page
    And the posts are listed newest first
    And neither the home page nor the posts list links a draft

  @R-CNT-04 @R-CNT-11
  Scenario: A site whose only posts are drafts says it has no posts yet
    Given a copy of the sample site whose only post is a draft
    When the site is built for production from that content folder
    Then the build succeeds
    And the home page and the posts list show the "no posts yet" line from the site copy
    And no page of that build links the posts list or the draft

  @R-CNT-04 @R-CNT-01
  Scenario: A post that doesn't say whether it is a draft is published
    Given a copy of the sample site with a post that has no draft field
    When the site is built from that content folder
    Then the build succeeds
    And that post has its own page, and the posts list, the home page and the feed link it
