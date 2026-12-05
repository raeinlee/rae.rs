Feature: Redacted organisations stay redacted
  A work entry names its organisation only when it says orgVisibility "named". Otherwise, and also
  when it says nothing (D-10), the organisation is redacted: visitors, feed readers and crawlers see
  only its descriptor, and its name is in no file of the built site, in any letter case or in any
  encoding a reader could undo. A redacted name written into the entry's own fields or its file
  name stops the build, and the error names the file and the field but never the name. The mock
  work entries' redacted names are a CJK name with an emoji and a right-to-left name. A name
  matches wherever its letters appear in order after both are normalized (ADR-0065).

  @R-CNT-08
  Scenario: Pages show a named organisation and only the descriptor of a redacted one
    When I open the work list, the home page and the page of every work entry
    Then each named entry shows its organisation where it is listed and on its own page
    And each redacted entry shows its descriptor there instead
    And no page among them contains a redacted organisation's name

  @R-CNT-08
  Scenario: The mock redacted names cover the hard cases
    When I read the mock work entries
    Then their redacted organisations include a CJK name, a right-to-left name and a name with an emoji

  @R-CNT-08
  Scenario: No file in the built site contains a redacted name, in any form
    When I read every file in the built site
    Then the files read include every page, the feed and the sitemap
    And no file contains a redacted organisation's name in any letter case
    And no file contains it written with HTML character references, percent-encoding or JSON escapes

  @R-CNT-08
  Scenario: No page carries a redacted name in its text, attributes, head or JSON-LD
    When I open every page of the site and read it as a browser does
    Then no page's text, attribute values, head tags or JSON-LD contain a redacted organisation's name

  @R-CNT-08
  Scenario: A redacted entry's address does not contain its name
    When I open the work list
    Then no redacted entry's address contains its organisation's name

  @R-CNT-08
  Scenario: An entry that doesn't say whether its organisation is named is redacted
    Given a copy of the sample site with a featured work entry that has no orgVisibility
    When the site is built from that content folder
    Then the build succeeds
    And the work list, the home page and the entry's own page show its descriptor
    And no file in that build contains its organisation's name

  @R-CNT-08
  Scenario: A redacted name in the entry's own fields stops the build
    Given a content folder with a redacted work entry whose organisation's name appears in its title, role, descriptor, stack, outcomes, a link and its body
    When the site is built from that content folder
    Then the build fails
    And the error names the work entry's file and the fields "title", "role", "orgDescriptor", "stack", "outcomes", "links" and "body"
    And the error does not contain the organisation's name

  @R-CNT-08
  Scenario: A redacted name in the entry's file name stops the build
    Given a content folder with a redacted work entry whose file name contains its organisation's name
    When the site is built from that content folder
    Then the build fails
    And the error names the work entry's file and the field "address"
