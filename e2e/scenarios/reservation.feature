Feature: Campus Resource Reservation Engine
  As a student
  I want to book campus resources from the CampusHub home page
  So that I can reserve a room or equipment without double-booking anyone else

  Background:
    Given a student is on the CampusHub home page
    And they are signed in as a new student with no bookings

  Scenario: Student successfully reserves an available study room
    When they filter resources by type "Study Rooms"
    And they select "Study Room 302"
    And they submit a reservation for tomorrow from "10:00" to "11:00"
    Then they should see a "Booked Study Room 302" success message
    And the reservation should appear in their "My Bookings" list with status "PENDING"

  Scenario: Student receives conflict alert on double-booking
    Given a resource "3D Printer A" is already reserved tomorrow from "14:00" to "15:00" by another student
    When they filter resources by type "Equipment"
    And they select "3D Printer A"
    And they submit a reservation for tomorrow from "14:00" to "15:00"
    Then the system should display a conflict alert "This resource is already reserved for the selected time window."
    And the reservation request should not be created
