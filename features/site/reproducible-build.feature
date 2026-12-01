Feature: Reproducible build
  Building the same commit twice, from scratch and in different folders, gives the same site
  byte for byte. So the site Cloudflare builds is the one the gates checked.

  @R-NFR-08
  Scenario: Two clean builds of the same commit are byte-identical
    Given two clean copies of the current commit, in different folders
    When each copy is built from scratch
    Then both builds hold the same files
    And every file is byte-identical in both builds, apart from differences the owner allowed
