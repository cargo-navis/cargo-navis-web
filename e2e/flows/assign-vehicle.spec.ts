import { DRIVER } from '../fake-api/areas/employees';
import { CARGO, SHIPMENT } from '../fake-api/areas/shipments';
import { VEHICLE } from '../fake-api/areas/vehicles';
import { expect, test } from '../support/test';
import { day } from '../support/time';

test('assign a vehicle to a shipment', async ({ page, fakeApi }) => {
  // 2026/0102 has no vehicle yet.
  await page.goto(`/dashboard/shipments/${SHIPMENT.atlantic}`);
  await page.getByRole('button', { name: 'Dodijeli vozilo' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/shipments/${SHIPMENT.atlantic}/assign$`));

  // ZG-5678-CD comes with its driver (Petra, from its latest stop), so the driver gets notified by default.
  await page.getByRole('combobox', { name: /vozilo/i }).click();
  await page.getByRole('option', { name: /ZG-5678-CD/ }).click();
  await expect(page.getByRole('checkbox', { name: 'Obavijesti vozača (Petra Babić)' })).toBeChecked();
  await page.getByRole('button', { name: 'Dodijeli ZG-5678-CD' }).click();

  await expect(page.getByText('Nalog #2026/0102 dodijeljen vozilu ZG-5678-CD').first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/dashboard/vehicle-stops/${VEHICLE.truck2}`));

  const [assign] = fakeApi.calls('POST', '/api/vehicle-stops/assign-shipment');
  expect(assign.body).toMatchObject({
    shipmentId: SHIPMENT.atlantic,
    vehicleId: VEHICLE.truck2,
    cargoStopDates: [{ cargoId: CARGO.atlantic, loadingDate: day(1), unloadingDate: day(2) }],
  });
  await expect.poll(() => fakeApi.calls('POST', `/api/shipments/${SHIPMENT.atlantic}/notify-drivers`).length).toBe(1);
  const stops = fakeApi.db.vehicleStops.stops.filter((stop) => stop.loadingCargoIds.includes(CARGO.atlantic));
  expect(stops).toHaveLength(1);
  expect(stops[0]).toMatchObject({ vehicleId: VEHICLE.truck2, driverId: DRIVER.petra });
});
