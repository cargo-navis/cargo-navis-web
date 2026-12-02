import type { Db } from '../fake-api';
import { fail } from '../fake-api';
import { DRIVER } from '../fake-api/areas/employees';
import { CARGO } from '../fake-api/areas/shipments';
import { insertStop, STOP, stopAddress } from '../fake-api/areas/vehicle-stops';
import { VEHICLE } from '../fake-api/areas/vehicles';
import { uuid } from '../fake-api/ids';
import { expect, test } from '../support/test';
import { day } from '../support/time';
import { expectToast } from '../support/ui';

const ROUTE_PAGE = `/dashboard/vehicle-stops/${VEHICLE.truck1}`;
const ZAGREB_LOADING = uuid(721);

/**
 * ZG-1234-AB gets a second loading today (2026/0102's cargo in Zagreb) right after Koprivnica: two unfinished stops on
 * the same date, so the route shows the „Isti dan” box and „Pomakni”.
 */
function twoStopsToday(db: Db) {
  insertStop(
    db,
    {
      id: ZAGREB_LOADING,
      vehicleId: VEHICLE.truck1,
      driverId: DRIVER.ivan,
      address: stopAddress('Miramarska 23', '10000'),
      date: day(0),
      loadingCargoIds: [CARGO.atlantic],
    },
    STOP.podravkaLoading
  );
}

test.describe('Vehicle stops „Kao danas”', () => {
  test('a row per vehicle; search by driver', async ({ page }) => {
    await page.goto('/dashboard/vehicle-stops');
    await expect(page.getByRole('heading', { level: 1, name: 'Prijevozi' })).toBeVisible();
    await expect(page.getByRole('link', { name: /ZG-1234-AB/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /ZG-5678-CD/ }).first()).toBeVisible();

    await page.getByLabel('Pretraži prijevoze').fill('Petra');
    await expect(page.getByRole('link', { name: /ZG-5678-CD/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /ZG-1234-AB/ })).toHaveCount(0);

    await page.getByLabel('Pretraži prijevoze').fill('Nitko');
    await expect(page.getByText('Nema rezultata za „Nitko”')).toBeVisible();
  });

  test('past unconfirmed loadings / unloadings: left out of the timeline, counted under it', async ({
    page,
    fakeApi,
  }) => {
    // ZG-1234-AB has an unloading 20 days ago nobody confirmed, before today's Koprivnica loading.
    insertStop(
      fakeApi.db,
      {
        id: uuid(722),
        vehicleId: VEHICLE.truck1,
        driverId: DRIVER.ivan,
        address: stopAddress('Miramarska 23', '10000'),
        date: day(-20),
        unloadingCargoIds: [CARGO.atlantic],
      },
      null
    );
    await page.goto('/dashboard/vehicle-stops');
    await expect(page.getByText('1 nepotvrđen utovar ili istovar s prošlim datumom')).toBeVisible();
    await expect(page.getByText('Koprivnica').first()).toBeVisible();

    // „Potvrdi prošle utovare i istovare”: asks first, then confirms them all without notifying anyone.
    await page.getByRole('button', { name: 'Potvrdi prošle utovare i istovare (1)' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Potvrditi 1 prošli utovar ili istovar?' })).toBeVisible();
    await page.getByRole('button', { name: 'Potvrdi 1', exact: true }).click();
    await expectToast(page, '1 utovar ili istovar potvrđen', 'ZG-1234-AB');
    expect(fakeApi.calls('POST', '/api/vehicle-stops/confirm-past')).toHaveLength(1);
    expect(fakeApi.db.vehicleStops.stops.find((item) => item.id === uuid(722))?.completedAt).toBeTruthy();
    await expect(page.getByText(/nepotvrđen utovar ili istovar s prošlim datumom/)).toHaveCount(0);
  });

  test('empty and error states', async ({ page, fakeApi }) => {
    fakeApi.empty('GET', '/api/vehicle-stops/overview');
    await page.goto('/dashboard/vehicle-stops');
    await expect(page.getByText('Još nema prijevoza')).toBeVisible();

    fakeApi.fail('GET', '/api/vehicle-stops/overview');
    await page.reload();
    await expect(page.getByText('Prijevozi se nisu učitali')).toBeVisible();
  });
});

test.describe('Vehicle route', () => {
  test('„Isti dan” box and „Pomakni kasnije”', async ({ page, fakeApi }) => {
    twoStopsToday(fakeApi.db);
    await page.goto(ROUTE_PAGE);
    await expect(page.getByText(/16\.6\. · 2 mjesta isti dan/)).toBeVisible();

    // Koprivnica is first today; move it after Zagreb.
    await page.getByRole('button', { name: 'Pomakni kasnije' }).first().click();
    await expectToast(page, 'Redoslijed promijenjen', /prvo Zagreb, zatim Koprivnica/);
    expect(fakeApi.calls('PATCH', `/api/vehicle-stops/${STOP.podravkaLoading}/rearrange`)[0].body).toEqual({
      previousStopId: ZAGREB_LOADING,
    });
  });

  test('undated stops get no „Isti dan” and no „Pomakni”', async ({ page, fakeApi }) => {
    twoStopsToday(fakeApi.db);
    for (const stop of fakeApi.db.vehicleStops.stops.filter((item) => item.vehicleId === VEHICLE.truck1)) {
      stop.date = null;
    }
    await page.goto(ROUTE_PAGE);
    await expect(page.getByRole('heading', { level: 1, name: 'Ruta ZG-1234-AB' })).toBeVisible();
    await expect(page.getByText('Bez datuma').first()).toBeVisible();
    await expect(page.getByText(/isti dan/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Pomakni/ })).toHaveCount(0);
  });

  test('confirm a stop from its menu, then undo', async ({ page, fakeApi }) => {
    await page.goto(ROUTE_PAGE);
    await page.getByRole('button', { name: /^Akcije: utovar Koprivnica/ }).click();
    await page.getByRole('menuitem', { name: 'Označi završenim' }).click();
    await expectToast(page, 'Označeno završenim');
    await expect
      .poll(() => fakeApi.db.vehicleStops.stops.find((s) => s.id === STOP.podravkaLoading)?.completedAt)
      .toBeTruthy();

    await page.getByRole('button', { name: /^Akcije: utovar Koprivnica/ }).click();
    await page.getByRole('menuitem', { name: 'Poništi završeno' }).click();
    await expectToast(page, 'Završeno poništeno');
    expect(fakeApi.calls('POST', `/api/vehicle-stops/${STOP.podravkaLoading}/uncomplete`)).toHaveLength(1);
  });

  test('an unloading before its loading is refused', async ({ page, fakeApi }) => {
    fakeApi.on('POST', '/api/vehicle-stops/:id/complete', fail(422, 'Cargo not loaded', 'CARGO_NOT_YET_LOADED'), {
      times: 1,
    });
    await page.goto(ROUTE_PAGE);
    await page.getByRole('button', { name: /^Akcije: istovar Split/ }).click();
    await page.getByRole('menuitem', { name: 'Označi završenim' }).click();
    await expectToast(page, 'Istovar se ne može završiti: teret još nije utovaren', 'Prvo završi utovar.');
  });

  test('unknown vehicle', async ({ page }) => {
    await page.goto('/dashboard/vehicle-stops/00000000-0000-4000-a000-000000000499');
    await expect(page.getByText('Vozilo nije pronađeno')).toBeVisible();
  });
});
