Feature: The torus on the home page turns, and a visitor can turn it
  The ring turns slowly by itself while it is on screen. It stays still for a visitor who asks for
  less motion. Dragging it or pressing the arrow keys turns it, and a click, a tap, Space or Enter
  pauses it and starts it again. A finger that moves up or down scrolls the page. The drawing fits
  its place at whatever size the browser gives its characters, and nothing around it moves.

  @R-ASC-04
  Scenario: The torus turns slowly while it is on screen
    When I open the home page and watch the torus for 2 seconds
    Then the torus kept turning, with at most 20 drawings a second
    And nothing around the torus moved

  @R-ASC-04
  Scenario: The torus rests while nobody can see it
    When I open the home page and watch the torus turn
    And I scroll until the torus is off screen
    Then the torus stops and asks for no more animation frames
    When I scroll back to the torus
    Then the torus turns again
    When its tab is hidden
    Then the torus stops and asks for no more animation frames
    When its tab is shown again
    Then the torus turns again

  @R-ASC-04 @R-ASC-06 @R-NFR-04
  Scenario: With reduced motion on, the torus is a still frame
    Given my device asks for reduced motion
    When I open the home page and watch the torus for 2 seconds
    Then the torus still shows the frame the page was built with
    And no animation frame was ever asked for

  @R-ASC-04 @R-NFR-04
  Scenario: Changing the reduced motion setting takes effect while the page is open
    Given my device asks for reduced motion
    When I open the home page and watch the torus for 2 seconds
    And I turn reduced motion off
    Then the torus turns again
    When I turn reduced motion on
    Then the torus stops and asks for no more animation frames

  @R-ASC-04 @R-ASC-07 @R-NFR-04
  Scenario Outline: A visitor can pause the torus and start it again with <control>
    When I open the home page and watch the torus turn
    And I use <control> on the torus
    Then the torus stops and asks for no more animation frames
    When I use <control> on the torus
    Then the torus turns again

    Examples:
      | control   |
      | a click   |
      | Space     |
      | Enter     |

  @R-ASC-06 @R-ASC-07 @R-NFR-04
  Scenario: The arrow keys turn the torus when it has focus
    Given my device asks for reduced motion
    When I open the home page and move focus to the torus with the keyboard
    Then the torus shows that it has focus, and its name is the scene's description
    And each arrow key turns the torus its own way without scrolling the page

  @R-ASC-07
  Scenario: Dragging with a mouse turns the torus
    Given my device asks for reduced motion
    When I open the home page and drag the torus with a mouse
    Then the torus followed the drag
    And the drag did not pause it

  @R-ASC-07
  Scenario: On touch, only a sideways drag turns the torus
    Given my device asks for reduced motion
    When I open the home page and touch the torus
    Then a finger that moves sideways turns it only after it passes a threshold
    And a finger that moves up or down never turns it
    And the browser keeps vertical swipes and pinches for itself

  @R-ASC-03 @R-ASC-05
  Scenario: The drawing fits its place at any width and character size
    Given my device asks for reduced motion
    When I open the home page on screens 320, 375 and 1280 pixels wide
    Then the drawing fits its place on each, and a circle in it is as wide as it is tall
    When the browser makes the characters larger and the window changes size
    Then the drawing uses fewer characters, fits its place, and its circles stay round
    And the space kept for the drawing has not changed

  @R-ASC-09 @R-NFR-02 @R-NFR-06
  Scenario: The home page's script is small and comes from the site as a file
    When I open the home page and look at its scripts
    Then none of its scripts is written into the page
    And all its scripts together are within the budget for the torus
