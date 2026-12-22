Feature: What may cross into a published site
  Three rules guard what a build lets out. A redacted organisation is missing from the entry's
  published document, field and name. An image may come only from YouTube's thumbnail host or a
  host the owner listed in site.yml, and the browser is told the same. A document is published or a
  draft, never both. Each scenario builds a copy of the sample site for production; everything in it
  is fictional, and no image is ever fetched.

  @R-CNT-08
  Scenario: A redacted entry's published document leaves its organisation out
    Given a copy of the sample site, which has a named and a redacted work entry
    When the site is built for production from that content folder
    Then the build succeeds
    And the redacted entry's document has no organisation field and does not contain its name
    And the named entry's document gives its organisation

  @R-NFR-06
  Scenario: An image from a host the owner did not list stops the build
    Given a copy of the sample site that lists one image host, and a post with an image from another
    When the site is built for production from that content folder
    Then the build fails
    And the error names that file
    And the error names the host that is not listed

  @R-NFR-06
  Scenario: Browsers may load images only from the site, YouTube's thumbnails and the listed hosts
    Given a copy of the sample site that lists one image host, and a post with an image from it
    When the site is built for production from that content folder
    Then the build succeeds
    And that post shows the image
    And the security policy allows images from the site itself, YouTube's thumbnails and that host only

  @R-PUB-05
  Scenario: A document that is both published and a draft stops the build
    Given a copy of the sample site with a post that is also in drafts/ under the same id
    When the site is built for production from that content folder
    Then the build fails
    And the error names the post and says it is both published and in drafts/
