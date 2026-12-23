Feature: The two other ASCII scenes

  @R-ASC-01 @R-ASC-02 @R-ASC-10 @R-CRY-16
  Scenario: The field walk reaches infinity after every finite point
    When the field draws all 54 steps on an uncompressed grid
    Then the first 53 highlights visit different points on the curve
    And the last highlights infinity with the previous two points still visible

  @R-ASC-01 @R-ASC-02
  Scenario: Rotation brings a different coast into view
    When the globe faces Africa and then South America
    Then both views have shaded land and alternating ocean dots
    And returning to the first rotation restores the same coastline
