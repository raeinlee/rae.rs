Feature: Images for link previews
  A post shared in a chat or on social media shows an image with its title. The image is made
  when the site is built, from the title alone: it names no block, so publishing a later block
  never changes it. The mock posts include very long, Chinese, Japanese and right-to-left titles.

  @R-CNT-06
  Scenario: Each post has a 1200×630 image that shows its title
    When a link preview reads every post's page and fetches the image it names
    Then each post has an image of its own, 1200 pixels wide and 630 high
    And each image carries its post's title, whole, and no other text
