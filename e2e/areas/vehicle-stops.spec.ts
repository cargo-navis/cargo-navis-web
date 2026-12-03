import type { Db } from '../fake-api';
import { fail } from '../fake-api';
import { DRIVER } from '../fake-api/areas/employees';
import { CARGO, SHIPMENT } from '../fake-api/areas/shipments';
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

  test('empty and error states', async ({ page, fakeApi }) => {
    fakeApi.empty('GET', '/api/vehicle-stops');
    await page.goto('/dashboard/vehicle-stops');
    await expect(page.getByText('Još nema prijevoza')).toBeVisible();

    fakeApi.fail('GET', '/api/vehicle-stops');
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
    await page.getByRole('menuitem', { name: 'Potvrdi utovar' }).click();
    await expectToast(page, 'Utovar potvrđen');
    await expect
      .poll(() => fakeApi.db.vehicleStops.stops.find((s) => s.id === STOP.podravkaLoading)?.completedAt)
      .toBeTruthy();

    await page.getByRole('button', { name: /^Akcije: utovar Koprivnica/ }).click();
    await page.getByRole('menuitem', { name: 'Poništi potvrdu' }).click();
    await expectToast(page, 'Potvrda utovara poništena');
    expect(fakeApi.calls('POST', `/api/vehicle-stops/${STOP.podravkaLoading}/uncomplete`)).toHaveLength(1);
  });

  test('an unloading before its loading is refused', async ({ page, fakeApi }) => {
    fakeApi.on('POST', '/api/vehicle-stops/:id/complete', fail(422, 'Cargo not loaded', 'CARGO_NOT_YET_LOADED'), {
      times: 1,
    });
    await page.goto(ROUTE_PAGE);
    await page.getByRole('button', { name: /^Akcije: istovar Split/ }).click();
    await page.getByRole('menuitem', { name: 'Potvrdi istovar' }).click();
    await expectToast(page, 'Istovar nije potvrđen: teret još nije utovaren', 'Prvo potvrdi utovar.');
  });

  test('unknown vehicle', async ({ page }) => {
    await page.goto('/dashboard/vehicle-stops/00000000-0000-4000-a000-000000000499');
    await expect(page.getByText('Vozilo nije pronađeno')).toBeVisible();
  });
});

/** `count` more active shipments like 2026/0101 (Koprivnica → Split), newer than the seed, so they fill „newest 100”. */
function manyActiveShipments(db: Db, count: number) {
  const template = db.shipments.find((item) => item.id === SHIPMENT.podravka)!;
  for (let index = 0; index < count; index++) {
    const copy = structuredClone(template);
    copy.id = uuid(9000 + index);
    copy.orderNumber = `2026/${String(1000 + index)}`;
    copy.createdAt = day(1);
    copy.cargo = copy.cargo.map((item) => ({ ...item, id: uuid(9500 + index) }));
    db.shipments.push(copy);
  }
}

test.describe('Stop sheet „Adresa”', () => {
  async function openNewStop(page: import('@playwright/test').Page) {
    await page.goto(ROUTE_PAGE);
    await page.getByRole('button', { name: /^Akcije: utovar Koprivnica/ }).click();
    await page.getByRole('menuitem', { name: 'Dodaj poslije' }).click();
    await expect(page.getByRole('heading', { name: 'Novi utovar / istovar' })).toBeVisible();
    return page.getByRole('combobox', { name: 'Adresa' });
  }

  test('few active shipments: the whole list at once, filtered while typing', async ({ page, fakeApi }) => {
    const input = await openNewStop(page);
    await input.click();
    await expect(page.getByRole('option', { name: /Miramarska 23/ })).toBeVisible();
    await expect(page.getByText(/najnovijih aktivnih naloga/)).toHaveCount(0);

    await input.fill('Miramar');
    await expect(page.getByRole('option', { name: /Miramarska 23/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /Ante Starčevića/ })).toHaveCount(0);
    expect(fakeApi.calls('GET', '/api/shipments').filter((call) => call.query.get('q'))).toHaveLength(0);
  });

  test('editing a stop shows its address in the field', async ({ page }) => {
    await page.goto(ROUTE_PAGE);
    await page.getByRole('button', { name: /^Akcije: utovar Koprivnica/ }).click();
    await page.getByRole('menuitem', { name: 'Uredi' }).click();
    const input = page.getByRole('combobox', { name: 'Adresa' });
    await expect(input).toHaveValue(/Ante Starčevića 32/);
  });

  test('over 100 active shipments: the newest 100, then a server search', async ({ page, fakeApi }) => {
    manyActiveShipments(fakeApi.db, 100);
    const input = await openNewStop(page);
    await input.click();
    await expect(page.getByText('Prikazano 100 najnovijih aktivnih naloga.', { exact: false })).toBeVisible();
    // 2026/0102 (Miramarska, Zagreb) is older than the 100 copies: not in the first list.
    await expect(page.getByRole('option', { name: /Miramarska 23/ })).toHaveCount(0);

    await input.fill('Miramar');
    await expect(page.getByRole('option', { name: /Miramarska 23/ })).toBeVisible();
    await expect.poll(() => fakeApi.calls('GET', '/api/shipments').at(-1)?.query.get('q')).toBe('Miramar');
    expect(fakeApi.calls('GET', '/api/shipments').at(-1)?.query.get('size')).toBe('20');

    await page.getByRole('option', { name: /Miramarska 23/ }).click();
    await expect(input).toHaveValue(/Miramarska 23/);
    await expect(page.getByText(/2026\/0102/).first()).toBeVisible();
  });
});
