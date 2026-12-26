import { expect, type Page } from '@playwright/test';
import { BRAKING_MS, bearingGap, openSection, openWith, test, virtualPose } from './fixtures';

const controls = (page: Page) => page.getByRole('toolbar', { name: 'Presentation' });
const control = (page: Page, name: string) => controls(page).getByRole('button', { name, exact: true });
/** The dial turns with the camera, so its letters show where the camera stands. */
const cameraSide = (page: Page) => page.getByTestId('presentation').locator('svg text', { hasText: /^N$/ }).getAttribute('transform');

async function movesWithin(page: Page, ms: number): Promise<boolean> {
  const before = await cameraSide(page);
  await page.waitForTimeout(ms);
  return (await cameraSide(page)) !== before;
}

/** Four readings of the presentation, in the order of the sensors. */
const shown = (page: Page) => page.getByTestId('readings').locator('dd').allTextContents();

test('opens with the title, moves the camera, pauses, resets and returns to the dashboard', async ({ page }) => {
  test.setTimeout(60_000);
  await openWith(page, { scenario: 'balanced' }, '#/presentation');
  const canvas = page.getByTestId('scene').locator('canvas').first();
  await canvas.evaluate((element) => { element.dataset.marker = 'original'; });
  await page.getByRole('button', { name: 'Enter Presentation' }).click();
  await expect(page.getByTestId('opening-title')).toContainText('Bulut Solar Vision');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByTestId('source')).toHaveText('SIMULATION');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  // The opening leads into the first shot by itself.
  await expect(page.getByTestId('opening-title')).toHaveCount(0, { timeout: 20_000 });
  await page.mouse.move(700, 300);
  await expect(control(page, 'Solar farm')).toHaveAttribute('aria-pressed', 'true');
  expect(await movesWithin(page, 700)).toBe(true);

  await control(page, 'Pause Camera Motion').click();
  await page.waitForTimeout(1500); // The camera brakes softly.
  expect(await movesWithin(page, 1000)).toBe(false);
  await control(page, 'Resume Camera Motion').click();
  await page.waitForTimeout(300);
  expect(await movesWithin(page, 700)).toBe(true);

  await control(page, 'Reset Camera').click();
  await expect(control(page, 'Resume Camera Motion')).toBeVisible();
  await expect(control(page, 'Solar farm')).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(3000);
  expect(await movesWithin(page, 700)).toBe(false);

  await page.mouse.move(720, 320);
  await control(page, 'Exit Presentation').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Presentation');
  await expect(page.getByTestId('presentation')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(canvas).toHaveAttribute('data-marker', 'original');
});

test('runs from the keyboard alone and hides its controls', async ({ page }) => {
  test.setTimeout(60_000);
  await openWith(page, { scenario: 'balanced' }, '#/configuration/connection');
  // Letters typed into a field stay letters.
  await page.getByLabel('ESP32 IP address').pressSequentially('p');
  await expect(page.getByTestId('presentation')).toHaveCount(0);
  await openSection(page, 'Overview');
  await page.keyboard.press('p');
  await expect(page.getByTestId('presentation')).toBeVisible();

  for (const [key, name] of [['3', 'Low angle'], ['ArrowRight', 'Overhead'], ['ArrowRight', 'Sensors'], ['ArrowRight', 'Solar farm'], ['ArrowLeft', 'Sensors'], ['2', 'Panel']] as const) {
    await page.keyboard.press(key);
    await expect(control(page, name)).toHaveAttribute('aria-pressed', 'true');
  }
  await page.keyboard.press('Space');
  await expect(controls(page)).toContainText('Resume Camera Motion');
  await page.keyboard.press('Space');
  await expect(controls(page)).toContainText('Pause Camera Motion');
  await page.keyboard.press('r');
  await expect(control(page, 'Panel')).toHaveAttribute('aria-pressed', 'false');
  // Without a movement of the mouse only the farm and the readings remain.
  await expect(controls(page)).toBeHidden({ timeout: 6000 });
  await expect(page.getByTestId('source')).toBeVisible();
  await page.mouse.move(600, 300);
  await expect(controls(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('presentation')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Solar Farm');
});

test('LIVE: the farm follows the device during the camera flight, and a lost device never becomes a simulation', async ({ page, device }) => {
  test.setTimeout(60_000);
  device.ldr = [640, 640, 640, 640];
  await openWith(page, { source: 'LIVE', deviceAddress: `127.0.0.1:${device.port}` }, '#/presentation');
  await expect(page.getByTestId('connection')).toHaveText('Connected');
  await page.getByRole('button', { name: 'Enter Presentation' }).click();
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await page.keyboard.press('1');

  for (const { ldr, azimuth } of [{ ldr: [780, 420, 780, 420], azimuth: 45 }, { ldr: [420, 780, 420, 780], azimuth: -45 }]) {
    device.ldr = ldr;
    await expect.poll(() => shown(page), { timeout: 3000 }).toEqual(ldr.map(String));
    await expect.poll(async () => bearingGap((await virtualPose(page)).az, azimuth), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  }
  await device.stop();
  await expect(page.getByTestId('connection')).toHaveText('Reconnecting');
  await expect(page.getByTestId('source')).toHaveText('LIVE');
  await expect(page.getByTestId('readings')).toContainText('Last received readings');
  await expect(page.getByTestId('tracking-state')).toContainText('On hold, no current data');
  await page.waitForTimeout(BRAKING_MS);
  const held = await virtualPose(page);
  await page.waitForTimeout(2000);
  expect(await virtualPose(page)).toEqual(held);
  expect(await shown(page)).toEqual(['420', '780', '420', '780']);
  expect(device.received).toEqual([]);
});

test('the cinematic camera of the dashboard is optional and stops at once when the user moves the view', async ({ page }) => {
  await openWith(page, { scenario: 'balanced' });
  await expect(page.locator('canvas[data-ready]').first()).toBeVisible({ timeout: 20_000 });
  const north = page.getByRole('region', { name: 'Direction' }).locator('svg text', { hasText: /^N$/ });
  const still = await north.getAttribute('transform');
  await page.waitForTimeout(1000);
  expect(await north.getAttribute('transform')).toBe(still);
  await page.getByRole('button', { name: 'Cinematic camera', exact: true }).click();
  await expect.poll(() => north.getAttribute('transform')).not.toBe(still);
  await page.mouse.move(900, 200);
  await page.mouse.down();
  await page.mouse.move(960, 210, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Cinematic camera', exact: true })).toHaveAttribute('aria-pressed', 'false');
});
