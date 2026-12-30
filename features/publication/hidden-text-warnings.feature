Feature: The private preview warns about text a page doesn't show
  Some text in a post is published in its document but never appears on its page: a footnote nothing
  refers to, words after a code block's language, and the address of a link with no text. The
  private preview names each file and line, so the owner can decide. It never refuses them. The
  store is fictional.

  @R-PUB-04
  Scenario: Hidden text is named, and the preview still starts
    Given a fictional store holding the sample site and a draft post in drafts/
    And that draft ends with a footnote nothing refers to, words after a code block's language and a link with no text
    When the owner starts the private preview of that store
    Then the preview printed a warning for each, naming the draft's file and line
    And no warning repeats the hidden text
