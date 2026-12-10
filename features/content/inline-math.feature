Feature: Inline maths that reads like two prices stops the build
  Math is on in every Markdown file: $…$ is maths, and a literal dollar sign is written \$. Inline
  maths followed directly by a digit is almost always two prices read as one formula, as in
  "$5 and then $10", so the build stops instead of publishing it, and names the file and the line
  to fix (R-CNT-07). Each scenario builds a copy of the sample site with one post added.

  @R-CNT-07
  Scenario: Inline maths followed directly by a digit stops the build
    Given a copy of the sample site with a post whose body says "It costs $5 and then $10"
    When the site is built from that content folder
    Then the build fails
    And the error names the post's file and the line of that text
