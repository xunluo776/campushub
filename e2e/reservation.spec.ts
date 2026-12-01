import { test, expect } from '@playwright/test';
import type { APIRequestContext, Page, TestInfo } from '@playwright/test';

// E2E tests generated from e2e/scenarios/reservation.feature.
// Each test.step matches one Given/When/Then line of the scenario.

const CONFLICT_MESSAGE = 'This resource is already reserved for the selected time window.';

interface ResourceJson {
  id: string;
  name: string;
}

interface ReservationJson {
  id: string;
  status: string;
}

// users created by the current test, so afterEach can clean up their bookings
let usersInTest: string[] = [];

// a user id nobody else has, so My Bookings starts empty for every test and browser
function newUserId(testInfo: TestInfo, role: string): string {
  const id = `${role}-${testInfo.project.name}-${Date.now()}`;
  usersInTest.push(id);
  return id;
}

// "tomorrow at HH:MM" as the value a datetime-local input takes, e.g. 2026-11-25T10:00
function tomorrowAt(time: string): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}T${time}`;
}

async function findResourceId(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.get('/api/v1/resources');
  expect(response.ok()).toBeTruthy();
  const resources = (await response.json()) as ResourceJson[];
  for (const resource of resources) {
    if (resource.name === name) {
      return resource.id;
    }
  }
  throw new Error(`no resource called ${name}`);
}

// The reservation API needs a JWT for the user (Lab 10), same as the app gets one.
async function authHeaders(
  request: APIRequestContext,
  userId: string,
): Promise<Record<string, string>> {
  const response = await request.post('/api/v1/auth/dev-token', { data: { userId: userId } });
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { token: string };
  return { Authorization: `Bearer ${body.token}` };
}

async function getBookings(request: APIRequestContext, userId: string): Promise<ReservationJson[]> {
  const response = await request.get(`/api/v1/reservations/user/${userId}`, {
    headers: await authHeaders(request, userId),
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as ReservationJson[];
}

// steps shared by both scenarios

async function signInAsNewStudent(page: Page, userId: string): Promise<void> {
  await page.getByLabel('Signed in as').fill(userId);
  await page.getByRole('button', { name: 'Switch' }).click();
  const myBookings = page.getByRole('region', { name: 'My Bookings' });
  await expect(myBookings.getByText(`No active bookings for ${userId}.`)).toBeVisible();
}

async function filterByType(page: Page, filterLabel: string): Promise<void> {
  const filterButton = page.getByRole('button', { name: filterLabel, exact: true });
  await filterButton.click();
  await expect(filterButton).toHaveAttribute('aria-pressed', 'true');
}

async function selectResource(page: Page, resourceName: string): Promise<void> {
  const card = page.getByRole('article', { name: resourceName });
  await card.getByRole('button', { name: 'Book' }).click();
  // the booking form now shows the picked resource
  const bookingForm = page.getByRole('region', { name: 'Book a Resource' });
  await expect(bookingForm.getByText(resourceName)).toBeVisible();
}

async function submitReservation(page: Page, start: string, end: string): Promise<void> {
  const bookingForm = page.getByRole('region', { name: 'Book a Resource' });
  await bookingForm.getByLabel('Start time').fill(tomorrowAt(start));
  await bookingForm.getByLabel('End time').fill(tomorrowAt(end));
  await bookingForm.getByRole('button', { name: 'Request Booking' }).click();
}

test.describe('Feature: Campus Resource Reservation Engine', () => {
  let studentId = '';

  // Background
  test.beforeEach(async ({ page }, testInfo) => {
    usersInTest = [];
    studentId = newUserId(testInfo, 'student');

    await test.step('Given a student is on the CampusHub home page', async () => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'CampusHub' })).toBeVisible();
    });

    await test.step('And they are signed in as a new student with no bookings', async () => {
      await signInAsNewStudent(page, studentId);
    });
  });

  // cancel whatever this test booked, so the time slots are free again for the next
  // browser project (all projects share the same E2E database)
  test.afterEach(async ({ request }) => {
    for (const userId of usersInTest) {
      const bookings = await getBookings(request, userId);
      const headers = await authHeaders(request, userId);
      for (const booking of bookings) {
        if (booking.status !== 'CANCELLED') {
          await request.patch(`/api/v1/reservations/${booking.id}/cancel`, { headers: headers });
        }
      }
    }
  });

  test('Scenario: Student successfully reserves an available study room', async ({ page }) => {
    await test.step('When they filter resources by type "Study Rooms"', async () => {
      await filterByType(page, 'Study Rooms');
      await expect(page.getByRole('article', { name: '3D Printer A' })).toHaveCount(0);
    });

    await test.step('And they select "Study Room 302"', async () => {
      await selectResource(page, 'Study Room 302');
    });

    await test.step('And they submit a reservation for tomorrow from "10:00" to "11:00"', async () => {
      await submitReservation(page, '10:00', '11:00');
    });

    await test.step('Then they should see a "Booked Study Room 302" success message', async () => {
      await expect(page.getByRole('status')).toContainText('Booked Study Room 302');
    });

    await test.step('And the reservation should appear in their "My Bookings" list with status "PENDING"', async () => {
      const myBookings = page.getByRole('region', { name: 'My Bookings' });
      const booking = myBookings.getByRole('listitem').filter({ hasText: 'Study Room 302' });
      await expect(booking).toHaveCount(1);
      await expect(booking).toContainText('PENDING');
    });
  });

  test('Scenario: Student receives conflict alert on double-booking', async ({ page, request }, testInfo) => {
    await test.step('Given a resource "3D Printer A" is already reserved tomorrow from "14:00" to "15:00" by another student', async () => {
      const otherStudent = newUserId(testInfo, 'other-student');
      const printerId = await findResourceId(request, '3D Printer A');
      const response = await request.post('/api/v1/reservations', {
        headers: await authHeaders(request, otherStudent),
        data: {
          resourceId: printerId,
          userId: otherStudent,
          startTime: new Date(tomorrowAt('14:00')).toISOString(),
          endTime: new Date(tomorrowAt('15:00')).toISOString(),
        },
      });
      expect(response.status()).toBe(201);
    });

    await test.step('When they filter resources by type "Equipment"', async () => {
      await filterByType(page, 'Equipment');
    });

    await test.step('And they select "3D Printer A"', async () => {
      await selectResource(page, '3D Printer A');
    });

    await test.step('And they submit a reservation for tomorrow from "14:00" to "15:00"', async () => {
      await submitReservation(page, '14:00', '15:00');
    });

    await test.step(`Then the system should display a conflict alert "${CONFLICT_MESSAGE}"`, async () => {
      const bookingForm = page.getByRole('region', { name: 'Book a Resource' });
      await expect(bookingForm.getByRole('alert')).toHaveText(CONFLICT_MESSAGE);
      await expect(page.getByRole('status')).toHaveCount(0);
    });

    await test.step('And the reservation request should not be created', async () => {
      const myBookings = page.getByRole('region', { name: 'My Bookings' });
      await expect(myBookings.getByText(`No active bookings for ${studentId}.`)).toBeVisible();
      // and nothing was saved on the backend either
      expect(await getBookings(request, studentId)).toHaveLength(0);
    });
  });
});
