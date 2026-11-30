import { expect, test } from '../support/test';

// pages/404 loads its content in the browser only (NotFoundPage): the path picks the variant.
test.describe('404', () => {
  test('an unknown /dashboard path: „Ova stranica ne postoji” inside the app', async ({ page }) => {
    const response = await page.goto('/dashboard/nepostoji');
    expect(response?.status()).toBe(404);
    await expect(page.getByText('Ova stranica ne postoji')).toBeVisible();
    await expect(page).toHaveTitle('Stranica ne postoji | Cargo Navis');
    await page.getByRole('button', { name: 'Na Početnu' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('any other unknown path: „Skrenuli smo s rute.”', async ({ page }) => {
    const response = await page.goto('/nepostoji');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Skrenuli smo s rute.' })).toBeVisible();
    // `/` redirects to the dashboard (middleware).
    await page.getByRole('button', { name: 'Na Početnu' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
