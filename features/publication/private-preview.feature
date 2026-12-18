Feature: Private preview of drafts
  Before publishing, the owner previews the publishable tree together with drafts/ on their own
  machine. The preview is built with network access denied, then served only on 127.0.0.1, under
  a long, random base path that a file beside the content folder holds. That path never appears
  on a command line or in anything the preview prints. Every other path, and every request that
  names another host, answers 404 with nothing in it, so the answer never says whether a page
  exists. Each draft is marked with the words site.yml gives for that, and its document is the
  one publishing it would produce. The scenarios use a fictional store in a temporary folder: the
  sample site with one fictional draft post. Expected titles come from that post's file, and copy
  from site.yml.

  @R-PUB-04
  Scenario: A draft renders, marked, under the base path only
    Given a fictional store holding the sample site and a draft post in drafts/
    When the owner starts the private preview of that store
    And I open the draft post's address under the base path
    Then it answers with status 200 and shows the draft's title
    And the page shows the draft marker from the site copy
    And everything the page loads, its styles and fonts included, answers from under the base path
    And every link on the page to another page of the site leads under the base path to a page that answers
    When I open the draft post's address without the base path
    Then it answers with status 404 and an empty page

  @R-PUB-04
  Scenario: Another path or host answers 404 without saying whether a page exists
    Given a fictional store holding the sample site and a draft post in drafts/
    When the owner starts the private preview of that store
    And I ask for the home page, a published post, the draft and an address no page has, each without the base path, under a base path one character off, and under the base path for another host name
    Then every answer is the same: status 404 and an empty body
    And nothing the preview printed shows the base path

  @R-PUB-04
  Scenario: A draft's document equals the one production would publish
    Given a fictional store holding the sample site and a draft post in drafts/
    When the owner starts the private preview of that store
    And the draft is moved into the publishable tree and the site is built for production
    Then the draft's document in the private preview equals the one the production build made

  @R-PUB-04
  Scenario: A private build that could reach the network refuses to run
    Given a fictional store holding the sample site and a draft post in drafts/
    When the site is built in private mode by a process allowed to use the network
    Then the build fails
    And the error says a private build runs only with network access denied
