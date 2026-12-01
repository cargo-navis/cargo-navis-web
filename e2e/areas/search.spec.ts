import type { Page, TestInfo } from '@playwright/test';

import { DRIVER } from '../fake-api/areas/employees';
import { SHIPMENT } from '../fake-api/areas/shipments';
import { VEHICLE } from '../fake-api/areas/vehicles';
import { expect, test } from '../support/test';
import { isPhone } from '../support/ui';

/** Opens ⌘K: the shortcut (Ctrl K, ⌘K on a Mac) on desktop, the top bar field on a phone. */
async function openSearch(page: Page, testInfo: TestInfo) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const input = page.getByPlaceholder('Pretraži naloge, flotu, zaposlenike, klijente i podvozare…');
  if (isPhone(testInfo)) {
    await page.getByRole('button', { name: /^Pretraži…/ }).click();
  } else {
    // The shortcut listener is attached in an effect after the page renders, so on a slow machine (CI) the first press
    // can come before it exists. Press again until the dialog opens.
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+k');
      await expect(input).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
  }
  await expect(input).toBeVisible();
  return input;
}

test.describe('⌘K search', () => {
  test('finds a shipment and opens it', async ({ page }, testInfo) => {
    await page.goto('/dashboard');
    const input = await openSearch(page, testInfo);
    await input.fill('0101');
    await page.getByRole('option', { name: /2026\/0101/ }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/shipments/${SHIPMENT.podravka}$`));
  });

  test('finds a vehicle and an employee', async ({ page }, testInfo) => {
    await page.goto('/dashboard');
    let input = await openSearch(page, testInfo);
    await input.fill('ZG-5678');
    await page.getByRole('option', { name: /ZG-5678-CD/ }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/fleet/${VEHICLE.truck2}$`));
    // The URL changes before the vehicle page renders, and every page mounts its own layout (and ⌘K closed). Wait for
    // the vehicle's heading, or ⌘K opens on the old page's h1 and closes when the vehicle page replaces it.
    await expect(page.getByRole('heading', { level: 1, name: 'ZG-5678-CD' })).toBeVisible();

    input = await openSearch(page, testInfo);
    await input.fill('Petra');
    await page.getByRole('option', { name: /Petra Babić/ }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/employees/${DRIVER.petra}$`));
  });

  test('short query, no results, error', async ({ page, fakeApi }, testInfo) => {
    await page.goto('/dashboard');
    const input = await openSearch(page, testInfo);
    await input.fill('zg');
    await expect(page.getByText('Upiši najmanje 3 znaka.')).toBeVisible();

    await input.fill('qqqxyz');
    await expect(page.getByText('Nema rezultata za „qqqxyz”.')).toBeVisible();

    fakeApi.fail('GET', '/api/search');
    await input.fill('qqqxyzw');
    await expect(page.getByText('Pretraživanje nije uspjelo.')).toBeVisible();
  });
});
