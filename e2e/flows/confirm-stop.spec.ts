import { STOP } from '../fake-api/areas/vehicle-stops';
import { VEHICLE } from '../fake-api/areas/vehicles';
import { expect, test } from '../support/test';

test('confirm a loading on the vehicle route („Prijevozi › Ruta”)', async ({ page, fakeApi }) => {
  await page.goto('/dashboard/vehicle-stops');
  await page
    .getByRole('link', { name: /ZG-1234-AB/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/vehicle-stops/${VEHICLE.truck1}`));
  await expect(page.getByRole('heading', { level: 1, name: 'Ruta ZG-1234-AB' })).toBeVisible();

  // The next stop is today's loading in Koprivnica.
  await page.getByRole('button', { name: 'Potvrdi utovar', exact: true }).click();

  await expect(page.getByText('Utovar potvrđen').first()).toBeVisible();
  expect(fakeApi.calls('POST', `/api/vehicle-stops/${STOP.podravkaLoading}/complete`)).toHaveLength(1);
  expect(fakeApi.db.vehicleStops.stops.find((stop) => stop.id === STOP.podravkaLoading)?.completedAt).toBeTruthy();
});
