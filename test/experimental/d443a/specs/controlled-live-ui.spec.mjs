import { test, expect } from '@playwright/test';

test.skip(process.env.D443A_MODE !== 'CONTROLLED_LIVE', 'Explicit CONTROLLED_LIVE opt-in is required.');

test('CONTROLLED_LIVE: inspect the real ACSM interface without physical actions', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Plug Phase/i })).toBeVisible();
  await page.getByRole('button', { name: 'Plug Services' }).click();
  await expect(page.getByRole('dialog', { name: /Plug Services API/i })).toBeVisible();
  await expect(page.getByText('GET /api/acsm/plug')).toBeVisible();
  // No Plug/Play/Stop/Maintenance/Return/Unplug click is issued here. Those actions
  // require an authorized isolated simulator and a reviewed active Governance Profile.
});
