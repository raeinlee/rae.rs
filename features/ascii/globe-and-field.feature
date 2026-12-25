Feature: The globe on the about page, and the walk on the not-found page
  The globe turns slowly by itself, and a visitor turns it like the torus on the home page, with
  north always up. On the not-found page, the marked point steps through every point k·G of the
  curve until it reaches the point at infinity. A tap, a click, Space or Enter steps it forward and
  ends the walk. Each scene shows only when site.yml has its caption and its description.

  @R-CNT-02 @R-ASC-02 @R-ASC-03 @R-ASC-06 @R-ASC-08 @R-CRY-16
  Scenario: Both scenes are complete without JavaScript
    Given a sample site with captions for the globe and the field
    And JavaScript is turned off
    When I open its about page and its not-found page
    Then each shows its scene's first frame, with its caption and its hidden description
    And each drawing keeps its shape and fits on screens 320, 375 and 1280 pixels wide

  @R-CNT-11 @R-ASC-08
  Scenario: Without captions, both pages leave their scene out
    When I open the pages of a site with no captions for the globe and the field
    Then neither page has a scene or a script

  @R-ASC-02 @R-ASC-04 @R-ASC-07 @R-NFR-04
  Scenario: The globe turns slowly, rests and pauses
    Given a sample site with captions for the globe and the field
    When I open its about page
    Then the globe turns, with at most 20 drawings a second, and nothing around it moves
    When I click the globe
    Then the scene stops and asks for no more animation frames
    When I click the globe
    Then the globe turns again
    When I scroll the scene off screen
    Then the scene stops and asks for no more animation frames

  @R-ASC-04 @R-ASC-07 @R-NFR-04
  Scenario: A visitor turns the globe by hand, and north stays up
    Given a sample site with captions for the globe and the field
    And my device asks for reduced motion
    When I open its about page
    Then the globe stays still and never asks for an animation frame
    And dragging the globe sideways with a mouse keeps the ground under the pointer
    And each arrow key turns the globe its own way without scrolling the page
    And a finger that moves up or down never turns the globe
    And the globe's name is its description

  @R-ASC-02 @R-ASC-04 @R-ASC-06 @R-CRY-16
  Scenario: The not-found page walks from G to the point at infinity
    Given a sample site with captions for the globe and the field
    When I open its not-found page and let the whole walk pass quickly
    Then the marked point visited all 54 points in order and rested at infinity
    And it never changed more than 3 times a second
    And only the marked point has the accent color

  @R-ASC-07 @R-CRY-16 @R-NFR-04
  Scenario Outline: A visitor steps the walk forward with <control>, which ends the walk
    Given a sample site with captions for the globe and the field
    When I open its not-found page
    And I use <control> on the field
    Then the marked point moved one step forward
    And the scene stops and asks for no more animation frames

    Examples:
      | control |
      | a click |
      | a tap   |
      | Space   |
      | Enter   |

  @R-ASC-04 @R-ASC-07 @R-NFR-04
  Scenario: With reduced motion on, the field never walks by itself, but steps
    Given a sample site with captions for the globe and the field
    And my device asks for reduced motion
    When I open its not-found page
    Then the field stays still and never asks for an animation frame
    When I use Space on the field
    Then the marked point moved one step forward

  @R-NFR-02 @R-NFR-06
  Scenario: Both pages' scripts are small files from the site
    Given a sample site with captions for the globe and the field
    When I weigh the scripts of its about page and its not-found page
    Then none of them is written into a page
    And the about page's scripts and its coastlines together are within its budget
    And the not-found page's scripts are within its budget
