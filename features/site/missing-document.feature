Feature: The address of a document that does not exist
  Published documents are served as plain text. A mistyped document address, or an old link to one,
  still shows the not-found page, never its source.

  @R-CNT-02
  Scenario: A missing document's address shows the not-found page
    When I open "/posts/no-such-post.md", a document that does not exist
    Then the response status is 404
    And the main content shows the not-found heading
