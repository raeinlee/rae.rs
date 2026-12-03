Feature: Posts
  /posts/ lists every published post, newest first, and each post has a page of its own with its
  title, date, tags and body. Maths and code in a post are drawn when the site is built, so a post
  page needs no script to show them. Expected titles, dates and tags come from the post files.

  @R-CNT-02
  Scenario: The posts list shows every published post, newest first
    When I open the posts list
    Then the list holds every published post, each linked to its own page
    And each post in the list shows its title and its date
    And the posts are listed newest first

  @R-CNT-02
  Scenario: A post page shows the post's title, date, tags and body
    When I open the page of every published post
    Then each page's main heading is the post's title
    And each page shows the post's date and every one of its tags
    And each page shows the post's body

  @R-CNT-07
  Scenario: Maths and code in a post render without a script
    Given a copy of the sample site with a post that holds maths and code
    And JavaScript is turned off
    When the site is built from that content folder
    And I open that post's page in the build
    Then its inline and display maths show as MathML
    And its code shows in more than one colour
    And the page holds no script
