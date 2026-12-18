Feature: Linked images
  Posts and work entries show images hosted elsewhere, linked with plain Markdown. The layout
  sets each image's size: it sits in a box of a fixed shape, drawn before the image arrives, so a
  late image never moves the page. Tests use only the same-origin placeholder that mock content
  may link, and never reach another host.

  @R-NFR-01
  Scenario: An image's box keeps its size when the image loads
    Given a site built from mock content with a post that shows linked images
    When a visitor opens that post while its images are still on their way
    And the images arrive
    Then each image's box has the size and place it had before the images arrived
    And nothing else on the page moved
