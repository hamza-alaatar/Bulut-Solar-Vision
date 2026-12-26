import { expect, test } from '@playwright/test';
import { BRAKING_MS, openSection, openWith, trackingWord, virtualPose } from './fixtures';

test('persistent light from one side gives one steady orientation, and even light keeps it', async ({ page }) => {
  await openWith(page, { scenario: 'balanced' }, '#/control');
  await expect.poll(() => virtualPose(page)).toEqual({ az: 0, el: 48 });

  // An imbalance of 0.3 is half of the model range, so half of the way to the limit.
  await page.getByRole('radio', { name: 'Light from right' }).check();
  await expect.poll(async () => Math.abs((await virtualPose(page)).az + 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  await expect(trackingWord(page)).toHaveText('Aligned');
  await page.waitForTimeout(BRAKING_MS);
  const settled = await virtualPose(page);
  await page.waitForTimeout(2500);
  expect(await virtualPose(page)).toEqual(settled);
  expect(settled.el).toBe(48);

  await page.getByRole('radio', { name: 'Light from left' }).check();
  await expect.poll(async () => (await virtualPose(page)).az).toBeGreaterThan(-30);
  await page.getByRole('radio', { name: 'Balanced illumination' }).check();
  await page.waitForTimeout(BRAKING_MS);
  const held = await virtualPose(page);
  expect(held.az).not.toBe(0);
  await page.waitForTimeout(1500);
  expect(await virtualPose(page)).toEqual(held);
});

test('sensor data keeps working without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('3D view unavailable');
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await expect(page.getByTestId('ldr-1')).toHaveText(/^\d+$/);
  // The compass and the readouts still follow the light without the 3D view.
  await openSection(page, 'Control');
  await page.getByRole('radio', { name: 'Light from left' }).check();
  await expect.poll(async () => Math.abs((await virtualPose(page)).az - 45), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  await expect(trackingWord(page)).toHaveText('Aligned');
});

test('reports a lost graphics context and recovers', async ({ page }) => {
  await page.goto('/');
  const canvas = page.getByTestId('scene').locator('canvas').first();
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
  await canvas.evaluate((element: HTMLCanvasElement) => {
    const extension = element.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    extension?.loseContext();
    setTimeout(() => extension?.restoreContext(), 1500);
  });
  await expect(page.getByRole('alert')).toContainText('Graphics connection lost');
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
});

test('the 3D view can be restarted by hand', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('scene').locator('canvas').first().evaluate((element: HTMLCanvasElement) => {
    element.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await page.getByRole('button', { name: 'Restart 3D view' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1200); // React Three Fiber releases the old context after a delay.
  await expect(page.getByRole('alert')).toHaveCount(0);
});
